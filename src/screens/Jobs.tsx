import { ArrowLeftIcon, ArrowRightIcon, CalendarBlankIcon, CircleNotchIcon, DotsThreeIcon, FlagIcon, FunnelSimpleIcon, PauseIcon, PencilSimpleIcon, PlayIcon, UserPlusIcon } from '@phosphor-icons/react'
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { Button as Base } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { MAX, may, type Action, type Goal } from '../domain/actions'
import { GROUPS, jobsOf, leftIn, mayOpen, type Only } from '../domain/attention'
import { checkDay, checkRange } from '../domain/due'
import { billingOf, moneyOf } from '../domain/money'
import { RECENT, runs, type Cause, type CrewOrder, type Visit } from '../domain/types'
import { alone, byNeed, held, isOpen, phaseOf, PHASES, tasksOf, waiting, type Phase } from '../domain/work'
import { useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { cn } from '../lib/utils'
import { JobSheet } from '../sheets/JobSheet'
import { NewButton } from '../sheets/TodoSheet'
import { current, wordsOf } from '../older'
import { useStore, With } from '../store'
import { Bar, Face, Faces, Quiet, Rows, useAct, useSay } from '../ui/bits'
import type { Board as BoardOf } from '../ui/Board'
import { bring, Flow, Grow, settled, useSettle } from '../ui/flow'
import { Button, Choices, Field, Sheet, Tabs, Tick, useSave, useSeen } from '../ui/kit'
import { late, Late } from '../ui/Late'
import { PhaseMark, TaskCount, TaskRing } from '../ui/Mark'
import { TryAgain, useOlder, useTyped } from '../ui/Older'
import { BackLink, useKept } from '../ui/place'
import { WaitBoard, WaitRows } from '../ui/Waiting'

const GOALS: Goal[] = ['todo', 'working', 'review', 'done']
export const search = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
/** Every word has to be somewhere, as in the older jobs that the server looks for. */
const hasWords = (words: string, texts: (string | undefined)[]) => { const all = search(texts.join(' ')); return search(words).split(/\s+/).every((w) => all.includes(w)) }

/** Jobs on their way to another status. Every place that shows one has it there at once. If it is not saved, it goes back. */
const going = new Map<string, Phase>()
const heard = new Set<() => void>()
const tell = () => { for (const h of heard) h() }
const turns = new Map<string, object>()
/** Shows the job there while `work` saves it. */
export async function along<T>(id: string, to: Phase, work: () => Promise<T>): Promise<T> {
  // The same card can move again before the first answer. Then only the last move ends it.
  const turn = {}
  turns.set(id, turn)
  going.set(id, to)
  tell()
  try { return await work() } finally { if (turns.get(id) === turn) { turns.delete(id); going.delete(id); tell() } }
}
/** Where a job is, or where it is going now. A state and not an external store: it ends in the same drawing that brings the answer. */
export function useGoing() {
  const [, draw] = useState(0)
  useEffect(() => { const h = () => draw((n) => n + 1); heard.add(h); return () => { heard.delete(h) } }, [])
  return going as ReadonlyMap<string, Phase>
}

/** Why a job is on hold, as `setHold` takes it. */
const holdOf = (job: CrewOrder) => (job.holdWhy ? { why: job.holdWhy, note: job.hold, check: job.holdCheck } : null)

/** Moves a job, offers the way out when it still waits for its approval, and asks once before a job with open tasks or visits goes to be checked or closed. Draw `ask` next to what moves it. */
export function useMove() {
  const { view, today, send } = useStore()
  const { tx } = useLang()
  const { phase, problem, openTasks, openVisits, words: { step } } = useLabels()
  const act = useAct()
  const say = useSay()
  const [asking, setAsking] = useState<{ id: string; to: 'review' | 'done'; tasks: number; visits: Visit[] } | null>(null)
  /** Back to how this person had it, only while the job is where the move left it. */
  const undo = (job: CrewOrder, to: Goal): Action[] => {
    const { id } = job, was = phaseOf(job)
    return [
      { do: 'moveOrder', id, to: was === 'quote' ? 'todo' : was as Goal, day: job.closed ?? job.begun ?? today, from: to },
      ...(was === 'quote' ? [{ do: 'holdOrder' as const, id }] : []),
      ...(to === 'done' && held(job) ? [{ do: 'setHold' as const, id, hold: holdOf(job) }] : []),
      ...(view.owner?.orders.some((o) => o.id === id && o.settled) ? [{ do: 'settleOrder' as const, id, settled: true }] : []),
    ]
  }
  const refuse = (why: string) => { toast.error(why); return false }
  /** The answer says if the job moved. */
  const move = async (id: string, to: Phase, sure = false): Promise<boolean> => {
    const job = view.orders.find((o) => o.id === id)
    if (!job) return false
    if (to === 'quote' || to === 'cancelled') return refuse(view.owner ? tx('Abre el trabajo y escoge “Hacer un estimado primero”. Solo se puede antes de empezar.', 'Open the job and choose “Make an estimate first”. It only works before the work starts.') : tx('Solo un dueño puede hacer eso.', 'Only an owner can do that.'))
    if (to === 'done' && !runs(view.me)) return refuse(tx(`Solo un dueño o un encargado lo da por terminado. Pásalo a “${phase.review}”.`, `Only an owner or a manager can mark it as done. Move it to “${phase.review}”.`))
    const left = leftIn(view, id, today)
    if ((to === 'review' || to === 'done') && isOpen(job) && phaseOf(job) !== to && !waiting(job) && !sure && (left.tasks || left.visits.length)) { setAsking({ id, to, ...left }); return false }
    const failure = await along(id, to, () => send({ do: 'moveOrder', id, to, day: today }))
    const words = job.stage === 'cancelled' ? tx('Abierto otra vez', 'Reopened') : to === 'review' && !runs(view.me) ? tx('Enviado para revisar.', 'Sent to be checked.') : `${job.title}: ${phase[to]}`
    if (!failure) { say(words, job.stage === 'cancelled' ? undefined : undo(job, to)); return true }
    const begin = async () => { if (await along(id, to, async () => await act({ do: 'startOrder', id, day: today }) && await act({ do: 'moveOrder', id, to, day: today }))) say(words, undo(job, to)) }
    toast.error(problem[failure], failure === 'waiting' && view.owner ? { duration: Infinity, closeButton: true, action: { label: tx('Empezar igual', 'Start anyway'), onClick: () => void begin() } } : undefined)
    return false
  }
  const close = () => setAsking(null)
  const ask = asking && <Sheet title={step({ do: asking.to })} onClose={close} onSubmit={() => { close(); void move(asking.id, asking.to, true) }} footer={<><Button onClick={close}>{tx('Volver', 'Go back')}</Button><Button look="main" type="submit">{runs(view.me) ? tx('Marcar de todos modos', 'Mark it anyway') : tx('Mandar de todos modos', 'Send anyway')}</Button></>}>{asking.tasks > 0 && <p>{openTasks(asking.tasks)}</p>}{asking.visits.length > 0 && <p>{openVisits(asking.visits, asking.to === 'done')}</p>}</Sheet>
  return { move, ask }
}

/** Why the work stops and when to look again. On a job already on hold it changes both. */
export function HoldSheet({ job, onClose }: { job: CrewOrder; onClose: () => void }) {
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const { view, today } = useStore()
  const { words, full, openVisits } = useLabels()
  const say = useSay()
  const { min, max } = checkRange(today)
  const [planned] = useState(() => leftIn(view, job.id, today).visits)
  const [clear, setClear] = useState(false)
  const [note, setNote] = useState(job.hold)
  const [why, setWhy] = useState<Cause | ''>(job.holdWhy ?? '')
  const [check, setCheck] = useState(job.holdCheck && job.holdCheck >= min ? job.holdCheck : checkDay(today))
  // The hold that this person saw. With another one there now, or none, the change is refused.
  const [was] = useState(() => holdOf(job)), seen = useSeen(was)
  const old = !!was, name = tx('Poner en pausa', 'Put on hold')
  const submit = async () => {
    if (!why) return
    const hold = { why, note: note.trim(), check }
    if (!await save({ do: 'setHold', id: job.id, hold, from: seen(hold) }, ...(clear ? planned.map((v) => ({ do: 'removeVisit' as const, id: v.id })) : []))) return
    onClose()
    say(runs(view.me) ? tx(`En pausa. Hoy te lo recuerda el ${full(check)}.`, `On hold. Today reminds you on ${full(check)}.`) : tx('En pausa.', 'On hold.'), old ? undefined : [{ do: 'setHold', id: job.id, hold: null, from: [hold] }, ...(clear ? planned.map((v) => ({ do: 'planVisit' as const, id: v.id, visit: { job: v.job, day: v.day, time: v.time, people: v.people, plan: v.plan, minutes: v.minutes } })) : [])])
  }
  return (
    <Sheet title={old ? tx('Cambiar la pausa', 'Change the hold') : name} onClose={onClose} onSubmit={submit} footer={<Button look="main" type="submit" busy={busy}>{old ? tx('Guardar', 'Save') : name}</Button>}>
      <Choices label={tx('¿Por qué?', 'Why?')} missing={tx('Escoge por qué.', 'Choose why.')} items={words.causeList} value={why} onChange={setWhy} />
      <Field label={tx('¿Cuándo lo revisamos?', 'When do we check again?')} type="date" required min={min} max={max} value={check} onChange={(e) => setCheck(e.target.value)} hint={!check ? '\u00a0' : runs(view.me) ? tx(`${full(check)}. Ese día sale en Hoy.`, `${full(check)}. It shows on Today that day.`) : full(check)} />
      <Field label={tx('Nota', 'Note')} optional={why !== 'other'} required={why === 'other'} missing={tx('Escribe por qué.', 'Write why.')} maxLength={MAX.hold} value={note} onChange={(e) => setNote(e.target.value)} hint={alone(view) ? undefined : tx('El equipo verá esto en el trabajo.', 'The crew sees this on the job.')} />
      {!old && planned.length > 0 && <div className="text-sm"><p>{openVisits(planned, false)} {!clear && tx('En la agenda dirán que el trabajo está en pausa.', 'On the schedule they will say that the job is on hold.')}</p>{may(view.me, 'planVisit') && <Tick checked={clear} onChange={setClear}>{planned.length > 1 ? tx('Borrar esas visitas', 'Delete those visits') : tx('Borrar esa visita', 'Delete that visit')}</Tick>}</div>}
      {trouble}
    </Sheet>
  )
}
/** Takes a job off hold. */
export function useResume() {
  const { tx } = useLang()
  const act = useAct()
  const say = useSay()
  return async (job: CrewOrder) => { if (await along(job.id, phaseOf(job), () => act({ do: 'setHold', id: job.id, hold: null }))) say(tx('El trabajo sigue', 'Job resumed'), { do: 'setHold', id: job.id, hold: holdOf(job), from: [null] }) }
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
          {GOALS.filter((g) => runs(view.me) || g !== 'done').map((g) => <DropdownMenuItem key={g} disabled={g === now} onSelect={() => void move(job.id, g)}><PhaseMark phase={g} />{phase[g]}</DropdownMenuItem>)}
          {isOpen(job) && !waiting(job) && <><DropdownMenuSeparator />{held(job) ? <><DropdownMenuItem onSelect={() => void resume(job)}><PlayIcon />{tx('Seguir', 'Resume')}</DropdownMenuItem><DropdownMenuItem onSelect={() => setHolding(true)}><PencilSimpleIcon />{tx('Cambiar la pausa', 'Change the hold')}</DropdownMenuItem></> : <DropdownMenuItem onSelect={() => setHolding(true)}><PauseIcon />{tx('Poner en pausa', 'Put on hold')}</DropdownMenuItem>}</>}
        </DropdownMenuContent>
      </DropdownMenu>
      {ask}
      {holding && <HoldSheet job={job} onClose={() => setHolding(false)} />}
    </>
  )
}

