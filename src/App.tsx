import { AddressBookIcon, ArrowClockwiseIcon, CalendarBlankIcon, CaretDownIcon, CaretUpDownIcon, CheckIcon, CheckSquareIcon, CircleNotchIcon, CurrencyDollarIcon, DevicesIcon, FileIcon, GearSixIcon, KanbanIcon, SignOutIcon, SunHorizonIcon, TranslateIcon, type Icon as Picture } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { toast } from 'sonner'
import signature from './assets/nevora-field.svg'
import { Button as Base } from '@/components/ui/button'
import { useCommandState } from 'cmdk'
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Toaster, useFloor } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { runs, type Task } from './domain/types'
import { phaseOf } from './domain/work'
import { Papers } from './customer/Papers'
import { addressOf, useLabels } from './labels'
import { useLang } from './lang'
import { Customers, CustomerSheet } from './screens/Customers'
import { JobPage } from './screens/job/JobPage'
import { Jobs, remembered, search } from './screens/Jobs'
import { Money } from './screens/Money'
import { Schedule } from './screens/Schedule'
import { Settings } from './screens/Settings'
import { Today } from './screens/Today'
import { editsTodo, TodoSheet } from './sheets/TodoSheet'
import { SignIn, SignInOver } from './SignIn'
import { current, leftOf, wordsOf } from './older'
import { foundLine } from './words'
import { DEMO, DemoStore, jobIn, LiveStore, useStore } from './store'
import { Face, useSay } from './ui/bits'
import { goTo, OnBack } from './ui/back'
import { Icon } from './ui/Icon'
import { asksToFind, MAC } from './ui/keys'
import { Ask, Button, Sheet } from './ui/kit'
import { Logo, PhaseMark } from './ui/Mark'
import { useOlder, useTyped } from './ui/Older'
import { leftBy, useScreen } from './ui/place'
import { dropKept, goOn, type Word } from './ui/typed'
import { FRAME, inside, since, WaitDoor, WaitFrame, WaitJob, WaitPage } from './ui/Waiting'

