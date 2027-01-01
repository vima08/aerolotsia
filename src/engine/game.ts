import { buildCargoDeck, drawCards, without } from './cards.ts'
import { checkAction, currentPlayerId, requirePlayer, seasonOf } from './checks.ts'
import { isConnected, networksOf } from './network.ts'
import { createRng, randomInt, shuffle } from './rng.ts'
import { scoreGame } from './scoring.ts'
import { ROTATION_STEP, buildWindDeck, currentWind } from './wind.ts'
import type { Action, ApplyResult, Card, Content, ContractId, GameEvent, GameState, PlayerId, PlayerState, Seed } from './types.ts'

export function createGame(content: Content, playerIds: readonly PlayerId[], seed: Seed): GameState {
  const { balance } = content
  if (playerIds.length < balance.minPlayers || playerIds.length > balance.maxPlayers) {
    throw new Error(`Expected ${balance.minPlayers}-${balance.maxPlayers} players, got ${playerIds.length}`)
  }
  if (new Set(playerIds).size !== playerIds.length) throw new Error('Player ids must be unique')
  if (playerIds.includes('public')) throw new Error('"public" is reserved for event visibility')

  const rng = createRng(seed)
  const deck = shuffle(rng, buildCargoDeck(balance))
  const contractDeck = shuffle(rng, content.contracts.map(({ id }) => id))
  const deal = (): PlayerState => ({
    hand: deck.splice(0, balance.startingCards),
    contracts: [],
    offer: {
      contracts: contractDeck.splice(0, balance.startingContracts),
      minKept: balance.startingContractsMinKept,
    },
  })
  const players = Object.fromEntries(playerIds.map((id) => [id, deal()]))
  const docks = Array.from({ length: balance.docks }, () => deck.splice(0, balance.dockRefillTo))
  const windDeck = buildWindDeck(rng, balance.rounds)
  const startIndex = randomInt(rng, playerIds.length)

  return {
    map: content.id,
    rng,
    phase: 'setup',
    playerOrder: [...playerIds],
    startIndex,
    players,
    round: 1,
    turn: null,
    deck,
    discard: [],
    docks,
    windDeck,
    windShift: 0,
    routes: {},
    contractDeck,
    result: null,
  }
}

export function renamePlayer(state: GameState, from: PlayerId, to: PlayerId): GameState {
  if (!Object.hasOwn(state.players, from)) throw new Error(`Unknown player ${from}`)
  if (Object.hasOwn(state.players, to) || to === 'public') throw new Error(`The id ${to} is taken`)
  const rename = (id: PlayerId) => (id === from ? to : id)
  const next = structuredClone(state)
  next.playerOrder = next.playerOrder.map(rename)
  next.players = Object.fromEntries(Object.entries(next.players).map(([id, player]) => [rename(id), player]))
  next.routes = Object.fromEntries(Object.entries(next.routes).map(([id, owners]) => [id, owners.map(rename)]))
  if (next.result) {
    next.result.winners = next.result.winners.map(rename)
    for (const player of next.result.players) player.playerId = rename(player.playerId)
  }
  return next
}

/** What `structuredClone` would give, many times faster: a thinking bot plays thousands of moves. */
function copyState(state: GameState): GameState {
  const players: GameState['players'] = {}
  for (const id of Object.keys(state.players)) {
    const { hand, contracts, offer } = requirePlayer(state, id)
    players[id] = {
      hand: [...hand],
      contracts: contracts.map((held) => ({ ...held })),
      offer: offer && { ...offer, contracts: [...offer.contracts] },
    }
  }
  return {
    ...state,
    rng: [...state.rng],
    playerOrder: [...state.playerOrder],
    players,
    turn: state.turn && { ...state.turn },
    deck: [...state.deck],
    discard: [...state.discard],
    docks: state.docks.map((cards) => [...cards]),
    windDeck: [...state.windDeck],
    routes: Object.fromEntries(Object.entries(state.routes).map(([id, owners]) => [id, [...owners]])),
    contractDeck: [...state.contractDeck],
    result: state.result && structuredClone(state.result),
  }
}

