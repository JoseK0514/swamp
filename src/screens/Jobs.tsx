import { ArrowRightIcon, CalendarBlankIcon, DotsThreeIcon, FlagIcon, FunnelSimpleIcon, PauseIcon, PlayIcon, UserPlusIcon } from '@phosphor-icons/react'
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { Button as Base } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { MAX, type Goal } from '../domain/actions'
import { billedOf, billingOf, leftToBill } from '../domain/money'
import type { CrewOrder } from '../domain/types'
import { byNeed, clockOf, isOpen, phaseOf, PHASES, tasksOf, waiting, type Phase } from '../domain/work'
import { useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { cn } from '../lib/utils'
import { JobSheet } from '../sheets/JobSheet'
import { useStore } from '../store'
import { Bar, Face, Faces, Rows, useAct, useSay } from '../ui/bits'
import type { Board as BoardOf } from '../ui/Board'
import { Button, Field, Sheet, Tabs, useSave } from '../ui/kit'
import { late, Late } from '../ui/Late'
import { PhaseMark, TaskCount, TaskRing } from '../ui/Mark'

const GOALS: Goal[] = ['todo', 'working', 'review', 'done']
export const search = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Moves a job, offers the way out when it still waits for its approval, and asks the crew once before it sends a job with open tasks. Draw `ask` next to what moves it. */
export function useMove() {
  const { view, today, send } = useStore()
  const { tx } = useLang()
  const { phase, problem, openTasks } = useLabels()
  const act = useAct()
  const say = useSay()
  const [asking, setAsking] = useState<{ id: string; left: number } | null>(null)
  const undo = async (job: CrewOrder, to: Goal) => {
    const from = phaseOf(job), settled = view.owner?.orders.some((o) => o.id === job.id && o.settled)
    if (!await act({ do: 'moveOrder', id: job.id, to: from === 'quote' ? 'todo' : from as Goal, day: job.closed ?? job.begun ?? today })) return
    if (from === 'quote') await act({ do: 'holdOrder', id: job.id })
    if (job.hold && to === 'done') await act({ do: 'setHold', id: job.id, hold: job.hold })
    if (settled) await act({ do: 'settleOrder', id: job.id, settled: true })
  }
  const refuse = (why: string) => { toast.error(why); return false }
  /** The answer says if the job moved. */
  const move = async (id: string, to: Phase, sure = false): Promise<boolean> => {
    const job = view.orders.find((o) => o.id === id)
    if (!job) return false
    if (to === 'quote' || to === 'cancelled') return refuse(view.owner ? tx('Abre el trabajo y escoge “Hacer un estimado primero”. Solo se puede antes de empezar.', 'Open the job and choose “Make an estimate first”. It only works before the work starts.') : tx('Solo un dueño puede hacer eso.', 'Only an owner can do that.'))
    if (to === 'done' && !view.owner) return refuse(tx(`Solo un dueño lo da por terminado. Pásalo a “${phase.review}”.`, `Only an owner can mark it as done. Move it to “${phase.review}”.`))
    const left = tasksOf(view, id).filter((t) => !t.done).length
    if (to === 'review' && !view.owner && left && !sure && !waiting(job)) { setAsking({ id, left }); return false }
    const failure = await send({ do: 'moveOrder', id, to, day: today })
    const words = job.stage === 'cancelled' ? tx('Abierto otra vez', 'Reopened') : to === 'review' && !view.owner ? tx('Enviado. El dueño lo revisará.', 'Sent. The owner will check it.') : `${job.title}: ${phase[to]}`
    if (!failure) { say(words, job.stage === 'cancelled' ? undefined : () => undo(job, to)); return true }
    const begin = async () => { if (await act({ do: 'startOrder', id, day: today }) && await act({ do: 'moveOrder', id, to, day: today })) say(words, () => undo(job, to)) }
    toast.error(problem[failure], failure === 'waiting' && view.owner ? { duration: Infinity, closeButton: true, action: { label: tx('Empezar igual', 'Start anyway'), onClick: () => void begin() } } : undefined)
    return false
  }
  const close = () => setAsking(null)
  const ask = asking && <Sheet title={tx('Mandar a revisar', 'Send to be checked')} onClose={close} onSubmit={() => { close(); void move(asking.id, 'review', true) }} footer={<><Button onClick={close}>{tx('Volver', 'Go back')}</Button><Button look="main" type="submit">{tx('Mandar de todos modos', 'Send anyway')}</Button></>}><p>{openTasks(asking.left)}</p></Sheet>
  return { move, ask }
}

export function HoldSheet({ job, onClose }: { job: CrewOrder; onClose: () => void }) {
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const [hold, setHold] = useState(job.hold)
  const submit = async () => { if (hold.trim() && await save({ do: 'setHold', id: job.id, hold: hold.trim() })) onClose() }
  return (
    <Sheet title={tx('Poner en pausa', 'Put on hold')} onClose={onClose} onSubmit={submit} footer={<Button look="main" type="submit" busy={busy}>{tx('Poner en pausa', 'Put on hold')}</Button>}>
      <Field label={tx('¿Qué falta para seguir?', 'What are you waiting for?')} required missing={tx('Escribe qué falta.', 'Write what you’re waiting for.')} maxLength={MAX.hold} value={hold} onChange={(e) => setHold(e.target.value)} hint={tx('El equipo verá esto en el trabajo.', 'The crew sees this on the job.')} />
      {trouble}
    </Sheet>
  )
}
/** Takes a job off hold. */
export function useResume() {
  const { tx } = useLang()
  const act = useAct()
  const say = useSay()
  return async (job: CrewOrder) => { if (await act({ do: 'setHold', id: job.id, hold: '' })) say(tx('El trabajo sigue', 'Job resumed'), { do: 'setHold', id: job.id, hold: job.hold }) }
}

/** Every place a job can go, on a phone and with the keyboard too. */
export function MoveMenu({ job, children, align = 'end' }: { job: CrewOrder; children: ReactNode; align?: 'start' | 'end' }) {
  const { view } = useStore()
  const { tx } = useLang()
  const { phase } = useLabels()
  const { move, ask } = useMove()
  const resume = useResume()
  const [holding, setHolding] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const now = phaseOf(job)
  // On the board the card is drawn again in its new column, so its old button is gone.
  const back = (e: Event) => { if (!trigger.current?.isConnected) { e.preventDefault(); document.querySelector<HTMLElement>(`[data-card="${job.id}"] a`)?.focus() } }
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger ref={trigger} asChild>{children}</DropdownMenuTrigger>
        <DropdownMenuContent align={align} className="min-w-48" onCloseAutoFocus={back}>
          <DropdownMenuLabel className="text-xs font-normal text-soft">{tx('Pasar a', 'Move to')}</DropdownMenuLabel>
          {GOALS.filter((g) => view.owner || g !== 'done').map((g) => <DropdownMenuItem key={g} disabled={g === now} onSelect={() => void move(job.id, g)}><PhaseMark phase={g} />{phase[g]}</DropdownMenuItem>)}
          {isOpen(job) && !waiting(job) && <><DropdownMenuSeparator />{job.hold ? <DropdownMenuItem onSelect={() => void resume(job)}><PlayIcon />{tx('Seguir', 'Resume')}</DropdownMenuItem> : <DropdownMenuItem onSelect={() => setHolding(true)}><PauseIcon />{tx('Poner en pausa', 'Put on hold')}</DropdownMenuItem>}</>}
        </DropdownMenuContent>
      </DropdownMenu>
      {ask}
      {holding && <HoldSheet job={job} onClose={() => setHolding(false)} />}
    </>
  )
}

