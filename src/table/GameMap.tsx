import { MAPS } from '../content/maps.ts'
import { FIELD } from '../content/prototype.ts'
import type { Island, MapId, PublicView, Route } from '../engine/index.ts'
import type { Seats } from '../net/transport.ts'
import { CargoIcon } from '../shared/CargoIcon.tsx'
import { CompanyPatterns } from '../shared/companies.tsx'
import { CARGO } from '../shared/labels.ts'
import { islandArt, shipArt } from './art.ts'

interface Look {
  island: number
  /** From the middle of an island to the first cell of a route. */
  gap: number
  track: number
  cellGap: number
  ship: { width: number; height: number }
  sign: number
  signOffset: number
  caption: { font: number; letter: number; padding: number; height: number }
  /** The painted islands and their captions need a little more room at the bottom than at the top. */
  top: number
}

const LOOKS: Readonly<Record<MapId, Look>> = {
  small: {
    island: 176,
    gap: 74,
    track: 28,
    cellGap: 8,
    ship: { width: 132, height: 66 },
    sign: 23,
    signOffset: 42,
    caption: { font: 30, letter: 17, padding: 26, height: 38 },
    top: 36,
  },
  full: {
    island: 134,
    gap: 56,
    track: 25,
    cellGap: 6,
    ship: { width: 108, height: 54 },
    sign: 19,
    signOffset: 35,
    caption: { font: 24, letter: 13.6, padding: 20, height: 31 },
    top: 26,
  },
}

interface Owner {
  id: string
  color: number
}

interface Track {
  look: Look
  route: Route
  from: Island
  to: Island
  owners: Owner[]
}

function Cells({ look, route, from, to, owners }: Track) {
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  const free = Math.hypot(dx, dy) - look.gap * 2
  const cell = (free - look.cellGap * (route.length - 1)) / route.length
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI
  const lane = look.track / Math.max(1, owners.length)

  return (
    <g data-route={route.id} data-owners={owners.length} transform={`translate(${from.x} ${from.y}) rotate(${angle}) translate(${look.gap} ${-look.track / 2})`}>
      {Array.from({ length: route.length }, (_, index) => {
        const x = index * (cell + look.cellGap)
        return (
          <g key={index}>
            <rect x={x} width={cell} height={look.track} rx="6" fill={CARGO[route.cargo].color} fillOpacity="0.45" />
            {owners.map(({ id, color }, place) => (
              <rect
                key={id}
                data-lane={`${route.id}/${id}`}
                x={x}
                y={place * lane}
                width={cell}
                height={lane}
                rx="4"
                fill={`url(#company-${color})`}
              />
            ))}
            <rect x={x} width={cell} height={look.track} rx="6" fill="none" stroke="#F3E7D0" strokeWidth="3" strokeDasharray={owners.length ? undefined : '8 5'} />
          </g>
        )
      })}
    </g>
  )
}

/** 0 for a horizontal route, 1 for a vertical one. */
const steepness = ({ from, to }: Track) => Math.abs(to.y - from.y) / Math.hypot(to.x - from.x, to.y - from.y)

/** One airship flies in the middle of its route, two share it. Steep routes keep clear of the caption below the upper island. */
function berth(track: Track, place: number): number {
  const steep = steepness(track)
  const fromTop = track.owners.length === 1 ? 0.5 + 0.06 * steep : place === 0 ? 1 / 3 + 0.1 * steep : 2 / 3 + 0.03 * steep
  return track.from.y <= track.to.y ? fromTop : 1 - fromTop
}

function Ships(track: Track) {
  const { look, route, from, to, owners } = track
  return owners.map(({ id, color }, place) => {
    const share = berth(track, place)
    const x = from.x + (to.x - from.x) * share
    const y = from.y + (to.y - from.y) * share
    return (
      <g key={id} className="map-ship" style={{ transform: `translate(${x}px, ${y}px)` }}>
        <image
          data-ship={`${route.id}/${id}`}
          data-dx={from.x - x}
          data-dy={from.y - y}
          href={shipArt(color)}
          x={-look.ship.width / 2}
          y={-look.ship.height * 0.62}
          {...look.ship}
        />
      </g>
    )
  })
}

function CargoSign(track: Track) {
  const { look, route, from, to, owners } = track
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  const length = Math.hypot(dx, dy)
  // An airship is wide, so on a steep route the sign moves further aside.
  const offset = look.signOffset + (owners.length > 0 ? 10 + 26 * steepness(track) : 0)
  const x = (from.x + to.x) / 2 + (dy / length) * offset
  const y = (from.y + to.y) / 2 - (dx / length) * offset
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={look.sign} fill="#F3E7D0" stroke="#1B1F24" strokeWidth="2.5" />
      <CargoIcon kind={route.cargo} size={look.sign * 1.4} x={-look.sign * 0.7} y={-look.sign * 0.7} />
    </g>
  )
}

/** Routes, islands, airships, signs and captions are separate layers. */
export function GameMap({ map, routes, seats }: { map: MapId; routes: PublicView['routes']; seats: Seats }) {
  const look = LOOKS[map]
  const { caption } = look
  const content = MAPS[map]
  const islands = new Map(content.islands.map((island) => [island.id, island]))
  const tracks = content.routes.flatMap<Track>((route) => {
    const [a, b] = [islands.get(route.a), islands.get(route.b)]
    if (!a || !b) return []
    const owners = (routes[route.id] ?? []).map((id) => ({ id, color: seats[id]?.color ?? 0 }))
    // From left to right, so that the sign always hangs above the track and airships fly forward.
    const [from, to] = a.x <= b.x ? [a, b] : [b, a]
    return [{ look, route, from, to, owners }]
  })

  return (
    <svg className="map" viewBox={`0 ${look.top} ${FIELD.width} ${FIELD.height}`} role="img" aria-label="Карта островов и маршрутов">
      <CompanyPatterns />
      <g>
        {tracks.map((track) => (
          <Cells key={track.route.id} {...track} />
        ))}
      </g>
      <g>
        {content.islands.map(({ id, x, y }) => (
          <image key={id} href={islandArt(id)} x={x - look.island / 2} y={y - look.island / 2} width={look.island} height={look.island} />
        ))}
      </g>
      <g>
        {tracks.map((track) => (
          <Ships key={track.route.id} {...track} />
        ))}
      </g>
      <g>
        {/* A full route cannot be claimed any more, so its price does not matter. */}
        {tracks.filter(({ owners }) => owners.length < 2).map((track) => (
          <CargoSign key={track.route.id} {...track} />
        ))}
      </g>
      <g className="map-names" fontSize={caption.font}>
        {content.islands.map(({ id, name, x, y }) => (
          <g key={id} transform={`translate(${x} ${y + look.island / 2 + 8})`}>
            <rect
              x={-(name.length * caption.letter + caption.padding) / 2}
              y={-caption.height / 2}
              width={name.length * caption.letter + caption.padding}
              height={caption.height}
              rx={caption.height / 2}
            />
            <text y={caption.font / 3}>{name}</text>
          </g>
        ))}
      </g>
    </svg>
  )
}
