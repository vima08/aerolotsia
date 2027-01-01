import { use, useEffect, useMemo, useRef, useState } from 'react'
import type { MapId, Seed } from '../engine/index.ts'
import { createDealer, type Dealer, type TableSnapshot } from '../host/dealer.ts'
import { connecting } from '../net/index.ts'
import { SCHEMA_VERSION, type HostRoom, type Transport } from '../net/transport.ts'
import { useWatch } from '../shared/hooks.ts'
import { Connecting } from '../shared/Connecting.tsx'
import { exclusiveTabId, randomRoomCode } from '../shared/ids.ts'
import { recallRoom, rememberRoom } from '../shared/lastRoom.ts'
import { hashFor } from '../shared/route.ts'
import { useWakeLock } from '../shared/useWakeLock.ts'
import { preloadArt } from './art.ts'
import { Backdrop } from './Backdrop.tsx'
import { describeEvent } from './describe.ts'
import { Lobby } from './Lobby.tsx'
import { TableGame } from './TableGame.tsx'
import './table.css'

const LOG_LINES = 5

const claimingSession = exclusiveTabId('session')

function newSeed(): Seed {
  const [a = 0, b = 0, c = 0, d = 0] = crypto.getRandomValues(new Uint32Array(4))
  return [a, b, c, d]
}

async function openRoom(transport: Transport, session: string) {
  let code = randomRoomCode()
  while (!(await transport.createRoom(code, session))) code = randomRoomCode()
  window.location.hash = hashFor('table', code)
}

function NewTable({ transport, session }: { transport: Transport; session: string }) {
  const last = recallRoom('table')
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  const open = () => {
    setState('busy')
    openRoom(transport, session).catch((error: unknown) => {
      console.error(error)
      setState('failed')
    })
  }
  return (
    <main className="screen">
      <h1>Стол</h1>
      <p>Откройте этот экран там, где его увидят все.</p>
      <button className="button" type="button" disabled={state === 'busy'} onClick={open}>
        Создать партию
      </button>
      {last && (
        <a className="button button-quiet" href={hashFor('table', last)}>
          Вернуться к партии {last}
        </a>
      )}
      {state === 'failed' && (
        <p className="error" role="alert">
          Не получилось создать партию. Проверьте интернет и попробуйте ещё раз.
        </p>
      )}
      {transport.kind === 'network' && (
        <a className="button button-quiet" href="?local#/table">
          Без сети, во вкладках этого браузера
        </a>
      )}
    </main>
  )
}

interface TableProps {
  transport: Transport
  session: string
}