/** When it is due, the date first. Red once it is late, until somebody says that it is ready. */
export function Due({ job, icon = true, bare }: { job: CrewOrder; icon?: boolean; bare?: boolean }) {
  const { today } = useStore()
  const { due } = useLabels()
  const { tx } = useLang()
  const said = due(job)
  if (!said || (waiting(job) && !bare)) return null
  // Alone on a card, a coming date needs its word.
  const word = !bare && !job.closed && !clockOf(job, today)?.late && tx('Vence', 'Due')
  return <span className={cn('inline-flex items-center gap-1', said.bad ? 'font-medium text-bad' : !bare && 'text-soft')}>{icon && !job.closed && <CalendarBlankIcon aria-hidden="true" className="size-3.5 shrink-0" />}{word} {said.text}</span>
}
/** Where the money of a job stands, in words. The crew never receives it. */
export function Billing({ id }: { id: string }) {
  const { view: { owner }, today } = useStore()
  const { billing } = useLabels()
  const { tx } = useLang()
  const job = owner?.orders.find((o) => o.id === id)
  if (!owner || !job) return null
  const state = billingOf(owner, job, today)
  // After a deposit, "not billed" would not be true.
  const left = state === 'toBill' && billedOf(owner, id) > 0 ? leftToBill(owner, id) ?? 0 : null, rest = left && usd(left)
  return state === 'none' ? null : <span className={state === 'late' ? 'font-medium text-bad' : 'text-soft'}>{rest ? tx(`Quedan ${rest} por facturar`, `${rest} left to bill`) : left === 0 ? tx('Factura sin terminar', 'Invoice not finished') : billing[state]}</span>
}
const Hold = ({ job }: { job: CrewOrder }) => {
  const { tx } = useLang()
  return job.hold && isOpen(job) ? <span className="flex items-start gap-1.5 text-xs text-ink"><PauseIcon aria-hidden="true" weight="fill" className="mt-0.5 size-3 shrink-0 text-working" /><span className="line-clamp-2"><span className="font-medium">{tx('En pausa', 'On hold')}:</span> {job.hold}</span></span> : null
}
const Urgent = ({ job }: { job: CrewOrder }) => {
  const { tx } = useLang()
  return job.urgent && isOpen(job) ? <span className="inline-flex items-center gap-1 text-xs font-medium text-bad"><FlagIcon aria-hidden="true" weight="fill" className="size-3.5" />{tx('Urgente', 'Urgent')}</span> : null
}
const Nobody = () => { const { tx } = useLang(); return <span className="inline-flex items-center gap-1 text-xs text-soft"><UserPlusIcon aria-hidden="true" className="size-3.5" />{tx('Sin asignar', 'Unassigned')}</span> }

