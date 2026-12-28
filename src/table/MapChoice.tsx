import { MAP_IDS, MAPS } from '../content/maps.ts'
import type { MapId } from '../engine/index.ts'
import { MAP_NAMES, plural } from '../shared/labels.ts'

interface Props {
  value: MapId
  players: number
  onChange: (map: MapId) => void
}

export function MapChoice({ value, players, onChange }: Props) {
  return (
    <fieldset className="map-choice">
      <legend>Карта</legend>
      {MAP_IDS.map((id) => {
        const { islands, balance } = MAPS[id]
        return (
          <label key={id}>
            <input type="radio" name="map" checked={value === id} disabled={players > balance.maxPlayers} onChange={() => onChange(id)} />
            <strong>{MAP_NAMES[id]}</strong>
            <span>
              {plural(islands.length, 'остров', 'острова', 'островов')}, {plural(balance.rounds, 'раунд', 'раунда', 'раундов')}, {balance.minPlayers}–
              {plural(balance.maxPlayers, 'игрок', 'игрока', 'игроков')}
            </span>
          </label>
        )
      })}
    </fieldset>
  )
}
