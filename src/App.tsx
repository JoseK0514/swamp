import { AddressBookIcon, CalendarBlankIcon, CaretUpDownIcon, CheckIcon, CheckSquareIcon, CurrencyDollarIcon, FileIcon, GearSixIcon, KanbanIcon, SignOutIcon, SunHorizonIcon, TranslateIcon, type Icon as Picture } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button as Base } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { runs, type Task } from './domain/types'
import { phaseOf } from './domain/work'
import { Papers } from './customer/Papers'
import { addressOf, useLabels } from './labels'
import { useLang } from './lang'
import { Customers, CustomerSheet } from './screens/Customers'
import { JobPage } from './screens/job/JobPage'
import { Jobs, search } from './screens/Jobs'
import { Money } from './screens/Money'
import { Schedule } from './screens/Schedule'
import { Settings } from './screens/Settings'
import { Today } from './screens/Today'
import { editsTodo, TodoSheet } from './sheets/TodoSheet'
import { SignIn } from './SignIn'
import { DEMO, DemoStore, LiveStore, useStore } from './store'
import { Face } from './ui/bits'
import { goTo, OnBack } from './ui/back'
import { Icon } from './ui/Icon'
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
  const { view, become, asCustomer } = useStore()
  const { tx } = useLang()
  // The page goes first. A job opened by one person would count as seen by the next.
  const see = (id: string) => {
    if (/^#?(today)?$/.test(location.hash)) return become!(id)
    addEventListener('hashchange', () => become!(id), { once: true })
    location.hash = 'today'
  }
  return (
    <div className="flex h-9 shrink-0 items-center justify-center gap-x-3 bg-ink px-4 text-xs text-white">
      <span className="truncate max-[19rem]:hidden">{tx('Datos inventados', 'Made-up data')}</span>
      <label className="flex items-center gap-1.5 whitespace-nowrap">{tx('Ver como', 'View as')}
        <select className="h-7 rounded-sm bg-white/15 px-1.5 font-medium *:text-ink focus-visible:outline-white" value={asCustomer ? 'customer' : view.me.id} onChange={(e) => see(e.target.value)}>
          <option value="elena">{tx('Elena, dueña', 'Elena, owner')}</option><option value="dana">{tx('Dana, encargada', 'Dana, manager')}</option><option value="marta">{tx('Marta, equipo', 'Marta, crew')}</option><option value="ivan">{tx('Iván, equipo', 'Iván, crew')}</option><option value="customer">{tx('Cliente', 'Customer')}</option>
        </select>
      </label>
    </div>
  )
}