/** When it is due, the date first. Red once it is late, until somebody says that it is ready. */
export function Due({ job, icon = true }: { job: CrewOrder; icon?: boolean }) {
  const { today } = useStore()
  const { due, words } = useLabels()
  const said = due(job)
  // Before the approval it is only a wish.
  if (!said || waiting(job)) return null
  // Alone on a card, a coming date needs its words, the same as everywhere.
  const text = !job.closed && job.due! >= today ? words.until(job.due!) : said.text
  return <span className={cn('inline-flex items-center gap-1', said.bad ? 'font-medium text-bad' : 'text-soft')}>{icon && !job.closed && <CalendarBlankIcon aria-hidden="true" className="size-3.5 shrink-0" />}{text}</span>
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
  const { asked, toAsk } = moneyOf(owner, job), some = state === 'toBill' && asked > 0
  return state === 'none' ? null : <span className={state === 'late' ? 'font-medium text-bad' : 'text-soft'}>{!some ? billing[state] : toAsk ? tx(`Quedan ${usd(toAsk)} por facturar`, `${usd(toAsk)} left to bill`) : owner.invoices.some((i) => i.job === id && !i.sent) ? tx('Factura sin terminar', 'Invoice not finished') : tx('Falta la factura del trabajo', 'No invoice for the work yet')}</span>
}
export const Hold = ({ job }: { job: CrewOrder }) => {
  const { tx } = useLang()
  const why = useLabels().words.holdOf(job)
  return held(job) && isOpen(job) ? <span className="flex items-start gap-1.5 text-xs text-ink"><PauseIcon aria-hidden="true" weight="fill" className="mt-0.5 size-3 shrink-0 text-working" /><span className="line-clamp-2 max-[19rem]:line-clamp-none"><span className="font-medium">{tx('En pausa', 'On hold')}{why && ':'}</span> {why}</span></span> : null
}
export const Urgent = ({ job }: { job: CrewOrder }) => {
  const { tx } = useLang()
  return job.urgent && isOpen(job) ? <span className="text-xs font-medium whitespace-nowrap text-ink"><FlagIcon aria-hidden="true" weight="fill" className="mr-1 inline size-3.5 align-[-0.15em]" />{tx('Urgente', 'Urgent')}</span> : null
}
/** Who works on it. In a company of one nobody has to be told. */
const Crew = ({ job }: { job: CrewOrder }) => {
  const { view } = useStore()
  const { tx } = useLang()
  if (alone(view)) return null
  return job.crew.length ? <Faces ids={job.crew} /> : isOpen(job) && <span className="inline-flex items-center gap-1 text-xs text-soft"><UserPlusIcon aria-hidden="true" className="size-3.5" />{tx('Sin asignar', 'Unassigned')}</span>
}

