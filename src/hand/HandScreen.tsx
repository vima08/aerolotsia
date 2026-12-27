import { useEffect, useMemo } from 'react'
import { prototypeBalance } from '../content/balance.ts'
import { transport } from '../net/index.ts'
import { readPrivateSnapshot, readPublicView } from '../net/schema.ts'
import { CompanyBadge } from '../shared/companies.tsx'
import { useWatch } from '../shared/hooks.ts'
import { HandGame } from './HandGame.tsx'
import { CodeForm, SeatForm } from './JoinForms.tsx'
import './hand.css'

function Notice({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <main className="screen">
      <h1>{title}</h1>
      {children}
    </main>
  )
}

function HandRoom({ code }: { code: string }) {
  const room = useMemo(() => transport.playerRoom(code), [code])
  const meta = useWatch(room.watchMeta)
  const seats = useWatch(room.watchSeats)
  const publicNode = useWatch(room.watchPublic)
  const privateNode = useWatch(room.watchPrivate)
  const game = useMemo(() => readPublicView(publicNode?.json ?? null), [publicNode])
  const own = useMemo(() => readPrivateSnapshot(privateNode?.json ?? null), [privateNode])

  const seat = seats?.[room.uid]
  const seated = seat !== undefined
  useEffect(() => (seated ? room.stayOnline() : undefined), [room, seated])

  if (meta === undefined || seats === undefined || publicNode === undefined || privateNode === undefined) {
    return <p className="screen">Загрузка…</p>
  }
  if (meta === null) return <CodeForm missing={code} />

  if (seat && game && own && privateNode) {
    return (
      <main className="hand">
        <HandGame room={room} seats={seats} game={game} rev={privateNode.rev} own={own} tableOnline={meta.hostOnline} />
      </main>
    )
  }

  if (game && game.phase !== 'finished') {
    return (
      <Notice title="Партия уже идёт">
        <p>Сесть за стол можно, когда она закончится.</p>
      </Notice>
    )
  }
  if (!seat) {
    if (Object.keys(seats).length >= prototypeBalance.maxPlayers) {
      return (
        <Notice title="Мест нет">
          <p>За столом уже {prototypeBalance.maxPlayers} игрока.</p>
        </Notice>
      )
    }
    return <SeatForm seats={seats} uid={room.uid} onJoin={(next) => void room.takeSeat(next)} />
  }
  return (
    <Notice title={seat.name}>
      <CompanyBadge color={seat.color} width={160} />
      <p role="status">{meta.hostOnline ? 'Вы за столом. Ждём начала партии.' : 'Ждём стол'}</p>
      <button className="button button-quiet" type="button" onClick={() => void room.leaveSeat()}>
        Встать из-за стола
      </button>
    </Notice>
  )
}

export default function HandScreen({ room }: { room: string | null }) {
  return room === null ? <CodeForm /> : <HandRoom key={room} code={room} />
}
