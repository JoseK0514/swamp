import { Component, lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { useLang } from '../lang'
import { Button } from './kit'

// Parts of the program that arrive when somebody opens them.

/** After an update, an open page asks for a file that is gone. Loading the page again brings the new one, once a minute at most. */
function reloaded() {
  try {
    if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem('reloaded') ?? 0) < 60_000) return false
    sessionStorage.setItem('reloaded', String(Date.now()))
  } catch { return false }
  location.reload()
  return true
}
export const late = <T extends ComponentType<any>>(get: () => Promise<T>) => lazy(() => get().then((part) => ({ default: part }), (error) => { if (reloaded()) return new Promise<never>(() => {}); throw error }))

const Say = ({ failed }: { failed?: boolean }) => {
  const { tx } = useLang()
  return failed
    ? <div role="alert" className="grid justify-items-start gap-4 px-4 py-6 md:px-6"><p>{tx('Esta página no llegó. Revisa tu conexión.', 'This page didn’t load. Check your connection.')}</p><Button look="main" onClick={() => location.reload()}>{tx('Intentar otra vez', 'Try again')}</Button></div>
    : <p role="status" className="animate-in fade-in fill-mode-both delay-300 px-4 py-6 text-sm text-soft md:px-6">{tx('Abriendo', 'Opening')}</p>
}
/** Give it a key that changes with the page, so that a page that failed does not hide the next one. */
export class Late extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  render = () => (this.state.failed ? <Say failed /> : <Suspense fallback={<Say />}>{this.props.children}</Suspense>)
}
