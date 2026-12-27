import { useEffect, useState } from 'react'

const SLOW_MS = 5000

export function Connecting() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => clearTimeout(timer)
  }, [])
  return (
    <main className="screen">
      <p role="status">Подключаемся…</p>
      {slow && <p>Дольше обычного. Проверьте интернет: игра продолжится сама, когда он появится.</p>}
    </main>
  )
}
