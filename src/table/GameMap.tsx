import { FIELD, prototypeContent } from '../content/prototype.ts'
import type { Island, PublicView, Route } from '../engine/index.ts'
import type { Seats } from '../net/transport.ts'
import { CargoIcon } from '../shared/CargoIcon.tsx'
import { CompanyPatterns } from '../shared/companies.tsx'
import { CARGO } from '../shared/labels.ts'

const ISLAND_RADIUS = 46
const ISLAND_GAP = 62
const TRACK = 30
const CELL_GAP = 8

const islands = new Map(prototypeContent.islands.map((island) => [island.id, island]))

function RouteTrack({ route, a, b, owners }: { route: Route; a: Island; b: Island; owners: number[] }) {
  // Drawn left to right, so that the cargo badge always hangs above the track.
  const [from, to] = a.x <= b.x ? [a, b] : [b, a]
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  const free = Math.hypot(dx, dy) - ISLAND_GAP * 2
  const cell = (free - CELL_GAP * (route.length - 1)) / route.length
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI
  const lane = TRACK / Math.max(1, owners.length)

  return (
    <g data-route={route.id} data-owners={owners.length}>
      <g transform={`translate(${from.x} ${from.y}) rotate(${angle}) translate(${ISLAND_GAP} ${-TRACK / 2})`}>
        {Array.from({ length: route.length }, (_, index) => {
          const x = index * (cell + CELL_GAP)
          return (
            <g key={index}>
              <rect x={x} width={cell} height={TRACK} rx="6" fill={CARGO[route.cargo].color} fillOpacity="0.35" />
              {owners.map((color, place) => (
                <rect key={color} x={x} y={place * lane} width={cell} height={lane} rx="4" fill={`url(#company-${color})`} />
              ))}
              <rect x={x} width={cell} height={TRACK} rx="6" fill="none" stroke="#F3E7D0" strokeWidth="3" strokeDasharray={owners.length ? undefined : '8 5'} />
            </g>
          )
        })}
      </g>
      <g transform={`translate(${(from.x + to.x) / 2 + (dy / Math.hypot(dx, dy)) * 40} ${(from.y + to.y) / 2 - (dx / Math.hypot(dx, dy)) * 40})`}>
        <circle r="22" fill="#F3E7D0" stroke="#1B1F24" strokeWidth="2" />
        <CargoIcon kind={route.cargo} size={30} x={-15} y={-15} />
      </g>
    </g>
  )
}

/** Routes, islands and captions are separate layers; the islands are stand-ins until stage 5. */
export function GameMap({ routes, seats }: { routes: PublicView['routes']; seats: Seats }) {
  return (
    <svg className="map" viewBox={`0 0 ${FIELD.width} ${FIELD.height}`} role="img" aria-label="Карта островов и маршрутов">
      <CompanyPatterns />
      <g>
        {prototypeContent.routes.map((route) => {
          const [a, b] = [islands.get(route.a), islands.get(route.b)]
          const owners = (routes[route.id] ?? []).map((id) => seats[id]?.color ?? 0)
          return a && b ? <RouteTrack key={route.id} route={route} a={a} b={b} owners={owners} /> : null
        })}
      </g>
      <g>
        {prototypeContent.islands.map(({ id, x, y }) => (
          <g key={id} transform={`translate(${x} ${y})`} stroke="#1B1F24" strokeWidth="3">
            <path d={`M${-ISLAND_RADIUS} 0L-12 44 0 34 14 46 ${ISLAND_RADIUS} 0Z`} fill="#6B5B4B" />
            <ellipse rx={ISLAND_RADIUS} ry="22" fill="#7FA06A" />
            <path d="M-14-4v-20l14-12 14 12v20Z" fill="#F3E7D0" />
          </g>
        ))}
      </g>
      <g className="map-names">
        {prototypeContent.islands.map(({ id, name, x, y }) => (
          <text key={id} x={x} y={y + 80}>
            {name}
          </text>
        ))}
      </g>
    </svg>
  )
}