/** What washes over a job in a list when it changes. */
const settles = (job: CrewOrder) => `${phaseOf(job)} ${job.holdWhy} ${job.due} ${job.crew}`

function JobCard({ job }: { job: CrewOrder }) {
  const { view } = useStore()
  const { waitsFor } = useLabels()
  const { tx } = useLang()
  const tasks = tasksOf(view, job.id), busy = useGoing().has(job.id)
  const at = useSettle<HTMLDivElement>(settles(job))
  return (
    <div ref={at} aria-busy={busy || undefined} className="flex flex-col gap-2 rounded-[inherit] p-3 transition-opacity aria-busy:opacity-70">
      <div className="flex min-h-5 items-center justify-between gap-2 pr-6 text-xs text-soft"><span className="truncate">{view.places.find((p) => p.id === job.place)?.name}</span></div>
      <a href={`#job-${job.id}`} draggable={false} className="block text-sm/5 font-medium wrap-anywhere outline-none after:absolute after:inset-0">{job.title}</a>
      <Hold job={job} />
      {waiting(job) && <span className="text-xs text-ink">{waitsFor(job)}</span>}
      <div className="flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1 text-xs"><Urgent job={job} /><Due job={job} />{tasks.length > 0 && isOpen(job) && !waiting(job) && <span className="text-soft"><TaskRing done={tasks.filter((t) => t.done).length} total={tasks.length} /></span>}{job.stage === 'done' && <Billing id={job.id} />}<span className="ml-auto"><Crew job={job} /></span></div>
      <MoveMenu job={job}><Base variant="ghost" size="icon-sm" aria-label={tx(`Mover ${job.title}`, `Move ${job.title}`)} className="absolute top-1 right-1 z-1 size-7 text-soft">{busy ? <CircleNotchIcon className="animate-spin" /> : <DotsThreeIcon weight="bold" />}</Base></MoveMenu>
    </div>
  )
}

