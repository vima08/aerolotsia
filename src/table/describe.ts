import type { GameEvent, MapId } from '../engine/index.ts'
import { AXIS_NAMES, CARGO, cardsText, findRoute, pathName, plural } from '../shared/labels.ts'

function routeName(map: MapId, id: string): string {
  const route = findRoute(map, id)
  return route ? pathName(route) : id
}

/** A line for the table log. Events that are clear from the screen itself give `null`. */
export function describeEvent(map: MapId, event: GameEvent, name: (playerId: string) => string): string | null {
  switch (event.type) {
    case 'dockLoaded':
      return `${name(event.playerId)}: док ${event.dock + 1}, ${cardsText(event.cards.length)}`
    case 'blindLoaded':
      return `${name(event.playerId)}: ${cardsText(event.count)} вслепую`
    case 'routeClaimed':
      return `${name(event.playerId)}: ${event.secondBoard ? 'второй борт' : 'маршрут'} ${routeName(map, event.routeId)}`
    case 'ownerCompensated':
      return `${name(event.playerId)}: ${cardsText(event.count)} за второй борт соседа`
    case 'contractsChosen':
      return `${name(event.playerId)}: ${plural(event.kept, 'контракт', 'контракта', 'контрактов')} в работу`
    case 'vaneTurned':
      return `${name(event.playerId)}: флюгер, ${CARGO[event.card].name.toLowerCase()} в сброс. Ветер ${AXIS_NAMES[event.wind]}`
    case 'cargoDiscarded':
      return `${name(event.playerId)}: лишний груз в сброс, ${cardsText(event.cards.length)}`
    case 'deckReshuffled':
      return 'Сброс перемешан в новую колоду'
    case 'roundStarted':
      return `Раунд ${event.round}. Ветер ${AXIS_NAMES[event.wind]}`
    default:
      return null
  }
}