function ActiveTable({ transport, session, room, version }: TableProps & { room: HostRoom; version: number }) {
  useWakeLock(true)
  const connected = useWatch(transport.watchConnected)
  const [snapshot, setSnapshot] = useState<TableSnapshot>()
  const [log, setLog] = useState<string[]>([])
  const [failure, setFailure] = useState<string | null>(null)
  /** The finished game after which people chose to change who plays next. */
  const [seatingAfter, setSeatingAfter] = useState<number | null>(null)
  const dealer = useRef<Dealer>(null)

  useEffect(() => rememberRoom('table', room.code), [room])
  useEffect(preloadArt, [])
  useEffect(() => {
    // A room opened by an older version: phones that do not know the new data must reload first.
    if (version < SCHEMA_VERSION) void room.claim(session).catch(console.error)
  }, [room, session, version])

  useEffect(() => {
    let loggedRev = 0
    const opened = createDealer({
      room,
      session,
      newSeed,
      onChange: (next) => {
        setSnapshot(next)
        if (next.rev === loggedRev) return
        loggedRev = next.rev
        const lines = next.events.flatMap((event) => describeEvent(next.game?.map ?? 'small', event, (id) => next.seats[id]?.name ?? 'Игрок') ?? [])
        setLog((previous) => [...previous, ...lines].slice(-LOG_LINES))
      },
      onError: (error) => {
        console.error(error)
        setFailure(String(error))
      },
    })
    dealer.current = opened
    const goOffline = room.stayOnline(session)
    return () => {
      opened.close()
      goOffline()
    }
  }, [room, session])

  if (failure !== null) {
    return (
      <main className="screen">
        <h1>Стол остановился</h1>
        <p>Партия сохранена. Обновите страницу, чтобы продолжить.</p>
        {/* A TV has no console, so a photo of this line is the only way to learn what happened. */}
        <p>
          <small>Если не поможет, сфотографируйте: {failure}</small>
        </p>
        <button className="button" type="button" onClick={() => window.location.reload()}>
          Обновить
        </button>
      </main>
    )
  }
  if (!snapshot) return <Connecting />

  const start = async (map: MapId) => {
    setLog([])
    await dealer.current?.startGame(map)
  }
  return (
    <>
      {connected === false && (
        <p className="offline" role="alert">
          Нет связи. Партия продолжится, когда интернет вернётся.
        </p>
      )}
      {Object.entries(snapshot.claims).map(([claimant, playerId]) => (
        <div key={claimant} className="claim" role="alertdialog" aria-label="Возврат места">
          <p>
            Новый телефон просит место игрока <strong>{snapshot.seats[playerId]?.name}</strong>. Это правда он?
          </p>
          <button className="button" type="button" onClick={() => void dealer.current?.returnSeat(claimant)}>
            Вернуть место
          </button>
          <button className="button button-quiet" type="button" onClick={() => void room.dropClaim(claimant)}>
            Отклонить
          </button>
        </div>
      ))}
      {snapshot.game && seatingAfter !== snapshot.rev ? (
        <TableGame
          rev={snapshot.rev}
          game={snapshot.game}
          events={snapshot.events}
          seats={snapshot.seats}
          log={log}
          onNewGame={(map) => void start(map)}
          onSeats={() => setSeatingAfter(snapshot.rev)}
        />
      ) : (
        <Lobby
          code={room.code}
          kind={transport.kind}
          seats={snapshot.seats}
          onStart={(map) => void start(map)}
          onRemove={(uid) => void room.removeSeat(uid)}
          onAddBot={({ id, ...seat }) => void room.addSeat(id, seat)}
        />
      )}
    </>
  )
}

function TableRoom({ transport, session, code }: TableProps & { code: string }) {
  const room = useMemo(() => transport.hostRoom(code), [transport, code])
  const meta = useWatch(room.watchMeta)

  if (meta === undefined) return <Connecting />
  if (meta === null) {
    return (
      <main className="screen">
        <h1>Партия {code} не найдена</h1>
        <a className="button" href="#/table">
          Создать новую
        </a>
      </main>
    )
  }
  if (!transport.canClaim(meta)) {
    return (
      <main className="screen">
        <h1>Этот стол открыт в другом браузере</h1>
        <p>Управлять партией может только браузер, в котором её создали.</p>
        <a className="button" href="#/table">
          Создать новую
        </a>
      </main>
    )
  }
  if (meta.hostSession !== session) {
    return (
      <main className="screen">
        <h1>{meta.hostOnline ? 'Этот стол открыт в другой вкладке' : 'Этот стол сейчас закрыт'}</h1>
        <p>Партией может управлять только один экран.</p>
        <button className="button" type="button" onClick={() => void room.claim(session)}>
          {meta.hostOnline ? 'Перехватить управление' : 'Продолжить здесь'}
        </button>
      </main>
    )
  }
  return <ActiveTable transport={transport} session={session} room={room} version={meta.schemaVersion} />
}

export default function TableScreen({ room }: { room: string | null }) {
  const transport = use(connecting)
  const session = use(claimingSession)
  return (
    <>
      <Backdrop />
      {room === null ? (
        <NewTable transport={transport} session={session} />
      ) : (
        <TableRoom key={room} transport={transport} session={session} code={room} />
      )}
    </>
  )
}