export function JobRow({ job, status = true }: { job: CrewOrder; status?: boolean }) {
  const { view } = useStore()
  const { phase, waitsFor, words } = useLabels()
  const now = phaseOf(job), planned = runs(view.me) && words.planned(job)
  const tasks = tasksOf(view, job.id)
  const at = useSettle<HTMLDivElement>(settles(job))
  return (
    <div ref={at} className="relative flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-brand hover:bg-muted/60">
      <span className="min-w-[min(9rem,100%)] flex-1">
        {/* The whole row opens the job, and the link says only the job and its customer. */}
        <a href={`#job-${job.id}`} className="block outline-none after:absolute after:inset-0">
          <span className="block text-sm font-medium wrap-anywhere">{job.title}</span>
          <span className="block truncate text-xs text-soft max-[19rem]:whitespace-normal">{view.places.find((p) => p.id === job.place)?.name}</span>
        </a>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-soft empty:hidden">{status && <span className="inline-flex items-center gap-1.5 text-ink"><PhaseMark phase={now} className="size-3.5" />{phase[now]}</span>}<Urgent job={job} />{waiting(job) && <span>{waitsFor(job)}</span>}<Due job={job} icon={false} />{tasks.length > 0 && isOpen(job) && !waiting(job) && <TaskCount done={tasks.filter((t) => t.done).length} total={tasks.length} />}{planned && <span>{planned}</span>}{job.stage === 'done' && <Billing id={job.id} />}</span>
        {held(job) && isOpen(job) && <span className="mt-1 block"><Hold job={job} /></span>}
      </span>
      <Crew job={job} />
    </div>
  )
}

