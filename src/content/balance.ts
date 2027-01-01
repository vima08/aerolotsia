import type { Balance } from '../engine/types.ts'

export const prototypeBalance: Balance = {
  minPlayers: 2,
  maxPlayers: 3,

  cardsPerCargo: 12,
  gasCards: 10,
  startingCards: 4,
  startingContracts: 3,
  startingContractsMinKept: 2,

  docks: 3,
  dockRefillTo: 2,
  dockCapacity: 4,

  rounds: 6,
  roundsPerSeason: 3,

  actionsPerTurn: 2,
  blindCards: 3,
  offeredContracts: 2,
  offeredContractsMinKept: 1,
  handLimit: 10,

  windAlong: -1,
  windAcross: 1,
  minRouteCost: 1,
  secondBoardMinLength: 3,
  secondBoardSurcharge: 1,
  secondBoardCompensation: 1,

  routePoints: { 2: 2, 3: 4, 4: 6, 5: 9 },
  sameSeasonBonus: 2,
  missedStartingContract: 1 / 2,
  missedDrawnContract: 1 / 4,
  networkBonus: 5,
}

/** The full map: more players and three seasons, everything else as on the small one. */
export const fullBalance: Balance = {
  ...prototypeBalance,
  maxPlayers: 5,
  rounds: 9,
}
