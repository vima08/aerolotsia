export type CargoKind = 'cloth' | 'copper' | 'tea' | 'amber' | 'salt' | 'glass'
export type Card = CargoKind | 'gas'
export type Axis = 'EW' | 'NE-SW' | 'NS' | 'NW-SE'

/** Which of the maps in `content/` is played. */
export type MapId = 'small' | 'full'

export type PlayerId = string
export type IslandId = string
export type RouteId = string
export type ContractId = string

export interface Island {
  readonly id: IslandId
  readonly name: string
  readonly x: number
  readonly y: number
}

export interface Route {
  readonly id: RouteId
  readonly a: IslandId
  readonly b: IslandId
  readonly length: number
  readonly cargo: CargoKind | 'mixed'
  readonly axis: Axis
}

export interface Contract {
  readonly id: ContractId
  readonly a: IslandId
  readonly b: IslandId
  readonly value: number
}

export interface Balance {
  readonly minPlayers: number
  readonly maxPlayers: number
  readonly cardsPerCargo: number
  readonly gasCards: number
  readonly startingCards: number
  readonly startingContracts: number
  readonly startingContractsMinKept: number
  readonly docks: number
  readonly dockRefillTo: number
  readonly dockCapacity: number
  readonly rounds: number
  readonly roundsPerSeason: number
  readonly actionsPerTurn: number
  readonly blindCards: number
  readonly offeredContracts: number
  readonly offeredContractsMinKept: number
  readonly handLimit: number
  readonly windAlong: number
  readonly windAcross: number
  readonly minRouteCost: number
  readonly secondBoardMinLength: number
  readonly secondBoardSurcharge: number
  readonly secondBoardCompensation: number
  readonly routePoints: Readonly<Record<number, number>>
  readonly sameSeasonBonus: number
  /** Shares of the value lost for a missed contract, rounded up. */
  readonly missedStartingContract: number
  readonly missedDrawnContract: number
  readonly networkBonus: number
}

/** Everything the rules need to know about a particular map. Data only. */
export interface Content {
  readonly id: MapId
  readonly islands: readonly Island[]
  readonly routes: readonly Route[]
  readonly contracts: readonly Contract[]
  readonly balance: Balance
}

export type Seed = readonly [number, number, number, number]
export type RngState = [number, number, number, number]

/**
 * `bonus`: completed in the season it was received.
 * `plain`: completed later, or already connected when received.
 */
export type Completion = 'bonus' | 'plain'

export interface HeldContract {
  id: ContractId
  season: number
  /** Taken during the game, not at the start: costs less when missed. */
  drawn: boolean
  completion: Completion | null
}

export interface ContractOffer {
  contracts: ContractId[]
  minKept: number
}

export interface PlayerState {
  hand: Card[]
  contracts: HeldContract[]
  offer: ContractOffer | null
}

export interface TurnState {
  /** Place in the order of the current round, from 0. */
  position: number
  actionsLeft: number
  vaneUsed: boolean
}

/** The complete state, secrets included. Plain JSON without `undefined`. */
export interface GameState {
  map: MapId
  rng: RngState
  phase: 'setup' | 'playing' | 'finished'
  playerOrder: PlayerId[]
  /** Index in `playerOrder` of the player who opens the first season. */
  startIndex: number
  players: Record<PlayerId, PlayerState>
  /** From 1. */
  round: number
  turn: TurnState | null
  deck: Card[]
  discard: Card[]
  docks: Card[][]
  /** One axis per round, in order. */
  windDeck: Axis[]
  /** Vane turns made this round in 45° steps, counter-clockwise positive. */
  windShift: number
  /** Owners in the order they claimed the route. */
  routes: Record<RouteId, PlayerId[]>
  /** The top is at index 0. */
  contractDeck: ContractId[]
  result: GameResult | null
}

export type Rotation = 'cw' | 'ccw'

export type Action =
  | { type: 'chooseContracts'; keep: ContractId[] }
  | { type: 'loadDock'; dock: number }
  | { type: 'loadBlind' }
  | { type: 'claimRoute'; routeId: RouteId; payment: Card[] }
  | { type: 'drawContracts' }
  | { type: 'turnVane'; card: Card; rotation: Rotation }
  | { type: 'endTurn'; discard: Card[] }

