import { useEffect, useRef, useState } from 'react'
import { useLang } from './lang'
import { Invoices } from './screens/Invoices'
import { OrderPage } from './screens/OrderPage'
import { Orders } from './screens/Orders'
import { Settings } from './screens/Settings'
import { Today } from './screens/Today'
import { Visits } from './screens/Visits'
import { SignIn } from './SignIn'
import { DEMO, DemoStore, LiveStore, useStore } from './store'
import { Icon, type IconName } from './ui/Icon'
import { Button } from './ui/kit'
import { Mark, Swamp } from './ui/Mark'

function useScreen() {
  const read = () => location.hash.slice(1) || 'hoy'
  const [screen, setScreen] = useState(read)
  useEffect(() => {
    const go = () => { setScreen(read()); scrollTo(0, 0) }
    addEventListener('hashchange', go)
    return () => removeEventListener('hashchange', go)
  }, [])
  return screen
}

/** The example preview says what it is and lets anyone look at it as another person. */
function DemoBar() {
  const { view, become } = useStore()
  const { tx } = useLang()
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-ink px-4 py-1.5 text-small text-white">
      <span>{tx('Datos inventados. Lo que cambies se borra al cerrar.', 'Made-up data. Your changes clear when you close.')}</span>
      <label className="flex items-center gap-2">{tx('Ver como', 'View as')}
        <select className="min-h-9 border border-white bg-ink px-2 font-semibold" value={view.me.id} onChange={(e) => { become!(e.target.value); location.hash = 'hoy' }}>
          <option value="elena">{tx('Elena, dueña', 'Elena, owner')}</option><option value="marta">{tx('Marta, empleada', 'Marta, employee')}</option><option value="ivan">{tx('Iván, empleado', 'Iván, employee')}</option>
        </select>
      </label>
    </div>
  )
}

function Frame() {
  const { view, signOut } = useStore()
  const { lang, setLang, tx } = useLang()
  const screen = useScreen()
  const main = useRef<HTMLElement>(null)
  const first = useRef(true)
  // The keyboard and the screen reader go with the page.
  useEffect(() => {
    if (first.current) { first.current = false; return }
    const title = main.current?.querySelector('h1')
    title?.setAttribute('tabindex', '-1')
    title?.focus({ preventScroll: true })
  }, [screen])
  const owner = !!view.owner
  const order = screen.match(/^orden-([\w-]+)$/)?.[1]
  const places: [string, string, IconName][] = [
    ['hoy', tx('Hoy', 'Today'), 'today'],
    ['ordenes', owner ? tx('Órdenes', 'Orders') : tx('Trabajos', 'Jobs'), 'orders'],
    ['visitas', tx('Visitas', 'Visits'), 'visits'],
    ...(owner ? [['facturas', tx('Facturas', 'Invoices'), 'money'], ['ajustes', tx('Ajustes', 'Settings'), 'settings']] as [string, string, IconName][] : []),
  ]
  const here = order ? 'ordenes' : places.some(([p]) => p === screen) ? screen : 'hoy'
  const language = <button type="button" lang={lang === 'es' ? 'en' : 'es'} className="min-h-11 px-3 text-left font-semibold hover:underline" onClick={() => setLang(lang === 'es' ? 'en' : 'es')}>{lang === 'es' ? 'English' : 'Español'}</button>
  const out = signOut && !owner && <button type="button" className="min-h-11 px-3 text-left font-semibold hover:underline" onClick={() => void signOut()}>{tx('Salir', 'Sign out')}</button>
  return (
    <>
      {DEMO && <DemoBar />}
      <div className="md:grid md:grid-cols-[13.5rem_minmax(0,1fr)]">
        <header className="rail flex items-center justify-between gap-3 bg-teal py-1 pr-1 pl-4 text-white md:sticky md:top-0 md:h-dvh md:flex-col md:items-stretch md:justify-start md:p-4">
          {view.company ? (
            <div className="min-w-0 md:px-3 md:py-3">
              <p className="truncate text-h2 font-bold md:whitespace-normal">{view.company}</p>
              <p className="flex items-center gap-2 text-small md:mt-1.5"><Mark className="hidden size-5 md:block" />Swamp</p>
            </div>
          ) : <Swamp className="min-h-11 md:px-3" />}
          <nav aria-label={tx('Secciones', 'Sections')} className="hidden flex-col md:flex">
            {places.map(([to, name, icon]) => <a key={to} href={`#${to}`} aria-current={here === to ? 'page' : undefined} className="flex min-h-12 items-center gap-3 px-3 font-semibold hover:bg-teal-deep aria-[current]:bg-white aria-[current]:text-teal-deep"><Icon name={icon} />{name}</a>)}
          </nav>
          <div className="flex shrink-0 items-center md:mt-auto md:flex-col md:items-stretch"><p className="hidden px-3 py-2 text-small md:block">{view.me.name}</p>{language}{out}</div>
        </header>
        <main ref={main} className="mx-auto w-full max-w-[74rem] px-4 pt-6 pb-28 md:px-10 md:pt-9 md:pb-16">
          {order ? <OrderPage key={order} id={order} /> : here === 'ordenes' ? <Orders /> : here === 'visitas' ? <Visits /> : here === 'facturas' ? <Invoices /> : here === 'ajustes' ? <Settings /> : <Today />}
        </main>
      </div>
      <nav aria-label={tx('Secciones', 'Sections')} className="fixed inset-x-0 bottom-0 z-10 grid auto-cols-fr grid-flow-col border-t border-ink bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {places.map(([to, name, icon]) => <a key={to} href={`#${to}`} aria-current={here === to ? 'page' : undefined} className="grid min-h-15 min-w-0 place-content-center justify-items-center gap-0.5 text-small font-medium aria-[current]:bg-teal aria-[current]:text-white"><Icon name={icon} />{name}</a>)}
      </nav>
    </>
  )
}

function Waiting({ failed, retry }: { failed: boolean; retry: () => void }) {
  const { tx } = useLang()
  return <main className="grid min-h-dvh place-content-center justify-items-center gap-4 p-4"><Swamp className="text-teal" /><p role="status">{failed ? tx('Sin conexión.', 'No connection.') : tx('Cargando tus trabajos', 'Loading your jobs')}</p>{failed && <Button onClick={retry}>{tx('Intentar otra vez', 'Try again')}</Button>}</main>
}

export const App = () => (DEMO ? <DemoStore><Frame /></DemoStore> : (
  <LiveStore door={(enter) => <SignIn onDone={enter} />} waiting={(failed, retry) => <Waiting failed={failed} retry={retry} />}><Frame /></LiveStore>
))
