import { useState } from 'react'
import { COMPANY_COUNT, type Seats } from '../net/transport.ts'
import { CompanyBadge } from '../shared/companies.tsx'
import { recallRoom } from '../shared/lastRoom.ts'
import { hashFor } from '../shared/route.ts'
import { InstallHint } from './InstallHint.tsx'

export function CodeForm({ missing }: { missing?: string }) {
  const [code, setCode] = useState('')
  const complete = code.length === 6
  const last = recallRoom('hand')
  return (
    <main className="screen">
      <h1>Рука</h1>
      {missing && <p className="error">Партия {missing} не найдена.</p>}
      {last && last !== missing && (
        <a className="button" href={hashFor('hand', last)}>
          Вернуться в партию {last}
        </a>
      )}
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          if (complete) window.location.hash = hashFor('hand', code)
        }}
      >
        <label>
          Код со стола
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="off"
            placeholder="000000"
          />
        </label>
        <button className="button" type="submit" disabled={!complete}>
          Войти
        </button>
      </form>
      <InstallHint />
    </main>
  )
}

function freeColors(seats: Seats, uid: string): number[] {
  const taken = new Set(Object.entries(seats).flatMap(([id, { color }]) => (id === uid ? [] : [color])))
  return Array.from({ length: COMPANY_COUNT }, (_, color) => color).filter((color) => !taken.has(color))
}

interface SeatFormProps {
  seats: Seats
  uid: string
  onJoin: (seat: { name: string; color: number }) => void
}

export function SeatForm({ seats, uid, onJoin }: SeatFormProps) {
  const [name, setName] = useState('')
  const [picked, setPicked] = useState<number | null>(null)
  const free = freeColors(seats, uid)
  const color = picked !== null && free.includes(picked) ? picked : free[0]
  const trimmed = name.trim()

  return (
    <main className="screen">
      <h1>Садитесь за стол</h1>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          if (trimmed && color !== undefined) onJoin({ name: trimmed, color })
        }}
      >
        <label>
          Ваше имя
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={16} autoComplete="given-name" />
        </label>
        <fieldset className="companies">
          <legend>Компания</legend>
          {free.map((option) => (
            <button key={option} type="button" aria-pressed={option === color} onClick={() => setPicked(option)}>
              <CompanyBadge color={option} width={56} />
            </button>
          ))}
        </fieldset>
        <button className="button" type="submit" disabled={!trimmed}>
          Сесть
        </button>
      </form>
      <InstallHint />
    </main>
  )
}