export type Reason =
  | 'unknown-player'
  | 'unknown-action'
  | 'setup-not-finished'
  | 'game-finished'
  | 'not-your-turn'
  | 'no-actions-left'
  | 'contract-choice-pending'
  | 'no-contract-choice'
  | 'invalid-contract-choice'
  | 'too-few-contracts-kept'
  | 'no-contracts-left'
  | 'last-round'
  | 'unknown-dock'
  | 'dock-empty'
  | 'no-cargo-left'
  | 'unknown-route'
  | 'route-already-yours'
  | 'route-full'
  | 'second-board-not-allowed'
  | 'not-enough-cargo'
  | 'invalid-payment'
  | 'card-not-in-hand'
  | 'vane-already-used'
  | 'invalid-rotation'
  | 'invalid-discard'

/** Either 'public' or the id of the only player who may see the event. */
export type Visibility = string

type EventBody =
  | { type: 'dockLoaded'; playerId: PlayerId; dock: number; cards: Card[] }
  | { type: 'dockRefilled'; dock: number; cards: Card[] }
  | { type: 'blindLoaded'; playerId: PlayerId; count: number }
  | { type: 'cargoReceived'; cards: Card[] }
  | { type: 'deckReshuffled'; count: number }
  | { type: 'routeClaimed'; playerId: PlayerId; routeId: RouteId; payment: Card[]; secondBoard: boolean }
  | { type: 'ownerCompensated'; playerId: PlayerId; routeId: RouteId; count: number }
  | { type: 'contractsOffered'; playerId: PlayerId; count: number }
  | { type: 'contractsRevealed'; contracts: ContractId[] }
  | { type: 'contractsChosen'; playerId: PlayerId; kept: number; returned: number }
  | { type: 'contractCompleted'; contractId: ContractId }
  | { type: 'vaneTurned'; playerId: PlayerId; card: Card; rotation: Rotation; wind: Axis }
  | { type: 'cargoDiscarded'; playerId: PlayerId; cards: Card[] }
  | { type: 'turnStarted'; playerId: PlayerId }
  | { type: 'roundStarted'; round: number; season: number; wind: Axis }
  | { type: 'gameFinished' }

/** Describes what happened, for animations only. */
export type GameEvent = EventBody & { visibility: Visibility }

export type ApplyResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; reason: Reason }

export interface ContractResult {
  id: ContractId
  completion: Completion | null
  points: number
}

export interface PlayerResult {
  playerId: PlayerId
  routePoints: number
  contracts: ContractResult[]
  completedContracts: number
  networkSize: number
  networkBonus: number
  cardsLeft: number
  total: number
}

export interface GameResult {
  players: PlayerResult[]
  /** More than one winner means a shared victory. */
  winners: PlayerId[]
}

export interface PublicPlayer {
  id: PlayerId
  handCount: number
  contractCount: number
  choosingContracts: boolean
  routePoints: number
}

export interface PublicView {
  map: MapId
  phase: GameState['phase']
  round: number
  rounds: number
  season: number
  wind: Axis
  /** The wind of the next round, `null` in the last one. */
  forecast: Axis | null
  /** `position` is the place in the order of this round, from 0. */
  turn: { playerId: PlayerId; position: number; actionsLeft: number; vaneUsed: boolean } | null
  players: PublicPlayer[]
  docks: Card[][]
  deckCount: number
  discard: Card[]
  contractDeckCount: number
  routes: Record<RouteId, PlayerId[]>
  result: GameResult | null
}

export interface RouteOption {
  /** Final price for this player, `null` when they can never claim the route now. */
  cost: number | null
  secondBoard: boolean
  /** A valid payment that spends as little gas as possible. */
  payment: Card[] | null
  blocked: Reason | null
}

export interface PlayerOptions {
  docks: (Reason | null)[]
  loadBlind: Reason | null
  drawContracts: Reason | null
  turnVane: Reason | null
  endTurn: { blocked: Reason | null; discardCount: number }
  routes: Record<RouteId, RouteOption>
}

export interface PrivateView {
  playerId: PlayerId
  hand: Card[]
  contracts: HeldContract[]
  offer: ContractOffer | null
  options: PlayerOptions
}