// The frame follows Dashboard Shell, 21st.dev/@isaiahbjork/components/app-dashboard-shell: a side bar on a wide screen, a bar near the thumb on a phone.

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
      <span className="min-w-0 leading-tight max-[19rem]:hidden">{tx('Datos inventados', 'Made-up data')}</span>
      <label className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">{tx('Ver como', 'View as')}
        <select className="h-7 min-w-0 rounded-sm bg-white/15 px-1.5 font-medium *:text-ink focus-visible:outline-white" value={asCustomer ? 'customer' : view.me.id} onChange={(e) => see(e.target.value)}>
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
/** The row that brings the next older jobs, or asks for them again. It is not one of the results: with `forceMount` the list does not count it. */
const MORE = 'more older'
/** Says how many there are to whoever cannot see the list. `rows` are the ones that it counts and are not results. */
function Found({ says, rows, ...rest }: { says: string | null; rows: number; left: number; more: string }) {
  const { tx } = useLang()
  const typed = useCommandState((s) => s.search.trim()), count = useCommandState((s) => s.filtered.count) - rows
  return <p role="status" className="sr-only">{!typed ? '' : says ?? foundLine(tx, { count, ...rest })}</p>
}
/** Nothing is in the list. */
function None({ rows, children }: { rows: number; children: string }) {
  return useCommandState((s) => s.filtered.count) > rows ? null : <p aria-hidden="true" className="py-6 text-center text-sm">{children}</p>
}
/** Older jobs that somebody asked for. `had` are the ones that were there, and `on` says if the arrows were still on that row when the answer came. */
interface Asked { had: string[]; on: boolean }
/** The first one that comes takes the place of the row that asked, also for the arrows, so they go on from there and not from the top. */
function Arrived({ asked, jobs }: { asked: RefObject<Asked | null>; jobs: string[] }) {
  // It looks again each time that the list counts, because a row is there only after that.
  useCommandState((s) => s.filtered.count)
  useEffect(() => {
    const first = asked.current?.on && jobs.find((id) => !asked.current!.had.includes(id)), row = first && document.querySelector(`[cmdk-item][data-value="older ${first}"]`)
    if (!row) return
    asked.current = null
    // As a mouse does it. The list has no other way that also tells a screen reader.
    row.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }))
    row.scrollIntoView({ block: 'nearest' })
  })
  return null
}
interface Finds { onClose: () => void; onCustomer: (id: string) => void; onTodo: (t: Task) => void }
function Find({ onClose, onCustomer, onTodo }: Finds) {
  const { view } = useStore()
  const { tx } = useLang()
  const { words: said, problem } = useLabels()
  const place = (id?: string) => view.places.find((p) => p.id === id)
  const job = (id: string | null) => view.orders.find((o) => o.id === id)
  const go = (id: string) => { onClose(); goTo(`job-${id}`) }
  const row = 'items-start gap-3 py-2.5'
  // The older jobs come a moment later, after everything else, so nothing that is already there moves.
  const [typed, setTyped] = useState(''), still = useTyped(typed), asked = still.trim().length > 1 ? wordsOf(still) : []
  const older = useOlder(asked.length ? { words: asked } : null), was = older.list?.view, looking = !!view.older?.jobs && typed.trim().length > 1 && (typed !== still || older.waits)
  // While somebody types, what is there is about the words from before. So it offers no more of them.
  const left = looking ? 0 : leftOf(older.list), why = looking || !older.failure ? '' : older.failure === 'offline' ? tx('Sin conexión para buscar en los trabajos anteriores.', 'No connection to look in older jobs.') : problem[older.failure]
  const query = asked.join(' '), [asking, setAsking] = useState<string | null>(null), busy = asking === query, list = useRef<HTMLDivElement>(null), wait = useRef<Asked | null>(null), last = useRef(query)
  last.current = query
  const next = async () => {
    if (busy) return
    setAsking(query)
    const mine: Asked = { had: older.jobs.map((o) => o.id), on: false }, failed = await older.more()
    mine.on = !failed && last.current === query && list.current?.querySelector('[aria-selected=true]')?.getAttribute('data-value') === MORE
    if (mine.on) wait.current = mine
    setAsking((now) => (now === query ? null : now))
  }
  // Its reason takes one more line than the button.
  useEffect(() => { if (why && !busy) list.current?.querySelector(`[data-value="${MORE}"][aria-selected=true]`)?.scrollIntoView({ block: 'nearest' }) }, [why, busy])
  // The phone goes under the name when both do not fit.
  const words = (big: string, small?: string, phone?: string) => <span className="flex min-w-0 grow flex-wrap justify-between gap-x-3"><span className="min-w-[min(100%,8rem)] flex-1 wrap-anywhere"><span className="block">{big}</span>{small && <span className="block text-xs text-soft">{small}</span>}</span>{phone && <span className="tabular-nums">{phone}</span>}</span>
  const rows = was ? older.jobs.map((o) => { const p = was.places.find((x) => x.id === o.place), texts = [o.title, o.number, p?.name ?? '', p ? addressOf(p) : '', p?.phone ?? ''], files = was.files.filter((f) => f.job === o.id).map((f) => f.name); return <CommandItem key={o.id} value={`older ${o.id}`} keywords={[...texts, ...files]} onSelect={() => go(o.id)} className={row}><PhaseMark phase={phaseOf(o)} className="mt-0.5" />{words(o.title, [p?.name, !finds(still.trim(), texts) && files.find((f) => finds(still.trim(), [...texts, f]))].filter(Boolean).join('. '))}</CommandItem> }) : []
  const goes = !looking && (busy || left > 0 || !!why), alone = goes && !rows.length, few = Math.min(left, 50)
  return (
    <Command label={tx('Buscar', 'Search')} filter={(_, typed, texts) => (finds(typed.trim(), texts ?? []) ? 1 : 0)} onKeyDown={(e) => { if (e.key === 'Enter' && e.repeat) e.preventDefault() }}>
      {/* With large text the field is too short for these words, so they are over it. */}
      <p aria-hidden="true" className="px-3 pt-3 text-sm text-soft min-[26rem]:hidden">{tx('Cliente, trabajo, pendiente, teléfono o archivo', 'Customer, job, to-do, phone or file')}</p>
      {/* The list takes Ctrl K as one row up. In a field of a Mac it deletes until the end of the line. */}
      <CommandInput value={typed} onValueChange={setTyped} onKeyDown={(e) => { if (e.ctrlKey && e.key.toLowerCase() === 'k' && !asksToFind(e.nativeEvent)) e.stopPropagation() }} placeholder={tx('Cliente, trabajo, pendiente, teléfono o archivo', 'Customer, job, to-do, phone or file')} className="h-12 text-base max-[26rem]:placeholder:text-transparent md:text-sm" />
      <Found rows={Number(alone)} left={left} more={why || (view.older?.jobs && typed.trim().length === 1 ? tx('Escribe más para buscar en los trabajos anteriores.', 'Type more to look in older jobs.') : '')} says={looking ? '' : busy ? tx('Buscando más trabajos anteriores.', 'Looking for more older jobs.') : null} />
      <Arrived asked={wait} jobs={older.jobs.map((o) => o.id)} />
      {/* The next jobs come under the finger or the key that asked for them. A second tap, or Enter held down, must not open one. */}
      <CommandList ref={list} onClickCapture={(e) => { if (e.detail > 1) e.stopPropagation() }} label={tx('Resultados', 'Results')} className="h-[60dvh] max-h-none sm:max-h-112">
        <None rows={Number(alone)}>{looking || busy ? tx('Buscando en los trabajos anteriores', 'Looking in older jobs') : tx('Nada coincide.', 'Nothing matches.')}</None>
        <CommandGroup heading={tx('Clientes', 'Customers')}>{view.places.map((p) => <CommandItem key={p.id} value={`place ${p.id}`} keywords={[p.name, p.contact, p.phone, addressOf(p)]} onSelect={() => { onClose(); onCustomer(p.id) }} className={row}><AddressBookIcon aria-hidden="true" className="mt-0.5 size-4 text-soft" />{words(p.name, p.contact, p.phone)}</CommandItem>)}</CommandGroup>
        <CommandGroup heading={tx('Trabajos', 'Jobs')}>{current(view, view.orders).map((o) => { const p = place(o.place); return <CommandItem key={o.id} value={`job ${o.id}`} keywords={[o.title, o.number, p?.name ?? '', p ? addressOf(p) : '', p?.phone ?? '']} onSelect={() => go(o.id)} className={row}><PhaseMark phase={phaseOf(o)} className="mt-0.5" />{words(o.title, p?.name)}</CommandItem> })}</CommandGroup>
        {/* Only the ones that this person may see are in their copy. Whoever cannot change it finds it on Today. */}
        <CommandGroup heading={tx('Pendientes', 'To-dos')}>{view.tasks.filter((t) => !t.job && !t.done).map((t) => <CommandItem key={t.id} value={`todo ${t.id}`} keywords={[t.what, said.name(t.who)]} onSelect={() => { onClose(); if (editsTodo(view.me, t)) onTodo(t); else goTo('today') }} className={row}><CheckSquareIcon aria-hidden="true" className="mt-0.5 size-4 text-soft" />{words(t.what, [said.name(t.who), said.dayOf(t)?.text].filter(Boolean).join('. '))}</CommandItem>)}</CommandGroup>
        <CommandGroup heading={tx('Archivos', 'Files')}>{view.files.flatMap((f) => { const o = job(f.job); return o ? [<CommandItem key={f.id} value={`file ${f.id}`} keywords={[f.name]} onSelect={() => go(o.id)} className={row}><FileIcon aria-hidden="true" className="mt-0.5 size-4 text-soft" />{words(f.name, o.title)}</CommandItem>] : [] })}</CommandGroup>
        {(rows.length > 0 || alone) && <CommandGroup heading={older.total > older.jobs.length ? tx(`Trabajos anteriores, ${older.jobs.length} de ${older.total}`, `Older jobs, ${older.jobs.length} of ${older.total}`) : tx('Trabajos anteriores', 'Older jobs')}>
          {rows}
          {/* It keeps the focus in the field. Alone in its group it counts for the list, or the list would hide it. */}
          {goes && <CommandItem key={alone ? 'alone' : 'next'} value={MORE} forceMount={!alone} keywords={[typed]} aria-busy={busy || undefined} onMouseDown={(e) => e.preventDefault()} onSelect={() => void next()} className={row}>
            {busy ? <CircleNotchIcon aria-hidden="true" className="mt-0.5 size-4 animate-spin text-soft" /> : why ? <ArrowClockwiseIcon aria-hidden="true" className="mt-0.5 size-4 text-soft" /> : <CaretDownIcon aria-hidden="true" className="mt-0.5 size-4 text-soft" />}
            {busy ? words(tx('Buscando más', 'Looking for more')) : why ? words(tx('Intentar otra vez', 'Try again'), why) : words(few === 1 ? tx('Ver 1 trabajo anterior más', 'Show 1 more older job') : tx(`Ver ${few} trabajos anteriores más`, `Show ${few} more older jobs`))}
          </CommandItem>}
        </CommandGroup>}
      </CommandList>
    </Command>
  )
}
/** Finds a customer, a job, an open to-do or a file from any screen, with ⌘K or Ctrl K. */
function Finder({ open, ...rest }: Finds & { open: boolean }) {
  const { tx } = useLang()
  return (
    <Dialog open={open} onOpenChange={(on) => { if (!on) rest.onClose() }}>
      {open && <OnBack leave={rest.onClose} />}
      <DialogContent aria-describedby={undefined} showCloseButton={false} className="top-[12%] translate-y-0 overflow-hidden rounded-xl border-transparent p-0 shadow-lift sm:max-w-xl">
        <DialogTitle className="sr-only">{tx('Buscar', 'Search')}</DialogTitle>
        <Find {...rest} />
      </DialogContent>
    </Dialog>
  )
}