/** Older jobs in their rows, with the button for the next ones. `open` is false until somebody asks for them. */
function OlderJobs({ older, open = true, onOpen }: { older: ReturnType<typeof useOlder>; open?: boolean; onOpen?: () => void }) {
  const { tx } = useLang()
  const { list, jobs, total, more, failure, waits } = older, left = total - (list?.view.orders.length ?? 0)
  return (
    <>
      {list && <With view={list.view}><Rows>{jobs.map((o) => <JobRow key={o.id} job={o} />)}</Rows></With>}
      {!open ? <Button look="quiet" className="-ml-3" onClick={onOpen}>{tx('Ver los anteriores', 'Show older jobs')}<ArrowRightIcon aria-hidden="true" /></Button> : waits ? <WaitRows says={tx('Buscando los anteriores', 'Looking for older jobs')} count={4} /> : failure ? <div className="pt-3"><TryAgain failure={failure} more={more} /></div>
        : left > 0 && <div className="flex flex-wrap items-center gap-x-4 pt-3"><Button onClick={more}>{tx(`Ver ${Math.min(left, 50)} más`, `Show ${Math.min(left, 50)} more`)}</Button><span className="text-sm text-soft tabular-nums">{tx(`${jobs.length} de ${total}`, `${jobs.length} of ${total}`)}</span></div>}
    </>
  )
}

// The board brings the code for dragging, so a phone, which shows the list, never loads it.
const Board = late(() => import('../ui/Board').then((m) => m.Board)) as unknown as typeof BoardOf
const WIDE = matchMedia('(min-width: 64rem)')
const useWide = () => useSyncExternalStore((again) => { WIDE.addEventListener('change', again); return () => WIDE.removeEventListener('change', again) }, () => WIDE.matches)

/** The page before this one, so a job goes back to the few that it was chosen from. */
let before = ''
addEventListener('hashchange', (e) => { before = new URL(e.oldURL).hash.slice(1) })
/** The reason of a filtered Jobs, or null when it is not one. */
const reasonOf = (only: string | undefined): Only | null => [...GROUPS, 'noDate' as const].find((r) => r === only) ?? null
export const cameFrom = () => reasonOf(before.match(/^jobs-(\w+)$/)?.[1])