function JobCard({ job }: { job: CrewOrder }) {
  const { view } = useStore()
  const { waitsFor } = useLabels()
  const { tx } = useLang()
  const tasks = tasksOf(view, job.id)
  return (
    <div className="flex flex-col gap-2 p-3">
      <div className="flex min-h-5 items-center justify-between gap-2 pr-6 text-xs text-soft"><span className="truncate">{view.places.find((p) => p.id === job.place)?.name}</span></div>
      <a href={`#job-${job.id}`} draggable={false} className="block text-sm/5 font-medium outline-none after:absolute after:inset-0">{job.title}</a>
      <Hold job={job} />
      {waiting(job) && <span className="text-xs text-ink">{waitsFor(job)}</span>}
      <div className="flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1 text-xs"><Urgent job={job} /><Due job={job} />{tasks.length > 0 && isOpen(job) && !waiting(job) && <span className="text-soft"><TaskRing done={tasks.filter((t) => t.done).length} total={tasks.length} /></span>}{job.stage === 'done' && <Billing id={job.id} />}<span className="ml-auto">{job.crew.length ? <Faces ids={job.crew} /> : isOpen(job) && <Nobody />}</span></div>
      <MoveMenu job={job}><Base variant="ghost" size="icon-sm" aria-label={tx(`Mover ${job.title}`, `Move ${job.title}`)} className="absolute top-1 right-1 z-1 size-7 text-soft"><DotsThreeIcon weight="bold" /></Base></MoveMenu>
    </div>
  )
}

export function JobRow({ job, status = true }: { job: CrewOrder; status?: boolean }) {
  const { view } = useStore()
  const { phase, waitsFor } = useLabels()
  const now = phaseOf(job)
  const tasks = tasksOf(view, job.id)
  return (
    <div className="relative flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-brand hover:bg-muted/60">
      <span className="min-w-[min(9rem,100%)] flex-1">
        {/* The whole row opens the job, and the link says only the job and its customer. */}
        <a href={`#job-${job.id}`} className="block outline-none after:absolute after:inset-0">
          <span className="block text-sm font-medium">{job.title}</span>
          <span className="block truncate text-xs text-soft">{view.places.find((p) => p.id === job.place)?.name}</span>
        </a>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-soft empty:hidden">{status && <span className="inline-flex items-center gap-1.5 text-ink"><PhaseMark phase={now} className="size-3.5" />{phase[now]}</span>}<Urgent job={job} />{waiting(job) && <span>{waitsFor(job)}</span>}<Due job={job} icon={false} />{tasks.length > 0 && isOpen(job) && !waiting(job) && <TaskCount done={tasks.filter((t) => t.done).length} total={tasks.length} />}{job.stage === 'done' && <Billing id={job.id} />}</span>
        {job.hold && isOpen(job) && <span className="mt-1 block"><Hold job={job} /></span>}
      </span>
      {job.crew.length ? <Faces ids={job.crew} /> : isOpen(job) && <Nobody />}
    </div>
  )
}

