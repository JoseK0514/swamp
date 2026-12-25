import { Component, lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { useLang } from '../lang'
import { Button } from './form'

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

const Failed = () => {
  const { tx } = useLang()
  return <div role="alert" className="grid justify-items-start gap-4 px-4 py-6 md:px-6"><p>{tx('Esta página no llegó. Revisa tu conexión.', 'This page didn’t load. Check your connection.')}</p><Button look="main" onClick={() => location.reload()}>{tx('Intentar otra vez', 'Try again')}</Button></div>
}
const Outline = ({ of: Shape }: { of: ComponentType<{ says?: string }> }) => <Shape says={useLang().tx('Abriendo', 'Opening')} />
/** `wait` is the outline of what comes, from ui/Waiting.tsx. Give it a key that changes with the page, so that a page that failed does not hide the next one. */
export class Late extends Component<{ wait: ComponentType<{ says?: string }>; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  render = () => (this.state.failed ? <Failed /> : <Suspense fallback={<Outline of={this.props.wait} />}>{this.props.children}</Suspense>)
}