/** Never changes `state`: a refused action has no effect, an accepted one returns a new state. */
export function applyAction(content: Content, state: GameState, playerId: PlayerId, action: Action): ApplyResult {
  const reason = checkAction(content, state, playerId, action)
  if (reason) return { ok: false, reason }

  const move = new Move(content, copyState(state), playerId)
  move.run(action)
  return { ok: true, state: move.state, events: move.events }
}

/** Carries out one action that has already passed `checkAction`. */
class Move {
  readonly events: GameEvent[] = []
  readonly state: GameState
  private readonly content: Content
  private readonly playerId: PlayerId
  private readonly player: PlayerState

  constructor(content: Content, state: GameState, playerId: PlayerId) {
    this.content = content
    this.state = state
    this.playerId = playerId
    this.player = requirePlayer(state, playerId)
  }

  run(action: Action) {
    switch (action.type) {
      case 'chooseContracts':
        return this.chooseContracts(action.keep)
      case 'loadDock':
        return this.loadDock(action.dock)
      case 'loadBlind':
        return this.loadBlind()
      case 'claimRoute':
        return this.claimRoute(action.routeId, action.payment)
      case 'drawContracts':
        return this.drawContracts()
      case 'turnVane':
        return this.turnVane(action.card, action.rotation)
      case 'endTurn':
        return this.endTurn(action.discard)
    }
  }

  private spendAction() {
    if (this.state.turn) this.state.turn.actionsLeft -= 1
  }

  private discardFromHand(cards: Card[]) {
    this.player.hand = without(this.player.hand, cards) ?? this.player.hand
    this.state.discard.push(...cards)
  }

  private giveCards(receiverId: PlayerId, cards: Card[]) {
    requirePlayer(this.state, receiverId).hand.push(...cards)
    this.events.push({ type: 'cargoReceived', visibility: receiverId, cards })
  }

  private loadDock(dock: number) {
    const { docks } = this.state
    const { dockRefillTo, dockCapacity } = this.content.balance
    const cards = docks[dock] ?? []
    this.spendAction()
    this.player.hand.push(...cards)
    this.events.push({ type: 'dockLoaded', visibility: 'public', playerId: this.playerId, dock, cards })

    docks[dock] = []
    this.refillDock(dock, dockRefillTo)
    docks.forEach((other, index) => {
      if (index !== dock && other.length < dockCapacity) this.refillDock(index, 1)
    })
  }

  private refillDock(dock: number, count: number) {
    const cards = drawCards(this.state, count, this.events)
    if (cards.length === 0) return
    this.state.docks[dock]?.push(...cards)
    this.events.push({ type: 'dockRefilled', visibility: 'public', dock, cards })
  }

  private loadBlind() {
    this.spendAction()
    const cards = drawCards(this.state, this.content.balance.blindCards, this.events)
    this.events.push({ type: 'blindLoaded', visibility: 'public', playerId: this.playerId, count: cards.length })
    this.giveCards(this.playerId, cards)
  }

  private claimRoute(routeId: string, payment: Card[]) {
    const [firstOwner] = this.state.routes[routeId] ?? []
    this.spendAction()
    this.discardFromHand(payment)
    this.state.routes[routeId] = firstOwner === undefined ? [this.playerId] : [firstOwner, this.playerId]
    const secondBoard = firstOwner !== undefined
    this.events.push({ type: 'routeClaimed', visibility: 'public', playerId: this.playerId, routeId, payment, secondBoard })

    if (firstOwner !== undefined) {
      const cards = drawCards(this.state, this.content.balance.secondBoardCompensation, this.events)
      this.events.push({ type: 'ownerCompensated', visibility: 'public', playerId: firstOwner, routeId, count: cards.length })
      this.giveCards(firstOwner, cards)
    }
    this.completeContracts()
  }

