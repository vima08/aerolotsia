import { use, useEffect, useMemo, useRef, useState } from 'react'
import { prototypeContent } from '../content/prototype.ts'
import { createEngine, type Seed } from '../engine/index.ts'
import { createDealer, type Dealer, type TableSnapshot } from '../host/dealer.ts'
import { connecting } from '../net/index.ts'
import type { HostRoom, Transport } from '../net/transport.ts'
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

async function openRoom(transport: Transport) {
  let code = randomRoomCode()
  while (!(await transport.createRoom(code, session))) code = randomRoomCode()
  window.location.hash = hashFor('table', code)
}

function NewTable({ transport }: { transport: Transport }) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  const open = () => {
    setState('busy')
    openRoom(transport).catch((error: unknown) => {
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

function ActiveTable({ transport, room }: { transport: Transport; room: HostRoom }) {
  const connected = useWatch(transport.watchConnected)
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
      {snapshot.game ? (
        <TableGame game={snapshot.game} seats={snapshot.seats} log={log} onNewGame={start} />
      ) : (
        <Lobby
          code={room.code}
          kind={transport.kind}
          seats={snapshot.seats}
          onStart={start}
          onRemove={(uid) => void room.removeSeat(uid)}
        />
      )}
    </>
  )
}

function TableRoom({ transport, code }: { transport: Transport; code: string }) {
  const room = useMemo(() => transport.hostRoom(code), [transport, code])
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
        <h1>Этот стол открыт в другой вкладке</h1>
        <p>Партией может управлять только один экран.</p>
        <button className="button" type="button" onClick={() => void room.claim(session)}>
          Перехватить управление
        </button>
      </main>
    )
  }
  return <ActiveTable transport={transport} room={room} />
}

export default function TableScreen({ room }: { room: string | null }) {
  const transport = use(connecting)
  return room === null ? <NewTable transport={transport} /> : <TableRoom key={room} transport={transport} code={room} />
}
