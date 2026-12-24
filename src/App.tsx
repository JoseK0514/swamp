import { CaretUpDownIcon, CheckIcon, SignOutIcon, TranslateIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { Button as Base } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { phaseOf } from './domain/work'
import { useLang } from './lang'
import { JobPage } from './screens/job/JobPage'
import { Jobs, search } from './screens/Jobs'
import { Money } from './screens/Money'
import { Schedule } from './screens/Schedule'
import { Settings } from './screens/Settings'
import { Today } from './screens/Today'
import { SignIn } from './SignIn'
import { DEMO, DemoStore, LiveStore, useStore } from './store'
import { Face } from './ui/bits'
import { Icon, type IconName } from './ui/Icon'
import { Button } from './ui/kit'
import { Logo, PhaseMark } from './ui/Mark'

// The frame follows Dashboard Shell, 21st.dev/@isaiahbjork/components/app-dashboard-shell: a side bar on a wide screen, a bar near the thumb on a phone.

function useScreen() {
  const read = () => location.hash.slice(1) || 'today'
  const [screen, setScreen] = useState(read)
  useEffect(() => {
    const go = () => { setScreen(read()); document.getElementById('main')?.scrollTo(0, 0); scrollTo(0, 0) }
    addEventListener('hashchange', go)
    return () => removeEventListener('hashchange', go)
  }, [])
  return screen
}

/** The example says what it is, and lets anyone look at it as another person. */
function DemoBar() {
  const { view, become } = useStore()
  const { tx } = useLang()
  return (
    <div className="flex h-9 shrink-0 items-center justify-center gap-x-3 bg-ink px-4 text-xs text-white">
      <span className="truncate">{tx('Datos inventados', 'Made-up data')}</span>
      <label className="flex items-center gap-1.5 whitespace-nowrap">{tx('Ver como', 'View as')}
        <select className="h-7 rounded-sm bg-white/15 px-1.5 font-medium *:text-ink focus-visible:outline-white" value={view.me.id} onChange={(e) => { become!(e.target.value); location.hash = 'today' }}>
          <option value="elena">{tx('Elena, dueña', 'Elena, owner')}</option><option value="marta">{tx('Marta, empleada', 'Marta, crew')}</option><option value="ivan">{tx('Iván, empleado', 'Iván, crew')}</option>
        </select>
      </label>
    </div>
  )
}

/** Goes to any job from any screen, with ⌘K or Ctrl K. */
function Finder({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { view } = useStore()
  const { tx } = useLang()
  const place = (id: string) => view.places.find((p) => p.id === id)
  return (
    <Dialog open={open} onOpenChange={(on) => { if (!on) onClose() }}>
      <DialogContent aria-describedby={undefined} showCloseButton={false} className="top-[12%] translate-y-0 overflow-hidden rounded-xl border-transparent p-0 shadow-lift sm:max-w-xl">
        <DialogTitle className="sr-only">{tx('Buscar', 'Search')}</DialogTitle>
        <Command filter={(value, words) => (search(value).includes(search(words)) ? 1 : 0)}>
          <CommandInput placeholder={tx('Trabajo, cliente, dirección o teléfono', 'Job, customer, address or phone')} className="h-12 text-base md:text-sm" />
          <CommandList className="max-h-[60dvh]">
            <CommandEmpty>{tx('Ningún trabajo coincide.', 'No job matches.')}</CommandEmpty>
            <CommandGroup heading={tx('Trabajos', 'Jobs')}>{view.orders.map((o) => { const p = place(o.place); return <CommandItem key={o.id} value={[o.title, o.number, p?.name, p?.address, p?.town, p?.phone, o.id].join(' ')} onSelect={() => { location.hash = `job-${o.id}`; onClose() }} className="py-2.5"><PhaseMark phase={phaseOf(o)} /><span className="min-w-0 grow truncate">{o.title}</span><span className="shrink-0 text-xs text-soft">{p?.name}</span></CommandItem> })}</CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  )
}

function Account({ small }: { small?: boolean }) {
  const { view, signOut, switchCompany } = useStore()
  const { lang, setLang, tx } = useLang()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{small ? <Base variant="ghost" size="icon" aria-label={tx('Tu cuenta', 'Your account')}><Face id={view.me.id} className="size-7" /></Base>
        : <button type="button" className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm hover:bg-ink/5"><Face id={view.me.id} className="size-7" /><span className="min-w-0 grow truncate font-medium">{view.me.name}</span><CaretUpDownIcon aria-hidden="true" className="size-4 text-soft" /></button>}</DropdownMenuTrigger>
      <DropdownMenuContent align={small ? 'end' : 'start'} side={small ? 'bottom' : 'top'} className="min-w-56">
        {small && view.companies.length > 1 && <><DropdownMenuLabel className="text-xs font-normal text-soft">{tx('Negocio', 'Business')}</DropdownMenuLabel>{view.companies.map((c) => <DropdownMenuItem key={c.id} onSelect={() => c.id !== view.companyId && switchCompany(c.id)}><span className="grow">{c.name}</span>{c.id === view.companyId && <CheckIcon weight="bold" className="text-brand" />}</DropdownMenuItem>)}<DropdownMenuSeparator /></>}
        <DropdownMenuItem lang={lang === 'es' ? 'en' : 'es'} onSelect={() => setLang(lang === 'es' ? 'en' : 'es')}><TranslateIcon />{lang === 'es' ? 'English' : 'Español'}</DropdownMenuItem>
        {signOut && <DropdownMenuItem onSelect={() => void signOut()}><SignOutIcon />{tx('Cerrar sesión', 'Sign out')}</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Company() {
  const { view, switchCompany } = useStore()
  const { tx } = useLang()
  const name = <><Logo /><span className="min-w-0 grow truncate text-sm font-semibold">{view.company || 'Swamp'}</span></>
  if (view.companies.length < 2) return <p className="flex min-h-11 items-center gap-2.5 px-2">{name}</p>
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" aria-label={tx(`${view.company}. Cambiar de negocio`, `${view.company}. Switch business`)} className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 text-left hover:bg-ink/5">{name}<CaretUpDownIcon aria-hidden="true" className="size-4 shrink-0 text-soft" /></button></DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-56">{view.companies.map((c) => <DropdownMenuItem key={c.id} onSelect={() => c.id !== view.companyId && switchCompany(c.id)}><span className="grow">{c.name}</span>{c.id === view.companyId && <CheckIcon weight="bold" className="text-brand" />}</DropdownMenuItem>)}</DropdownMenuContent>
    </DropdownMenu>
  )
}

function Frame() {
  const { view } = useStore()
  const { tx } = useLang()
  const screen = useScreen()
  const main = useRef<HTMLElement>(null)
  const first = useRef(true)
  const [finding, setFinding] = useState(false)
  // The keyboard and the screen reader go with the page.
  useEffect(() => {
    if (first.current) { first.current = false; return }
    const title = main.current?.querySelector('h1')
    title?.setAttribute('tabindex', '-1')
    title?.focus({ preventScroll: true })
  }, [screen])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); setFinding((on) => !on) } }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  const owner = !!view.owner
  const job = screen.match(/^job-([\w-]+)$/)?.[1]
  const places: [string, string, IconName][] = [
    ['today', tx('Hoy', 'Today'), 'today'], ['jobs', tx('Trabajos', 'Jobs'), 'jobs'], ['schedule', tx('Agenda', 'Schedule'), 'schedule'],
    ...(owner ? [['money', tx('Dinero', 'Money'), 'money'], ['settings', tx('Ajustes', 'Settings'), 'settings']] as [string, string, IconName][] : []),
  ]
  const here = job ? 'jobs' : places.some(([p]) => p === screen) ? screen : 'today'
  return (
    <div className="flex min-h-dvh flex-col md:h-dvh">
      {DEMO && <DemoBar />}
      <div className="flex min-h-0 grow flex-col md:grid md:grid-cols-[14.5rem_minmax(0,1fr)]">
        <div className="flex h-13 shrink-0 items-center justify-between gap-2 bg-white px-4 md:hidden"><span className="flex min-w-0 items-center gap-2.5"><Logo className="size-6" /><span className="truncate text-sm font-semibold">{view.company}</span></span><span className="flex shrink-0"><Button look="quiet" icon="search" aria-label={tx('Buscar', 'Search')} onClick={() => setFinding(true)} /><Account small /></span></div>
        <div className="hidden min-h-0 flex-col gap-1 p-3 md:flex">
          <Company />
          <button type="button" onClick={() => setFinding(true)} className="mt-2 mb-3 flex h-9 items-center gap-2 rounded-md border border-transparent bg-white px-2.5 text-sm text-soft shadow-card hover:text-ink"><Icon name="search" />{tx('Buscar', 'Search')}<kbd className="ml-auto font-sans text-xs">{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl '}K</kbd></button>
          <nav aria-label={tx('Secciones', 'Sections')} className="flex flex-col gap-0.5">
            {places.map(([to, name, icon]) => <a key={to} href={`#${to}`} aria-current={here === to ? 'page' : undefined} className="flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium text-ink/75 hover:bg-ink/5 aria-[current]:bg-ink/7 aria-[current]:text-ink"><Icon name={icon} full={here === to} className={`size-[1.125rem] ${here === to ? 'text-brand' : ''}`} />{name}</a>)}
          </nav>
          <div className="mt-auto"><Account /></div>
        </div>
        <main id="main" ref={main} className="min-w-0 grow bg-white pb-20 md:my-2 md:mr-2 md:overflow-y-auto md:rounded-xl md:border md:border-transparent md:pb-0 md:shadow-card">
          {job ? <JobPage key={job} id={job} /> : here === 'jobs' ? <Jobs /> : here === 'schedule' ? <Schedule /> : here === 'money' ? <Money /> : here === 'settings' ? <Settings /> : <Today />}
        </main>
      </div>
      <nav aria-label={tx('Secciones', 'Sections')} className="fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {places.map(([to, name, icon]) => <a key={to} href={`#${to}`} aria-current={here === to ? 'page' : undefined} className="grid min-h-15 min-w-0 place-content-center justify-items-center gap-0.5 text-xs font-medium text-soft -outline-offset-2 aria-[current]:text-brand"><Icon name={icon} full={here === to} className="size-6" />{name}</a>)}
      </nav>
      <Finder open={finding} onClose={() => setFinding(false)} />
      <Toaster />
    </div>
  )
}

function Waiting({ failed, retry }: { failed: boolean; retry: () => void }) {
  const { tx } = useLang()
  return <main className="grid min-h-dvh place-content-center justify-items-center gap-4 p-4"><Logo className="size-10" /><p role="status" className="text-soft">{failed ? tx('Sin conexión.', 'No connection.') : tx('Abriendo tus trabajos', 'Opening your jobs')}</p>{failed && <Button look="main" onClick={retry}>{tx('Intentar otra vez', 'Try again')}</Button>}</main>
}

export const App = () => (
  <TooltipProvider delayDuration={300}>{DEMO ? <DemoStore><Frame /></DemoStore> : (
    <LiveStore door={(enter) => <SignIn onDone={enter} />} waiting={(failed, retry) => <Waiting failed={failed} retry={retry} />}><Frame /></LiveStore>
  )}</TooltipProvider>
)