/** Every word has to be somewhere. A phone is found with or without its dashes. */
const finds = (words: string, texts: string[]) => {
  const all = search(texts.join(' ')), digits = all.replace(/\D/g, '')
  return search(words).split(/\s+/).every((w) => all.includes(w) || (/^[\d().+-]{4,}$/.test(w) && digits.includes(w.replace(/\D/g, ''))))
}
/** Finds a customer, a job, an open to-do or a file from any screen, with ⌘K or Ctrl K. */
function Finder({ open, onClose, onCustomer, onTodo }: { open: boolean; onClose: () => void; onCustomer: (id: string) => void; onTodo: (t: Task) => void }) {
  const { view } = useStore()
  const { tx } = useLang()
  const { words: said } = useLabels()
  const place = (id?: string) => view.places.find((p) => p.id === id)
  const job = (id: string | null) => view.orders.find((o) => o.id === id)
  const go = (id: string) => { onClose(); goTo(`job-${id}`) }
  const row = 'items-start gap-3 py-2.5'
  // The phone goes under the name when both do not fit.
  const words = (big: string, small?: string, phone?: string) => <span className="flex min-w-0 grow flex-wrap justify-between gap-x-3"><span className="min-w-[min(100%,8rem)] flex-1"><span className="block">{big}</span>{small && <span className="block text-xs text-soft">{small}</span>}</span>{phone && <span className="tabular-nums">{phone}</span>}</span>
  return (
    <Dialog open={open} onOpenChange={(on) => { if (!on) onClose() }}>
      {open && <OnBack leave={onClose} />}
      <DialogContent aria-describedby={undefined} showCloseButton={false} className="top-[12%] translate-y-0 overflow-hidden rounded-xl border-transparent p-0 shadow-lift sm:max-w-xl">
        <DialogTitle className="sr-only">{tx('Buscar', 'Search')}</DialogTitle>
        <Command label={tx('Buscar', 'Search')} filter={(_, typed, texts) => (finds(typed.trim(), texts ?? []) ? 1 : 0)}>
          <CommandInput placeholder={tx('Cliente, trabajo, pendiente, teléfono o archivo', 'Customer, job, to-do, phone or file')} className="h-12 text-base md:text-sm" />
          <CommandList label={tx('Resultados', 'Results')} className="max-h-[60dvh]">
            <CommandEmpty>{tx('Nada coincide.', 'Nothing matches.')}</CommandEmpty>
            <CommandGroup heading={tx('Clientes', 'Customers')}>{view.places.map((p) => <CommandItem key={p.id} value={`place ${p.id}`} keywords={[p.name, p.contact, p.phone, addressOf(p)]} onSelect={() => { onClose(); onCustomer(p.id) }} className={row}><AddressBookIcon aria-hidden="true" className="mt-0.5 size-4 text-soft" />{words(p.name, p.contact, p.phone)}</CommandItem>)}</CommandGroup>
            <CommandGroup heading={tx('Trabajos', 'Jobs')}>{view.orders.map((o) => { const p = place(o.place); return <CommandItem key={o.id} value={`job ${o.id}`} keywords={[o.title, o.number, p?.name ?? '', p ? addressOf(p) : '', p?.phone ?? '']} onSelect={() => go(o.id)} className={row}><PhaseMark phase={phaseOf(o)} className="mt-0.5" />{words(o.title, p?.name)}</CommandItem> })}</CommandGroup>
            {/* Only the ones that this person may see are in their copy. Whoever cannot change it finds it on Today. */}
            <CommandGroup heading={tx('Pendientes', 'To-dos')}>{view.tasks.filter((t) => !t.job && !t.done).map((t) => <CommandItem key={t.id} value={`todo ${t.id}`} keywords={[t.what, said.name(t.who)]} onSelect={() => { onClose(); if (editsTodo(view.me, t)) onTodo(t); else goTo('today') }} className={row}><CheckSquareIcon aria-hidden="true" className="mt-0.5 size-4 text-soft" />{words(t.what, [said.name(t.who), said.dayOf(t)?.text].filter(Boolean).join('. '))}</CommandItem>)}</CommandGroup>
            <CommandGroup heading={tx('Archivos', 'Files')}>{view.files.flatMap((f) => { const o = job(f.job); return o ? [<CommandItem key={f.id} value={`file ${f.id}`} keywords={[f.name]} onSelect={() => go(o.id)} className={row}><FileIcon aria-hidden="true" className="mt-0.5 size-4 text-soft" />{words(f.name, o.title)}</CommandItem>] : [] })}</CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  )
}

