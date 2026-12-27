import { Component, type ReactNode } from 'react'

/** Catches a failed sign-in or a chunk that could not be downloaded. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="screen">
        <h1>Не удалось подключиться</h1>
        <p>Проверьте интернет и обновите страницу. Начатая партия не потеряется.</p>
        <button className="button" type="button" onClick={() => window.location.reload()}>
          Обновить
        </button>
      </main>
    )
  }
}