/** With large text the buttons at the top leave their room to the name of the business. */
const LARGE = 'max-[19rem]:pointer-coarse:size-8'

function Account({ small }: { small?: boolean }) {
  const { view, signOut, signOutAll } = useStore()
  const { lang, setLang, tx } = useLang()
  const [open, setOpen] = useState(false), [leaving, setLeaving] = useState(false), [all, setAll] = useState(false)
  // The menu stays with its item at work, because leaving needs an answer. Without one, the person is still inside and the menu closes to say it.
  const leave = async () => {
    if (leaving) return
    setLeaving(true)
    if (await signOut!()) return
    setLeaving(false)
    setOpen(false)
    toast.error(tx('Sin conexión. Inténtalo otra vez.', 'No connection. Try again.'), { duration: 8000 })
  }
  return (<>
    <DropdownMenu open={open} onOpenChange={(on) => { if (!leaving) setOpen(on) }}>
      <DropdownMenuTrigger asChild>{small ? <Base variant="ghost" size="icon" className={LARGE} aria-label={tx('Tu cuenta', 'Your account')}><Face id={view.me.id} className="size-7" /></Base>
        : <button type="button" className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm hover:bg-ink/5"><Face id={view.me.id} className="size-7" /><span className="min-w-0 grow truncate font-medium">{view.me.name}</span><CaretUpDownIcon aria-hidden="true" className="size-4 text-soft" /></button>}</DropdownMenuTrigger>
      <DropdownMenuContent align={small ? 'end' : 'start'} side={small ? 'bottom' : 'top'} className="min-w-[min(14rem,calc(100vw-1rem))]">
        <DropdownMenuItem lang={lang === 'es' ? 'en' : 'es'} onSelect={() => setLang(lang === 'es' ? 'en' : 'es')}><TranslateIcon />{lang === 'es' ? 'English' : 'Español'}</DropdownMenuItem>
        {small && view.owner && <DropdownMenuItem onSelect={() => { location.hash = 'settings' }}><Icon name="settings" />{tx('Ajustes', 'Settings')}</DropdownMenuItem>}
        {signOut && <DropdownMenuItem aria-busy={leaving || undefined} onSelect={(e) => { e.preventDefault(); void leave() }}>{leaving ? <CircleNotchIcon className="animate-spin" /> : <SignOutIcon />}{tx('Cerrar sesión', 'Sign out')}</DropdownMenuItem>}
        {signOutAll && <DropdownMenuItem disabled={leaving} onSelect={() => setAll(true)}><DevicesIcon />{tx('Cerrar sesión en todos los teléfonos', 'Sign out on all phones')}</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
    {all && <Ask title={tx('Cerrar sesión en todos los teléfonos', 'Sign out on all phones')} yes={tx('Cerrar sesión en todos', 'Sign out on all')} action={signOutAll!} onClose={() => setAll(false)}>{tx('Todos los teléfonos y computadoras donde entraste van a necesitar un enlace nuevo, también este.', 'Every phone and computer where you signed in will need a new link, this one too.')}</Ask>}
  </>)
}

/** The name of the business. It opens the other ones, and on a phone the settings too. */
function Company({ small }: { small?: boolean }) {
  const { view, switchCompany, opening } = useStore()
  const { tx } = useLang()
  const many = view.companies.length > 1, settings = small && !!view.owner
  const name = <><Logo className={small ? 'size-6 max-[19rem]:hidden' : undefined} /><span className="min-w-0 py-1 text-sm font-semibold break-words">{opening?.company || view.company || 'NEVORA Field'}</span></>
  if (!many && !settings) return <p className="flex min-h-11 min-w-0 items-center gap-2.5 px-2">{name}</p>
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-md px-2 text-left hover:bg-ink/5 md:w-full">{name}<span className="sr-only">. {settings ? tx('Negocio y ajustes', 'Business and settings') : tx('Cambiar de negocio', 'Switch business')}</span><CaretUpDownIcon aria-hidden="true" className="size-4 shrink-0 text-soft max-[19rem]:hidden md:ml-auto" /></button></DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[min(14rem,calc(100vw-1rem))]">
        {many && view.companies.map((c) => <DropdownMenuItem key={c.id} onSelect={() => c.id !== view.companyId && switchCompany(c.id)}><span className="grow">{c.name}</span>{c.id === view.companyId && <CheckIcon weight="bold" className="text-brand" />}</DropdownMenuItem>)}
        {many && settings && <DropdownMenuSeparator />}
        {settings && <DropdownMenuItem onSelect={() => { location.hash = 'settings' }}><Icon name="settings" />{tx('Ajustes', 'Settings')}</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** There is no connection, in the place of the page that did not come. */
function NoPage({ retry }: { retry: () => Promise<unknown> }) {
  const { tx } = useLang()
  return <div className="arrive grid justify-items-center gap-4 px-4 pt-[24dvh]"><p role="alert" className="text-soft">{tx('Sin conexión.', 'No connection.')}</p><Button look="main" onClick={retry}>{tx('Intentar otra vez', 'Try again')}</Button></div>
}

/** What somebody was writing when the page went away goes back where it was. What no longer has a place is here to copy. */
function Written() {
  const { ended } = useStore()
  const { tx } = useLang()
  const say = useSay()
  const [left, setLeft] = useState<Word[]>([])
  useEffect(() => {
    void goOn(location.hash.slice(1) || 'today').then(({ back, photos, left }) => {
      setLeft(left)
      const said = [back && tx('Lo que escribiste está otra vez en su lugar.', 'What you wrote is back in its place.'), photos > 0 && tx('Añade las fotos otra vez.', 'Add the photos again.')].filter(Boolean).join(' ')
      if (said && !left.length) say(said)
    })
  }, [])
  // They signed in over the page, perhaps in another tab.
  const was = useRef(ended)
  useEffect(() => { if (was.current && !ended) say(tx('Entraste otra vez. Ya puedes seguir.', 'You’re signed in again. You can go on.')); was.current = ended }, [ended])
  const close = () => { dropKept(); setLeft([]) }
  if (!left.length) return null
  return (
    <Sheet title={tx('Lo que escribiste', 'What you wrote')} onClose={close} footer={<Button look="main" onClick={close}>{tx('Cerrar', 'Close')}</Button>}>
      <p>{tx('No se pudo abrir otra vez el formulario donde lo escribiste. Copia lo que necesites antes de cerrar.', 'We couldn’t open the form where you wrote it. Copy what you need before you close this.')}</p>
      {left.map((w) => <div key={`${w.form} ${w.label} ${w.nth}`}><p className="text-sm font-medium">{w.title ? `${w.title}. ${w.label}` : w.label}</p><p className="whitespace-pre-line break-words select-text">{w.now}</p></div>)}
    </Sheet>
  )
}

/** Somebody else in this tab starts with a new page. */
const Frame = () => {
  const { tx } = useLang()
  const { round, ended } = useStore()
  return <><Pages key={round} />{ended?.asks && <SignInOver onClose={ended.later} />}<Toaster label={tx('Avisos', 'Notifications')} /></>
}
function Pages() {
  const { view, opening } = useStore()
  const { tx } = useLang()
  const now = useScreen(), { screen } = now
  const main = useRef<HTMLElement>(null), bar = useRef<HTMLElement>(null)
  useFloor(bar)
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
    // Back in a list, it goes to the row that was opened.
    const at = (now.back && leftBy()) || title
    at?.focus({ preventScroll: true })
  }, [now])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (asksToFind(e)) { e.preventDefault(); /* A key held down repeats itself. Over an open sheet it would leave the page and what is written there. */ if (!e.repeat) setFinding((on) => !on && !document.querySelector('[role=dialog][data-state=open]')) } }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  const owner = !!view.owner
  const { job, paper } = jobIn(screen)
  const places: [string, string, Picture][] = [
    ['today', tx('Hoy', 'Today'), SunHorizonIcon], ['jobs', tx('Trabajos', 'Jobs'), KanbanIcon], ['schedule', tx('Agenda', 'Schedule'), CalendarBlankIcon],
    ...(runs(view.me) ? [['customers', tx('Clientes', 'Customers'), AddressBookIcon]] as [string, string, Picture][] : []),
    ...(owner ? [['money', tx('Dinero', 'Money'), CurrencyDollarIcon], ['settings', tx('Ajustes', 'Settings'), GearSixIcon]] as [string, string, Picture][] : []),
  ]
  // jobs-review and the like are the jobs behind one line of Today.
  const only = screen.match(/^jobs-(\w+)$/)?.[1]
  const here = job || only ? 'jobs' : places.some(([p]) => p === screen) ? screen : 'today'
  // Two jobs in two tabs have two names, and so do the pages in the history.
  const title = [job ? view.orders.find((o) => o.id === job)?.title : places.find(([p]) => p === here)![1], opening?.company || view.company].filter(Boolean).join(', ')
  useEffect(() => { document.title = title; return () => { document.title = 'NEVORA Field' } }, [title])
  const who = `${view.companyId} ${view.me.id}`
  return (
    <>
      <div className={FRAME.grid}>
        <div className={FRAME.top}><Company small /><span className="flex shrink-0"><Button look="quiet" icon="search" className={LARGE} aria-label={tx('Buscar', 'Search')} onClick={() => setFinding(true)} /><Account small /></span></div>
        <div className={FRAME.side}>
          <Company />
          <button type="button" onClick={() => setFinding(true)} className="mt-2 mb-3 flex h-9 items-center gap-2 rounded-md border border-transparent bg-white px-2.5 text-sm text-soft shadow-card hover:text-ink"><Icon name="search" />{tx('Buscar', 'Search')}<kbd className="ml-auto font-sans text-xs">{MAC ? '⌘' : 'Ctrl '}K</kbd></button>
          <nav aria-label={tx('Secciones', 'Sections')} className="flex flex-col gap-0.5">
            {places.map(([to, name, Shape]) => <a key={to} href={`#${to}`} aria-current={here === to ? 'page' : undefined} className="flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium text-ink/75 hover:bg-ink/5 aria-[current]:bg-ink/7 aria-[current]:text-ink"><Shape aria-hidden="true" weight={here === to ? 'fill' : 'regular'} className={`shrink-0 size-[1.125rem] ${here === to ? 'text-brand' : ''}`} />{name}</a>)}
          </nav>
          <div className="mt-auto"><Account /></div>
        </div>
        <main id="main" ref={main} className={FRAME.main}>
          {/* Another company leaves the frame where it is. Each page arrives, and its bar only changes its words (styles.css). */}
          {opening ? opening.failed ? <NoPage retry={opening.retry} /> : <WaitPage says={tx('Abriendo tus trabajos', 'Opening your jobs')} /> : <div key={job ? `job ${job}` : only ? screen : here} data-page data-returning={now.back || undefined} className="contents">{job ? <JobPage key={`${job} ${view.me.role}`} id={job} paper={paper} /> : here === 'jobs' ? <Jobs only={only} /> : here === 'schedule' ? <Schedule /> : here === 'money' ? <Money /> : here === 'customers' ? <Customers /> : here === 'settings' ? <Settings key={view.companyId} /> : <Today key={who} />}</div>}
        </main>
      </div>
      {/* Each place is as wide as its word. The words grow with the person's text size until the bar is full. */}
      <nav ref={bar} aria-label={tx('Secciones', 'Sections')} className={FRAME.bar}>
        {places.filter(([to]) => to !== 'settings').map(([to, name, Shape]) => <a key={to} href={`#${to}`} aria-current={here === to ? 'page' : undefined} className={`${FRAME.place} text-soft -outline-offset-2 transition-colors aria-[current]:text-brand`}><Shape aria-hidden="true" weight={here === to ? 'fill' : 'regular'} className="size-6" /><span className="whitespace-nowrap px-0.5">{name}</span></a>)}
      </nav>
      <Finder open={finding && !opening} onClose={() => setFinding(false)} onCustomer={setCustomer} onTodo={setTodo} />
      {todo && <TodoSheet key={todo.id} todo={todo} onClose={() => setTodo(null)} />}
      {customer && <CustomerSheet key={customer} id={customer} onClose={() => setCustomer(null)} />}
      <Written />
    </>
  )
}

function Waiting({ failed, retry }: { failed: boolean; retry: () => Promise<unknown> }) {
  const { tx } = useLang()
  const says = tx('Abriendo tus trabajos', 'Opening your jobs'), at = location.hash.slice(1)
  // The outline of the HTML was already there. This one goes on from the same moment.
  const [style] = useState(since)
  if (inside()) return <WaitFrame style={style} still={failed}>{failed ? <NoPage retry={retry} /> : at.startsWith('job-') ? <WaitJob says={says} /> : <WaitPage says={says} board={at === 'jobs' && !remembered()} />}</WaitFrame>
  return <WaitDoor logo={signature} says={says} style={style}>{failed && <div className="arrive"><p role="alert" className="mb-5">{tx('Sin conexión.', 'No connection.')}</p><Button look="main" className="w-full" onClick={retry}>{tx('Intentar otra vez', 'Try again')}</Button></div>}</WaitDoor>
}

/** The example also shows what a customer sees, in place of the app. Its bar stays while the person changes. */
function Example() {
  const { asCustomer } = useStore()
  return <div className={asCustomer ? 'flex min-h-dvh flex-col' : FRAME.page}><DemoBar />{asCustomer ? <Papers /> : <Frame />}</div>
}

export const App = () => (
  <TooltipProvider delayDuration={300}>{DEMO ? <DemoStore><Example /></DemoStore> : (
    <LiveStore door={(enter, ended) => <SignIn onDone={enter} ended={ended} />} waiting={(failed, retry) => <Waiting failed={failed} retry={retry} />}><div className={FRAME.page}><Frame /></div></LiveStore>
  )}</TooltipProvider>
)
