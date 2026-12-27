import { lazy, Suspense } from 'react'
import { ErrorBoundary } from './shared/ErrorBoundary.tsx'
import { Connecting } from './shared/Connecting.tsx'
import { useRoute } from './shared/hooks.ts'
import { UpdateBanner } from './shared/UpdateBanner.tsx'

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
  return (
    <>
      {mode === 'home' ? (
        <HomeScreen />
      ) : (
        <ErrorBoundary>
          <Suspense fallback={<Connecting />}>
            {mode === 'table' ? <TableScreen room={room} /> : <HandScreen room={room} />}
          </Suspense>
        </ErrorBoundary>
      )}
      <UpdateBanner />
    </>
  )
}