// The board brings the code for dragging, so a phone, which shows the list, never loads it.
const Board = late(() => import('../ui/Board').then((m) => m.Board)) as unknown as typeof BoardOf
const WIDE = matchMedia('(min-width: 64rem)')
const useWide = () => useSyncExternalStore((again) => { WIDE.addEventListener('change', again); return () => WIDE.removeEventListener('change', again) }, () => WIDE.matches)

const remembered = () => { try { return localStorage.getItem('jobs') === 'list' } catch { return false } }
export function Jobs() {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { phase } = useLabels()
  const { move, ask } = useMove()
  const [words, setWords] = useState('')
  const [who, setWho] = useState('')
  const [list, setList] = useState(remembered)
  const board = useWide() && !list
  const [adding, setAdding] = useState(false)
  const [old, setOld] = useState(false)
  const older = useRef<HTMLHeadingElement>(null)
  const filtered = !!words.trim() || !!who
  const matches = view.orders.filter((o) => (!who || o.crew.includes(who)) && search([o.number, o.title, view.places.find((p) => p.id === o.place)?.name].join(' ')).includes(search(words.trim())))
  const at = (p: Phase) => matches.filter((o) => phaseOf(o) === p).sort((a, b) => (p === 'done' || p === 'cancelled' ? (b.closed ?? '').localeCompare(a.closed ?? '') : byNeed(a, b)))
  // A finished job stays on the board for 30 days, and until it is paid. The list has all of them.
  const recent = (o: CrewOrder) => !o.closed || Date.parse(today) - Date.parse(o.closed) < 30 * 86400_000 || (!!view.owner && !['paid', 'none'].includes(billingOf(view.owner, view.owner.orders.find((x) => x.id === o.id)!, today)))
  const empty: Record<Phase, string> = { quote: tx('Ningún estimado por hacer.', 'No estimates to make.'), todo: tx('Nada por empezar.', 'Nothing left to start.'), working: tx('Arrastra aquí un trabajo cuando empiece.', 'Drag a job here when work starts.'), review: tx('Nada por revisar.', 'Nothing to check.'), done: tx('Nada en los últimos 30 días.', 'Nothing in the last 30 days.'), cancelled: '' }
  const choose = (v: 'board' | 'list') => { setList(v === 'list'); try { localStorage.setItem('jobs', v) } catch { /* private mode */ } }
  const clear = () => { setWords(''); setWho('') }
  const nothing = !view.orders.length
  const groups = PHASES.filter((p) => p !== 'cancelled' || view.owner).map((p) => ({ p, jobs: at(p) })).filter((g) => g.jobs.length)
  const closed = (p: Phase) => p === 'done' || p === 'cancelled'
  const seeOld = () => { setList(true); setOld(true) }
  useEffect(() => { if (old) { older.current?.scrollIntoView({ block: 'center' }); older.current?.focus({ preventScroll: true }) } }, [old])
  const workers = view.owner ? view.people.filter((p) => view.orders.some((o) => o.crew.includes(p.id))) : []
  return (
    <div className="flex min-h-full flex-col">
      <Bar title={<h1>{view.owner ? tx('Trabajos', 'Jobs') : tx('Mis trabajos', 'My jobs')}</h1>}>
        <div className="hidden lg:block"><Tabs label={tx('Vista', 'View')} value={list ? 'list' : 'board'} onChange={choose} items={[{ value: 'board', label: tx('Tablero', 'Board') }, { value: 'list', label: tx('Lista', 'List') }]} /></div>
        {view.owner && <Button look="main" icon="plus" className="lg:ml-2" onClick={() => setAdding(true)}>{tx('Trabajo nuevo', 'New job')}</Button>}
      </Bar>
      {!nothing && <div className="flex flex-wrap items-center gap-2 px-4 pt-4 md:px-6">
        <label className="relative w-full sm:w-72"><span className="sr-only">{tx('Filtrar trabajos', 'Filter jobs')}</span><FunnelSimpleIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-soft" /><Input type="search" className="pl-9" placeholder={tx('Filtrar por trabajo o cliente', 'Filter by job or customer')} value={words} onChange={(e) => setWords(e.target.value)} /></label>
        {workers.length > 1 && <fieldset className="max-sm:-ml-2"><legend className="sr-only">{tx('Persona', 'Person')}</legend><div className="flex flex-wrap items-center gap-1">{workers.map((p) => <button key={p.id} type="button" aria-pressed={who === p.id} aria-label={p.name} onClick={() => setWho(who === p.id ? '' : p.id)} className="flex h-9 items-center gap-1.5 rounded-md px-2 text-sm aria-pressed:bg-brand-wash aria-pressed:outline-2 aria-pressed:-outline-offset-2 aria-pressed:outline-brand hover:bg-muted focus-visible:outline-offset-2 pointer-coarse:h-11"><Face id={p.id} />{p.name.split(' ')[0]}</button>)}</div></fieldset>}
        <p role="status" className="text-sm text-soft empty:hidden">{filtered && (matches.length ? `${matches.length} ${matches.length === 1 ? tx('trabajo', 'job') : tx('trabajos', 'jobs')}` : tx('Ningún trabajo coincide.', 'No job matches.'))}</p>
        {filtered && <Button look="quiet" size="sm" onClick={clear}>{tx('Quitar filtro', 'Clear filter')}</Button>}
      </div>}
      {nothing ? (
        <div className="grid grow place-content-center justify-items-center gap-4 px-6 py-20 text-center"><PhaseMark phase="working" className="size-12 text-brand" /><div><h2 className="text-base">{view.owner ? tx('Crea tu primer trabajo', 'Create your first job') : tx('Todavía no tienes trabajos', 'You have no jobs yet')}</h2><p className="mt-1 max-w-sm text-soft">{view.owner ? tx('Escribe qué hay que hacer y dónde. Lo demás puede esperar.', 'Write what needs doing and where. The rest can wait.') : tx('Aparecen aquí cuando te asignan a uno.', 'They show up here when you’re assigned to one.')}</p></div>{view.owner && <Button look="main" icon="plus" onClick={() => setAdding(true)}>{tx('Trabajo nuevo', 'New job')}</Button>}</div>
      ) : (
        <>
          {board ? <div className="flex min-h-0 grow flex-col"><Late><Board label={tx('Trabajos por estado', 'Jobs by status')} onMove={(id, to) => move(id, to as Phase)} onOpen={(id) => { location.hash = `job-${id}` }} columns={PHASES.slice(0, 5).map((p) => ({ id: p, name: phase[p], mark: <PhaseMark phase={p} />, empty: filtered ? '' : empty[p], locked: p === 'quote' || (p === 'done' && !view.owner), cards: at(p).filter(recent).map((job) => ({ id: job.id, name: job.title, job })), foot: p === 'done' && !at(p).every(recent) && <Button look="quiet" size="sm" className="self-start" onClick={seeOld}>{tx('Ver los anteriores', 'See older jobs')}<ArrowRightIcon aria-hidden="true" /></Button> }))} draw={(c) => <JobCard job={c.job} />} /></Late></div>
          : <div className="space-y-6 px-4 pt-5 pb-8 md:px-6">
            {groups.filter((g) => old || words || !closed(g.p)).map(({ p, jobs }) => <section key={p}><h2 ref={p === 'done' ? older : undefined} tabIndex={-1} className="mb-2 flex items-center gap-2 text-sm outline-none"><PhaseMark phase={p} />{phase[p]}<span className="font-normal text-soft tabular-nums">{jobs.length}</span></h2><Rows>{jobs.map((o) => <JobRow key={o.id} job={o} status={false} />)}</Rows></section>)}
            {!old && !words && groups.some((g) => closed(g.p)) && <Button look="quiet" className="-ml-3 shrink whitespace-normal text-left" onClick={() => setOld(true)}>{view.owner ? tx('Ver terminados y cancelados', 'Show done and cancelled jobs') : tx('Ver los terminados', 'Show done jobs')}<ArrowRightIcon aria-hidden="true" /></Button>}
          </div>}
        </>
      )}
      {ask}
      {adding && <JobSheet onClose={() => setAdding(false)} />}
    </div>
  )
}