/** What a grouped line of Today opens: only those jobs. One that was fixed leaves the list. */
function SomeJobs({ only }: { only: Only }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const names = useLabels().only
  const ids = jobsOf(view, today, only), jobs = view.orders.filter((o) => ids.includes(o.id)).sort(byNeed)
  return (
    <>
      <Bar title={<Base asChild variant="ghost" className="-ml-3 text-soft"><BackLink to="jobs"><ArrowLeftIcon aria-hidden="true" />{tx('Todos los trabajos', 'All jobs')}</BackLink></Base>} />
      <div className="max-w-3xl px-4 py-6 md:px-6">
        <h1 className="mb-4">{names[only]} <span className="font-normal text-soft tabular-nums">{jobs.length || ''}</span></h1>
        <Grow>{jobs.length ? <Rows>{jobs.map((o) => <JobRow key={o.id} job={o} />)}</Rows> : <Quiet>{tx('Ya no queda ninguno.', 'None left.')}</Quiet>}</Grow>
      </div>
    </>
  )
}

/** `only` is what comes after "jobs-" in the address. */
export function Jobs({ only }: { only?: string }) {
  const { view } = useStore(), some = reasonOf(only)
  return some && mayOpen(view.me, some) ? <SomeJobs only={some} /> : <AllJobs />
}