  private completeContracts() {
    const networks = networksOf(this.content, this.state, this.playerId)
    const season = seasonOf(this.content, this.state.round)
    for (const held of this.player.contracts) {
      if (held.completion || !this.connects(networks, held.id)) continue
      held.completion = held.season === season ? 'bonus' : 'plain'
      this.events.push({ type: 'contractCompleted', visibility: this.playerId, contractId: held.id })
    }
  }

  private connects(networks: ReturnType<typeof networksOf>, contractId: ContractId): boolean {
    const contract = this.content.contracts.find(({ id }) => id === contractId)
    return contract !== undefined && isConnected(networks, contract.a, contract.b)
  }

  private drawContracts() {
    const { offeredContracts, offeredContractsMinKept } = this.content.balance
    this.spendAction()
    const contracts = this.state.contractDeck.splice(0, offeredContracts)
    this.player.offer = { contracts, minKept: offeredContractsMinKept }
    this.events.push(
      { type: 'contractsOffered', visibility: 'public', playerId: this.playerId, count: contracts.length },
      { type: 'contractsRevealed', visibility: this.playerId, contracts },
    )
  }

  private chooseContracts(keep: ContractId[]) {
    const offered = this.player.offer?.contracts ?? []
    const returned = offered.filter((id) => !keep.includes(id))
    const networks = networksOf(this.content, this.state, this.playerId)
    const season = seasonOf(this.content, this.state.round)
    const drawn = this.state.phase !== 'setup'
    this.player.offer = null
    this.state.contractDeck.push(...returned)
    for (const id of keep) {
      // Already connected on arrival: worth its value, but not the season bonus.
      this.player.contracts.push({ id, season, drawn, completion: this.connects(networks, id) ? 'plain' : null })
    }
    this.events.push({
      type: 'contractsChosen',
      visibility: 'public',
      playerId: this.playerId,
      kept: keep.length,
      returned: returned.length,
    })

    const everyoneChose = Object.values(this.state.players).every(({ offer }) => offer === null)
    if (this.state.phase === 'setup' && everyoneChose) {
      this.state.phase = 'playing'
      this.startRound(1)
    }
  }

  private turnVane(card: Card, rotation: keyof typeof ROTATION_STEP) {
    this.discardFromHand([card])
    this.state.windShift += ROTATION_STEP[rotation]
    if (this.state.turn) this.state.turn.vaneUsed = true
    const wind = currentWind(this.state)
    this.events.push({ type: 'vaneTurned', visibility: 'public', playerId: this.playerId, card, rotation, wind })
  }

  private endTurn(discard: Card[]) {
    if (discard.length > 0) {
      this.discardFromHand(discard)
      this.events.push({ type: 'cargoDiscarded', visibility: 'public', playerId: this.playerId, cards: discard })
    }

    const next = (this.state.turn?.position ?? 0) + 1
    if (next < this.state.playerOrder.length) this.startTurn(next)
    else if (this.state.round < this.content.balance.rounds) this.startRound(this.state.round + 1)
    else this.finish()
  }

  private startRound(round: number) {
    this.state.round = round
    this.state.windShift = 0
    this.events.push({
      type: 'roundStarted',
      visibility: 'public',
      round,
      season: seasonOf(this.content, round),
      wind: currentWind(this.state),
    })
    this.startTurn(0)
  }

  private startTurn(position: number) {
    this.state.turn = { position, actionsLeft: this.content.balance.actionsPerTurn, vaneUsed: false }
    const playerId = currentPlayerId(this.content, this.state)
    if (playerId !== null) this.events.push({ type: 'turnStarted', visibility: 'public', playerId })
  }

  private finish() {
    this.state.phase = 'finished'
    this.state.turn = null
    this.state.result = scoreGame(this.content, this.state)
    this.events.push({ type: 'gameFinished', visibility: 'public' })
  }
}
