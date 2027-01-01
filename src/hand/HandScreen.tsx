import { use, useEffect, useMemo } from 'react'
import { isBot } from '../bots/seats.ts'
import { MAX_PLAYERS } from '../content/maps.ts'
import { connecting } from '../net/index.ts'
import { readPrivateSnapshot, readPublicView } from '../net/schema.ts'
import { SCHEMA_VERSION, type Transport } from '../net/transport.ts'
import { CompanyBadge } from '../shared/companies.tsx'
import { Connecting } from '../shared/Connecting.tsx'
import { useWatch } from '../shared/hooks.ts'
import { plural } from '../shared/labels.ts'
import { rememberRoom } from '../shared/lastRoom.ts'
import { useWakeLock } from '../shared/useWakeLock.ts'
import { HandGame } from './HandGame.tsx'
import { CodeForm, SeatForm } from './JoinForms.tsx'
import { ReclaimSeat } from './ReclaimSeat.tsx'
import './hand.css'

function Notice({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <main className="screen">
      <h1>{title}</h1>
      {children}
    </main>
  )
}

function HandRoom({ transport, code }: { transport: Transport; code: string }) {
  const room = useMemo(() => transport.playerRoom(code), [transport, code])
  const connected = useWatch(transport.watchConnected) ?? false
  const meta = useWatch(room.watchMeta)
  const seats = useWatch(room.watchSeats)
  const publicNode = useWatch(room.watchPublic)
  const privateNode = useWatch(room.watchPrivate)
  const claim = useWatch(room.watchClaim) ?? null
  const game = useMemo(() => readPublicView(publicNode?.json ?? null), [publicNode])
  const own = useMemo(() => readPrivateSnapshot(privateNode?.json ?? null), [privateNode])

  const seat = seats?.[room.uid]
  const seated = seat !== undefined
  useWakeLock(seated)
  useEffect(() => {
    if (!seated) return
    rememberRoom('hand', code)
    return room.stayOnline()
  }, [room, code, seated])

  if (meta === undefined || seats === undefined || publicNode === undefined || privateNode === undefined) {
    return <Connecting />
  }
  if (meta === null) return <CodeForm missing={code} />
  if (meta.schemaVersion > SCHEMA_VERSION) {
    return (
      <Notice title="Нужно обновить страницу">
        <p>На столе и на телефоне разные версии игры. Обновите страницу на обоих экранах.</p>
        <button className="button" type="button" onClick={() => window.location.reload()}>
          Обновить
        </button>
      </Notice>
    )
  }

  if (seat && game && own && privateNode) {
    return (
      <main className="hand">
        <HandGame room={room} seats={seats} game={game} rev={privateNode.rev} own={own} link={!connected ? 'offline' : meta.hostOnline ? 'ready' : 'no-table'} />
      </main>
    )
  }

  const full = Object.keys(seats).length >= MAX_PLAYERS
  if (game && !own && (game.phase !== 'finished' || full)) {
    return <ReclaimSeat room={room} game={game} seats={seats} claim={claim} />
  }
  if (!seat) {
    if (full) {
      return (
        <Notice title="Мест нет">
          <p>За столом уже {plural(MAX_PLAYERS, 'игрок', 'игрока', 'игроков')}.</p>
          {Object.keys(seats).some(isBot) && <p>Один из них — бот: уберите его на столе, и место освободится.</p>}
        </Notice>
      )
    }
    return <SeatForm seats={seats} uid={room.uid} onJoin={(next) => void room.takeSeat(next)} />
  }
  return (
    <Notice title={seat.name}>
      <CompanyBadge color={seat.color} width={160} />
      <p role="status">{!connected ? 'Нет связи' : meta.hostOnline ? 'Вы за столом. Ждём начала партии.' : 'Ждём стол'}</p>
      <button className="button button-quiet" type="button" onClick={() => void room.leaveSeat()}>
        Встать из-за стола
      </button>
    </Notice>
  )
}

export default function HandScreen({ room }: { room: string | null }) {
  const transport = use(connecting)
  return room === null ? <CodeForm /> : <HandRoom key={room} transport={transport} code={room} />
}