function Account({ small }: { small?: boolean }) {
  const { view, signOut } = useStore()
  const { lang, setLang, tx } = useLang()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{small ? <Base variant="ghost" size="icon" aria-label={tx('Tu cuenta', 'Your account')}><Face id={view.me.id} className="size-7" /></Base>
        : <button type="button" className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm hover:bg-ink/5"><Face id={view.me.id} className="size-7" /><span className="min-w-0 grow truncate font-medium">{view.me.name}</span><CaretUpDownIcon aria-hidden="true" className="size-4 text-soft" /></button>}</DropdownMenuTrigger>
      <DropdownMenuContent align={small ? 'end' : 'start'} side={small ? 'bottom' : 'top'} className="min-w-56">
        <DropdownMenuItem lang={lang === 'es' ? 'en' : 'es'} onSelect={() => setLang(lang === 'es' ? 'en' : 'es')}><TranslateIcon />{lang === 'es' ? 'English' : 'Español'}</DropdownMenuItem>
        {small && view.owner && <DropdownMenuItem onSelect={() => { location.hash = 'settings' }}><Icon name="settings" />{tx('Ajustes', 'Settings')}</DropdownMenuItem>}
        {signOut && <DropdownMenuItem onSelect={() => void signOut()}><SignOutIcon />{tx('Cerrar sesión', 'Sign out')}</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The name of the business. It opens the other ones, and on a phone the settings too. */
function Company({ small }: { small?: boolean }) {
  const { view, switchCompany } = useStore()
  const { tx } = useLang()
  const many = view.companies.length > 1, settings = small && !!view.owner
  const name = <><Logo className={small ? 'size-6' : undefined} /><span className="min-w-0 truncate text-sm font-semibold">{view.company || 'NEVORA Field'}</span></>
  if (!many && !settings) return <p className="flex min-h-11 min-w-0 items-center gap-2.5 px-2">{name}</p>
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-md px-2 text-left hover:bg-ink/5 md:w-full">{name}<span className="sr-only">. {settings ? tx('Negocio y ajustes', 'Business and settings') : tx('Cambiar de negocio', 'Switch business')}</span><CaretUpDownIcon aria-hidden="true" className="size-4 shrink-0 text-soft md:ml-auto" /></button></DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-56">
        {many && view.companies.map((c) => <DropdownMenuItem key={c.id} onSelect={() => c.id !== view.companyId && switchCompany(c.id)}><span className="grow">{c.name}</span>{c.id === view.companyId && <CheckIcon weight="bold" className="text-brand" />}</DropdownMenuItem>)}
        {many && settings && <DropdownMenuSeparator />}
        {settings && <DropdownMenuItem onSelect={() => { location.hash = 'settings' }}><Icon name="settings" />{tx('Ajustes', 'Settings')}</DropdownMenuItem>}
      </DropdownMenuContent>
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
  const [customer, setCustomer] = useState<string | null>(null)
  const [todo, setTodo] = useState<Task | null>(null)
  // The keyboard and the screen reader go with the page.
  useEffect(() => {
    if (first.current) { first.current = false; return }
    // What it says was about the page before.
    toast.dismiss()
    const title = main.current?.querySelector('h1')
    title?.setAttribute('tabindex', '-1')
    title?.focus({ preventScroll: true })
  }, [screen])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); /* A key held down repeats itself. Over an open sheet it would leave the page and what is written there. */ if (!e.repeat) setFinding((on) => !on && !document.querySelector('[role=dialog][data-state=open]')) } }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  const owner = !!view.owner
  // #job-ID, or #job-ID-paper-ID with one of its papers open.
  const [, job, paper] = screen.match(/^job-([\w-]+?)(?:-paper-([\w-]+))?$/) ?? []
  const places: [string, string, Picture][] = [
    ['today', tx('Hoy', 'Today'), SunHorizonIcon], ['jobs', tx('Trabajos', 'Jobs'), KanbanIcon], ['schedule', tx('Agenda', 'Schedule'), CalendarBlankIcon],
    ...(runs(view.me) ? [['customers', tx('Clientes', 'Customers'), AddressBookIcon]] as [string, string, Picture][] : []),
    ...(owner ? [['money', tx('Dinero', 'Money'), CurrencyDollarIcon], ['settings', tx('Ajustes', 'Settings'), GearSixIcon]] as [string, string, Picture][] : []),
  ]
  // jobs-review and the like are the jobs behind one line of Today.
  const only = screen.match(/^jobs-(\w+)$/)?.[1]
  const here = job || only ? 'jobs' : places.some(([p]) => p === screen) ? screen : 'today'
  // Two jobs in two tabs have two names, and so do the pages in the history.
  const title = [job ? view.orders.find((o) => o.id === job)?.title : places.find(([p]) => p === here)![1], view.company].filter(Boolean).join(', ')
  useEffect(() => { document.title = title; return () => { document.title = 'NEVORA Field' } }, [title])
  const who = `${view.companyId} ${view.me.id}`
  return (
    <div className="flex min-h-dvh flex-col md:h-dvh md:overflow-hidden">
      {DEMO && <DemoBar />}
      <div className="flex min-h-0 grow flex-col md:grid md:grid-cols-[14.5rem_minmax(0,1fr)]">
        <div className="flex h-13 shrink-0 items-center justify-between gap-2 bg-white px-2 md:hidden"><Company small /><span className="flex shrink-0"><Button look="quiet" icon="search" aria-label={tx('Buscar', 'Search')} onClick={() => setFinding(true)} /><Account small /></span></div>
        <div className="hidden min-h-0 flex-col gap-1 overflow-y-auto p-3 md:flex">
          <Company />
          <button type="button" onClick={() => setFinding(true)} className="mt-2 mb-3 flex h-9 items-center gap-2 rounded-md border border-transparent bg-white px-2.5 text-sm text-soft shadow-card hover:text-ink"><Icon name="search" />{tx('Buscar', 'Search')}<kbd className="ml-auto font-sans text-xs">{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl '}K</kbd></button>
          <nav aria-label={tx('Secciones', 'Sections')} className="flex flex-col gap-0.5">
            {places.map(([to, name, Shape]) => <a key={to} href={`#${to}`} aria-current={here === to ? 'page' : undefined} className="flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium text-ink/75 hover:bg-ink/5 aria-[current]:bg-ink/7 aria-[current]:text-ink"><Shape aria-hidden="true" weight={here === to ? 'fill' : 'regular'} className={`shrink-0 size-[1.125rem] ${here === to ? 'text-brand' : ''}`} />{name}</a>)}
          </nav>
          <div className="mt-auto"><Account /></div>
        </div>
        <main id="main" ref={main} className="relative min-w-0 grow bg-white pb-20 md:my-2 md:mr-2 md:overflow-y-auto md:rounded-xl md:border md:border-transparent md:pb-0 md:shadow-card">
          {job ? <JobPage key={`${job} ${view.me.role}`} id={job} paper={paper} /> : here === 'jobs' ? <Jobs only={only} /> : here === 'schedule' ? <Schedule /> : here === 'money' ? <Money /> : here === 'customers' ? <Customers /> : here === 'settings' ? <Settings key={view.companyId} /> : <Today key={who} />}
        </main>
      </div>
      {/* Each place is as wide as its word. The words grow with the person's text size until the bar is full. */}
      <nav aria-label={tx('Secciones', 'Sections')} className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {places.filter(([to]) => to !== 'settings').map(([to, name, Shape]) => <a key={to} href={`#${to}`} aria-current={here === to ? 'page' : undefined} className="grid min-h-15 flex-1 place-content-center justify-items-center gap-0.5 text-[min(0.75rem,5vw)] font-medium text-soft -outline-offset-2 aria-[current]:text-brand"><Shape aria-hidden="true" weight={here === to ? 'fill' : 'regular'} className="size-6" /><span className="whitespace-nowrap px-0.5">{name}</span></a>)}
      </nav>
      <Finder open={finding} onClose={() => setFinding(false)} onCustomer={setCustomer} onTodo={setTodo} />
      {todo && <TodoSheet key={todo.id} todo={todo} onClose={() => setTodo(null)} />}
      {customer && <CustomerSheet key={customer} id={customer} onClose={() => setCustomer(null)} />}
      <Toaster label={tx('Avisos', 'Notifications')} />
    </div>
  )
}

function Waiting({ failed, retry }: { failed: boolean; retry: () => void }) {
  const { tx } = useLang()
  return <main className="grid min-h-dvh place-content-center justify-items-center gap-4 p-4"><Logo className="size-10" /><p role="status" className="text-soft">{failed ? tx('Sin conexión.', 'No connection.') : tx('Abriendo tus trabajos', 'Opening your jobs')}</p>{failed && <Button look="main" onClick={retry}>{tx('Intentar otra vez', 'Try again')}</Button>}</main>
}

/** The example also shows what a customer sees, in place of the app. */
function Example() {
  const { asCustomer } = useStore()
  return asCustomer ? <div className="flex min-h-dvh flex-col"><DemoBar /><Papers /></div> : <Frame />
}

export const App = () => (
  <TooltipProvider delayDuration={300}>{DEMO ? <DemoStore><Example /></DemoStore> : (
    <LiveStore door={(enter) => <SignIn onDone={enter} />} waiting={(failed, retry) => <Waiting failed={failed} retry={retry} />}><Frame /></LiveStore>
  )}</TooltipProvider>
)
