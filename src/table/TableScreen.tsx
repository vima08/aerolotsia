import { useEffect, useMemo, useRef, useState } from 'react'
import { prototypeContent } from '../content/prototype.ts'
import { createEngine, type Seed } from '../engine/index.ts'
import { createDealer, type Dealer, type TableSnapshot } from '../host/dealer.ts'
import { transport } from '../net/index.ts'
import type { HostRoom } from '../net/transport.ts'
import { useWatch } from '../shared/hooks.ts'
import { randomRoomCode, tabId } from '../shared/ids.ts'
import { hashFor } from '../shared/route.ts'
import { describeEvent } from './describe.ts'
import { Lobby } from './Lobby.tsx'
import { TableGame } from './TableGame.tsx'
import './table.css'

const LOG_LINES = 5

const engine = createEngine(prototypeContent)
const session = tabId('session')

function newSeed(): Seed {
  const [a = 0, b = 0, c = 0, d = 0] = crypto.getRandomValues(new Uint32Array(4))
  return [a, b, c, d]
}

async function openRoom() {
  let code = randomRoomCode()
  while (!(await transport.createRoom(code, session))) code = randomRoomCode()
  window.location.hash = hashFor('table', code)
}

function NewTable() {
  return (
    <main className="screen">
      <h1>Стол</h1>
      <p>Откройте этот экран там, где его увидят все.</p>
      <button className="button" type="button" onClick={() => void openRoom()}>
        Создать партию
      </button>
    </main>
  )
}

function ActiveTable({ room }: { room: HostRoom }) {
  const [snapshot, setSnapshot] = useState<TableSnapshot>()
  const [log, setLog] = useState<string[]>([])
  const [failed, setFailed] = useState(false)
  const dealer = useRef<Dealer>(null)

  useEffect(() => {
    let loggedRev = 0
    const opened = createDealer({
      room,
      session,
      engine,
      newSeed,
      onChange: (next) => {
        setSnapshot(next)
        if (next.rev === loggedRev) return
        loggedRev = next.rev
        const lines = next.events.flatMap((event) => describeEvent(event, (id) => next.seats[id]?.name ?? 'Игрок') ?? [])
        setLog((previous) => [...previous, ...lines].slice(-LOG_LINES))
      },
      onError: (error) => {
        console.error(error)
        setFailed(true)
      },
    })
    dealer.current = opened
    const goOffline = room.stayOnline(session)
    return () => {
      opened.close()
      goOffline()
    }
  }, [room])

  if (failed) {
    return (
      <main className="screen">
        <h1>Стол остановился</h1>
        <p>Партия сохранена. Обновите страницу, чтобы продолжить.</p>
        <button className="button" type="button" onClick={() => window.location.reload()}>
          Обновить
        </button>
      </main>
    )
  }
  if (!snapshot) return <p className="screen">Загрузка…</p>

  const start = () => {
    setLog([])
    void dealer.current?.startGame()
  }
  if (!snapshot.game) {
    return <Lobby code={room.code} seats={snapshot.seats} onStart={start} onRemove={(uid) => void room.removeSeat(uid)} />
  }
  return <TableGame game={snapshot.game} seats={snapshot.seats} log={log} onNewGame={start} />
}

function TableRoom({ code }: { code: string }) {
  const room = useMemo(() => transport.hostRoom(code), [code])
  const meta = useWatch(room.watchMeta)

  if (meta === undefined) return <p className="screen">Загрузка…</p>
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
  if (meta.hostSession !== session) {
    return (
      <main className="screen">
        <h1>Этот стол открыт в другой вкладке</h1>
        <p>Партией может управлять только один экран.</p>
        <button className="button" type="button" onClick={() => void room.claim(session)}>
          Перехватить управление
        </button>
      </main>
    )
  }
  return <ActiveTable room={room} />
}

export default function TableScreen({ room }: { room: string | null }) {
  return room === null ? <NewTable /> : <TableRoom key={room} code={room} />
}
