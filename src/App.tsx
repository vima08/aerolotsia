import { lazy, Suspense } from 'react'
import { ErrorBoundary } from './shared/ErrorBoundary.tsx'
import { useRoute } from './shared/hooks.ts'

// Each mode is a separate chunk: phones must not download table code or art.
const TableScreen = lazy(() => import('./table/TableScreen.tsx'))
const HandScreen = lazy(() => import('./hand/HandScreen.tsx'))

function HomeScreen() {
  return (
    <main className="screen">
      <h1>Аэролоция</h1>
      <p>Что будет на этом экране?</p>
      <a className="button" href="#/table">
        Стол
      </a>
      <a className="button" href="#/hand">
        Рука
      </a>
    </main>
  )
}

export function App() {
  const { mode, room } = useRoute()

  if (mode === 'home') return <HomeScreen />
  return (
    <ErrorBoundary>
      <Suspense fallback={<p className="screen">Подключаемся…</p>}>
        {mode === 'table' ? <TableScreen room={room} /> : <HandScreen room={room} />}
      </Suspense>
    </ErrorBoundary>
  )
}
