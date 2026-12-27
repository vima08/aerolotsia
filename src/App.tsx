import { lazy, Suspense, useSyncExternalStore } from 'react'
import { parseRoute } from './shared/route.ts'

// Each mode is a separate chunk: phones must not download table code or art.
const TableScreen = lazy(() => import('./table/TableScreen.tsx'))
const HandScreen = lazy(() => import('./hand/HandScreen.tsx'))

function subscribeToHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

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
  const route = useSyncExternalStore(subscribeToHash, () => parseRoute(window.location.hash))

  if (route === 'home') return <HomeScreen />
  return (
    <Suspense fallback={<p className="screen">Загрузка…</p>}>
      {route === 'table' ? <TableScreen /> : <HandScreen />}
    </Suspense>
  )
}