export const remembered = () => { try { return localStorage.getItem('jobs') === 'list' } catch { return false } }
function AllJobs() {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { phase } = useLabels()
  const { move, ask } = useMove()
  const all = runs(view.me), mayAdd = may(view.me, 'addOrder')
  const [words, setWords] = useKept('words', '')
  const [who, setWho] = useKept('who', '')
  const [list, setList] = useState(remembered)
  const board = useWide() && !list
  const [adding, setAdding] = useState(false)
  const [old, setOld] = useKept('old', false)
  const closedAt = useRef<HTMLHeadingElement>(null)
  const filtered = !!words.trim() || !!who
  const matches = current(view, view.orders).filter((o) => (!who || o.crew.includes(who)) && hasWords(words, [o.number, o.title, view.places.find((p) => p.id === o.place)?.name]))
  const on = useGoing(), phaseNow = (o: CrewOrder) => on.get(o.id) ?? phaseOf(o)
  const at = (p: Phase) => matches.filter((o) => phaseNow(o) === p).sort((a, b) => (p === 'done' || p === 'cancelled' ? (b.closed ?? today).localeCompare(a.closed ?? today) : byNeed(a, b)))
  // A finished job stays on the board for 30 days, and until it is paid. The list has all of them.
  const recent = (o: CrewOrder) => !o.closed || Date.parse(today) - Date.parse(o.closed) < 30 * 86400_000 || (!!view.owner && !['paid', 'part', 'none'].includes(billingOf(view.owner, view.owner.orders.find((x) => x.id === o.id)!, today)))
  const empty: Record<Phase, string> = { quote: tx('Ningún estimado por hacer.', 'No estimates to make.'), todo: tx('Nada por empezar.', 'Nothing left to start.'), working: tx('Arrastra aquí un trabajo cuando empiece.', 'Drag a job here when work starts.'), review: tx('Nada por revisar.', 'Nothing to check.'), done: tx('Nada en los últimos 30 días.', 'Nothing in the last 30 days.'), cancelled: '' }
  /** Somebody turned from one to the other here. */
  const [turned, setTurned] = useState(false)
  const choose = (v: 'board' | 'list') => { setTurned(true); setList(v === 'list'); try { localStorage.setItem('jobs', v) } catch { /* private mode */ } }
  const filter = useRef<HTMLInputElement>(null)
  // The button goes away with the filter. On a phone the field would open its keyboard.
  const clear = () => { setWords(''); setWho(''); if (matchMedia('(pointer: fine)').matches) filter.current?.focus({ preventScroll: true }) }
  // Older jobs come when somebody opens them, and a filter by words always looks in them too.
  const some = view.older?.jobs ?? 0, [past, setPast] = useKept('past', false), typed = useTyped(words), said = wordsOf(typed)
  const older = useOlder((old && past && !words && !board) || said.length ? { ...(said.length && { words: said, names: true }), ...(who && { who }) } : null)
  const looking = some > 0 && !!words.trim() && (typed !== words || older.waits)
  const jobsOf = (n: number) => `${n} ${n === 1 ? tx('trabajo', 'job') : tx('trabajos', 'jobs')}`, olderOf = (n: number, alone?: boolean) => (n === 1 ? tx(alone ? '1 trabajo anterior' : '1 anterior', alone ? '1 older job' : '1 older one') : tx(`${n} ${alone ? 'trabajos ' : ''}anteriores`, `${n} older ${alone ? 'jobs' : 'ones'}`))
  const found = looking ? `${matches.length ? `${jobsOf(matches.length)}. ` : ''}${tx('Buscando en los anteriores', 'Looking in older jobs')}` : older.total ? (matches.length ? `${jobsOf(matches.length)} ${tx('y', 'and')} ${olderOf(older.total)}` : olderOf(older.total, true)) : some && !older.list ? `${jobsOf(matches.length)}${tx(', sin contar los anteriores', ', not counting older ones')}` : matches.length ? jobsOf(matches.length) : tx('Ningún trabajo coincide.', 'No job matches.')
  const nothing = !view.orders.length && !some
  // The crew cannot do anything yet with a job that waits for its approval, so it comes last for them, as on Today.
  const groups = (all ? PHASES : [...PHASES].sort((a, b) => Number(a === 'quote') - Number(b === 'quote'))).map((p) => ({ p, jobs: at(p) })).filter((g) => g.jobs.length)
  const closed = (p: Phase) => p === 'done' || p === 'cancelled'
  const seeOld = () => { setTurned(true); setList(true); setOld(true); setPast(true) }
  // Only when somebody asks for them, and not when the page opens with them.
  const showed = useRef(old)
  useEffect(() => { if (old && !showed.current) { closedAt.current?.focus({ preventScroll: true }); settled(() => closedAt.current && bring(closedAt.current.parentElement!)) } showed.current = old }, [old])
  const workers = all ? view.people.filter((p) => view.older?.who.includes(p.id) || view.orders.some((o) => o.crew.includes(p.id))) : []
  return (
    <div data-page className="flex min-h-full flex-col">
      <Bar title={<h1>{all ? tx('Trabajos', 'Jobs') : tx('Mis trabajos', 'My jobs')}</h1>}>
        <div className="hidden lg:block"><Tabs label={tx('Vista', 'View')} value={list ? 'list' : 'board'} onChange={choose} items={[{ value: 'board', label: tx('Tablero', 'Board') }, { value: 'list', label: tx('Lista', 'List') }]} /></div>
        {mayAdd && <NewButton onJob={() => setAdding(true)} />}
      </Bar>
      {!nothing && <div className="flex flex-wrap items-center gap-x-2 px-4 pt-4 md:px-6">
        <label className="w-full sm:w-72"><span className="mb-1.5 block text-sm font-medium min-[19rem]:sr-only">{tx('Filtrar por trabajo o cliente', 'Filter by job or customer')}</span><span className="relative block"><FunnelSimpleIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-soft" /><Input ref={filter} type="search" className="pl-9 placeholder-shown:pr-1 max-[19rem]:placeholder:text-transparent" placeholder={tx('Filtrar por trabajo o cliente', 'Filter by job or customer')} value={words} onChange={(e) => setWords(e.target.value)} /></span></label>
        {workers.length > 1 && <fieldset className="max-sm:-ml-2 max-lg:mt-2"><legend className="sr-only">{tx('Persona', 'Person')}</legend><div className="flex flex-wrap items-center gap-1">{workers.map((p) => <button key={p.id} type="button" aria-pressed={who === p.id} aria-label={p.name} onClick={() => setWho(who === p.id ? '' : p.id)} className="flex h-9 items-center gap-1.5 rounded-md px-2 text-sm aria-pressed:bg-brand-wash aria-pressed:outline-2 aria-pressed:-outline-offset-2 aria-pressed:outline-brand hover:bg-muted focus-visible:outline-offset-2 pointer-coarse:h-11"><Face id={p.id} />{p.name.split(' ')[0]}</button>)}</div></fieldset>}
        {/* On a wide screen it goes beside the filter. On a narrow one it opens its own line. */}
        <div className="max-lg:w-full"><Grow className="max-lg:pt-2">{filtered && <div className="flex flex-wrap items-center gap-x-2"><p role="status" className="text-sm text-soft">{found}</p><Button look="quiet" size="sm" onClick={clear}>{tx('Quitar filtro', 'Clear filter')}</Button></div>}</Grow></div>
      </div>}
      {nothing ? (
        <div className="grid grow place-content-center justify-items-center gap-4 px-6 py-20 text-center"><PhaseMark phase="working" className="size-12 text-brand" /><div><h2 className="text-base">{mayAdd ? tx('Crea tu primer trabajo', 'Create your first job') : tx('Todavía no tienes trabajos', 'You have no jobs yet')}</h2><p className="mt-1 max-w-sm text-soft">{mayAdd ? tx('Escribe qué hay que hacer y dónde. Lo demás puede esperar.', 'Write what needs doing and where. The rest can wait.') : tx('Aparecen aquí cuando te asignan a uno.', 'They show up here when you’re assigned to one.')}</p></div>{mayAdd && <Button look="main" icon="plus" onClick={() => setAdding(true)}>{tx('Trabajo nuevo', 'New job')}</Button>}</div>
      ) : (
        <>
          {board ? <div key="board" className={cn('flex min-h-0 grow flex-col', turned && 'arrive')}><Late wait={WaitBoard}><Board label={tx('Trabajos por estado', 'Jobs by status')} onMove={(id, to) => move(id, to as Phase)} onOpen={(id) => { location.hash = `job-${id}` }} columns={PHASES.slice(0, 5).map((p) => ({ id: p, name: phase[p], mark: <PhaseMark phase={p} />, empty: filtered ? '' : empty[p], locked: p === 'quote' || (p === 'done' && !all), cards: at(p).filter(recent).map((job) => ({ id: job.id, name: job.title, job })), foot: p === 'done' && (some > 0 || !at(p).every(recent)) && <Button look="quiet" size="sm" className="self-start" onClick={seeOld}>{tx('Ver los anteriores', 'See older jobs')}<ArrowRightIcon aria-hidden="true" /></Button> }))} draw={(c) => <JobCard job={c.job} />} /></Late></div>
          : <div key="list" className={cn('px-4 pt-5 pb-8 md:px-6', turned && 'arrive')}>
            <Flow className="space-y-6">
            {groups.filter((g) => old || words || !closed(g.p)).map(({ p, jobs }) => <section key={p}><h2 ref={p === groups.find((g) => closed(g.p))?.p ? closedAt : undefined} tabIndex={-1} className="mb-2 flex items-center gap-2 text-sm outline-none"><PhaseMark phase={p} />{phase[p]}<span className="font-normal text-soft tabular-nums">{jobs.length}</span></h2><Rows>{jobs.map((o) => <JobRow key={o.id} job={o} status={false} />)}</Rows></section>)}
            {some > 0 && (words ? looking || older.total > 0 || older.failure : old) && <section key="older"><h2 ref={groups.some((g) => closed(g.p)) ? undefined : closedAt} tabIndex={-1} className="flex items-center gap-2 text-sm outline-none">{tx('Trabajos anteriores', 'Older jobs')}<span className="font-normal text-soft tabular-nums">{words || who ? older.total || '' : some}</span></h2><p className="mb-2 text-xs text-soft">{view.owner ? tx(`Se cerraron hace más de ${RECENT} días y no les falta nada.`, `Closed more than ${RECENT} days ago, with nothing left to do.`) : tx(`Se cerraron hace más de ${RECENT} días.`, `Closed more than ${RECENT} days ago.`)}</p><OlderJobs older={older} open={past || !!words} onOpen={() => setPast(true)} /></section>}
            </Flow>
            <Grow className="pt-6">{!old && !words && (some > 0 || groups.some((g) => closed(g.p))) && <Button look="quiet" className="-ml-3 shrink whitespace-normal text-left" onClick={() => setOld(true)}>{all ? tx('Ver terminados y cancelados', 'Show done and cancelled jobs') : tx('Ver los terminados', 'Show done jobs')}<ArrowRightIcon aria-hidden="true" /></Button>}</Grow>
          </div>}
        </>
      )}
      {ask}
      {adding && <JobSheet onClose={() => setAdding(false)} />}
    </div>
  )
}
