import { CalendarBlankIcon, CalendarPlusIcon, CaretDownIcon, CaretRightIcon, CircleNotchIcon, DotsThreeIcon, FileTextIcon, LockSimpleIcon, PauseIcon, PencilSimpleIcon, PlayIcon, PlusIcon, ProhibitIcon, TrashIcon, type Icon } from '@phosphor-icons/react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type ReactNode } from 'react'
import { Button as Base } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { MAX, may } from '../../domain/actions'
import { clashesOf, nextStep, type Step } from '../../domain/attention'
import { approvedOf, liveOf, pendingOf } from '../../domain/money'
import { linkOf, paperOf } from '../../domain/paper'
import { runs, type CrewOrder, type SeenPlace, type Task, type Visit } from '../../domain/types'
import { alone, held as isHeld, isOpen, lateBy, phaseOf, tasksOf, visitsOf, waiting } from '../../domain/work'
import { useLabels } from '../../labels'
import { useLang } from '../../lang'
import { cn } from '../../lib/utils'
import { CloseSheet } from '../../sheets/CloseSheet'
import { EstimateSheet } from '../../sheets/EstimateSheet'
import { useStanding } from '../../sheets/Finished'
import { InvoiceSheet } from '../../sheets/InvoiceSheet'
import { CrewSheet, JobSheet } from '../../sheets/JobSheet'
import { PlanSheet, ReportSheet } from '../../sheets/VisitSheets'
import { newId, useStore } from '../../store'
import { Bar, Face, MapLink, Names, Part, PhoneLink, Rows, useAct, useSay, useSoon } from '../../ui/bits'
import { bring, Grow, useSettle } from '../../ui/flow'
import { Icon as Named } from '../../ui/Icon'
import { Ask, Button, Field, Sheet, useSave } from '../../ui/kit'
import { PhaseMark, TaskCount } from '../../ui/Mark'
import { BackLink } from '../../ui/place'
import { TryAgain, useOlderJob } from '../../ui/Older'
import { ShareButton } from '../../ui/Share'
import { WaitJob } from '../../ui/Waiting'
import { along, cameFrom, HoldSheet, MoveMenu, Urgent, useGoing, useMove, useResume } from '../Jobs'
import { CustomerSheet } from '../Customers'
import { Activity } from './Activity'
import { DateSheet } from './DateSheet'
import { Files } from './Files'
import { Price } from './Price'
import { Visits } from './Visits'

function DueSheet({ task, onClose }: { task: Task; onClose: () => void }) {
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const [due, setDue] = useState(task.due ?? '')
  const set = async (day: string | null) => { if (await save({ do: 'editTask', id: task.id, set: { due: day } })) onClose() }
  return (
    <Sheet title={tx('Fecha límite de la tarea', 'Task due date')} onClose={onClose} onSubmit={() => set(due)} footer={<>{task.due && <Button look="quiet" className="mr-auto" onClick={() => set(null)}>{tx('Quitar fecha', 'Remove date')}</Button>}<Button look="main" type="submit" busy={busy}>{tx('Guardar fecha', 'Save date')}</Button></>}>
      <Field label={task.what} type="date" required value={due} onChange={(e) => setDue(e.target.value)} />
      {trouble}
    </Sheet>
  )
}

function TaskRow({ task, fixed, lookOnly }: { task: Task; fixed: boolean; lookOnly: boolean }) {
  const { view } = useStore()
  const { tx } = useLang()
  const { taskDay } = useLabels()
  const act = useAct()
  const words = useId()
  const [open, setOpen] = useState<'due' | 'remove' | null>(null)
  const people = alone(view) ? [] : view.people.filter((p) => view.orders.find((o) => o.id === task.job)?.crew.includes(p.id) || p.id === task.who)
  const [checked, saving, check] = useSoon(!!task.done), [whose, giving, give] = useSoon(task.who)
  const who = task.done ? task.doneBy : whose, day = taskDay(task), at = useSettle<HTMLDivElement>(`${task.done} ${task.who} ${task.due}`)
  return (
    <div ref={at} className="flex items-start pr-2 pl-1.5">
      <label className="grid size-10 shrink-0 place-items-center pointer-coarse:size-12"><Checkbox aria-labelledby={words} checked={checked} aria-busy={saving || undefined} disabled={fixed || lookOnly} onCheckedChange={(on) => void check(on === true, () => act({ do: 'setTask', id: task.id, done: on === true }))} /></label>
      <div className="min-w-0 grow py-2.5 pointer-coarse:py-3.5">
        <p id={words} className={cn('text-sm/5', task.done && 'text-soft line-through')}>{task.what}</p>
        {(who || day) && <p aria-busy={giving || undefined} className="aria-busy:opacity-70 text-xs text-soft first-letter:uppercase">{who && <Names ids={[who]} />}{who && day && ', '}{day && <span className={cn(day.bad && 'font-medium text-bad')}>{day.text}</span>}</p>}
      </div>
      {may(view.me, 'editTask') && !fixed && <DropdownMenu>
        <DropdownMenuTrigger asChild><Base variant="ghost" size="icon-sm" className="mt-1 text-soft" aria-label={tx(`Opciones de ${task.what}`, `Options for ${task.what}`)}><DotsThreeIcon weight="bold" /></Base></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          {!task.done && <>
            {people.length > 0 && <><DropdownMenuLabel className="text-xs font-normal text-soft">{tx('Quién la hace', 'Who does it')}</DropdownMenuLabel>
              {people.map((p) => <DropdownMenuCheckboxItem key={p.id} checked={task.who === p.id} onCheckedChange={(on) => void give(on ? p.id : null, () => act({ do: 'editTask', id: task.id, set: { who: on ? p.id : null } }))}>{p.name}</DropdownMenuCheckboxItem>)}
              <DropdownMenuSeparator /></>}
            <DropdownMenuItem onSelect={() => setOpen('due')}><CalendarBlankIcon />{task.due ? tx('Cambiar fecha límite', 'Change due date') : tx('Poner fecha límite', 'Set due date')}</DropdownMenuItem>
          </>}
          <DropdownMenuItem variant="destructive" onSelect={() => setOpen('remove')}><TrashIcon />{tx('Borrar tarea', 'Delete task')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>}
      {open === 'due' && <DueSheet task={task} onClose={() => setOpen(null)} />}
      {open === 'remove' && <Ask title={tx('Borrar la tarea', 'Delete the task')} yes={tx('Borrar tarea', 'Delete task')} action={{ do: 'removeTask', id: task.id }} onClose={() => setOpen(null)}>{task.what}</Ask>}
    </div>
  )
}

function Tasks({ job, fixed }: { job: CrewOrder; fixed: boolean }) {
  const { view } = useStore()
  const { tx } = useLang()
  const act = useAct()
  const [what, setWhat] = useState('')
  const [id, setId] = useState(newId)
  const tasks = tasksOf(view, job.id), mayAdd = may(view.me, 'addTask')
  const [busy, setBusy] = useState(false)
  const add = async () => {
    if (!what.trim() || busy) return
    setBusy(true)
    if (await act({ do: 'addTask', id, job: job.id, what: what.trim() })) { setWhat(''); setId(newId()) }
    setBusy(false)
  }
  if (!tasks.length && (!mayAdd || fixed)) return null
  return (
    <Part title={tx('Tareas', 'Tasks')} action={tasks.length > 0 && <span className="text-xs text-soft"><TaskCount done={tasks.filter((t) => t.done).length} total={tasks.length} /></span>}>
      <Rows>
        {tasks.map((t) => <TaskRow key={t.id} task={t} fixed={fixed} lookOnly={waiting(job)} />)}
        {mayAdd && !fixed && <form className="flex items-center gap-3 pr-2 pl-4 max-[19rem]:pr-1 max-[19rem]:pl-3 -outline-offset-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-brand" onSubmit={(e) => { e.preventDefault(); void add() }}><PlusIcon aria-hidden="true" className="size-[1.125rem] shrink-0 text-soft max-[19rem]:hidden" /><input aria-label={tx('Tarea nueva', 'New task')} placeholder={tx('Añadir una tarea', 'Add a task')} maxLength={MAX.task} value={what} readOnly={busy} onChange={(e) => setWhat(e.target.value)} className="h-11 min-w-0 grow bg-transparent text-base outline-none placeholder:text-soft max-[19rem]:text-sm md:text-sm" />{what.trim() && <Button size="sm" type="submit" className="arrive" busy={busy}>{tx('Añadir', 'Add')}</Button>}</form>}
      </Rows>
    </Part>
  )
}

/** The work is not right yet: what is missing becomes a task, and the job goes back to be worked on. */
function BackSheet({ job, onClose }: { job: CrewOrder; onClose: () => void }) {
  const { today } = useStore()
  const { tx } = useLang()
  const { words } = useLabels()
  const { save, busy, trouble } = useSave()
  const say = useSay()
  const [id] = useState(newId)
  const [what, setWhat] = useState('')
  const submit = async () => {
    if (!await save({ do: 'addTask', id, job: job.id, what: what.trim() }, { do: 'moveOrder', id: job.id, to: 'working', day: today })) return
    onClose()
    say(tx('Tarea añadida. El trabajo está otra vez en proceso.', 'Task added. The job is in progress again.'), [{ do: 'moveOrder', id: job.id, to: 'review', day: today, from: 'working' }, { do: 'removeTask', id }])
  }
  return (
    <Sheet title={words.step({ do: 'back' })} onClose={onClose} onSubmit={submit} footer={<Button look="main" type="submit" busy={busy}>{tx('Añadir tarea y seguir', 'Add task and continue')}</Button>}>
      <Field label={tx('¿Qué falta?', 'What is missing?')} required missing={tx('Escribe qué falta.', 'Write what is missing.')} maxLength={MAX.task} value={what} onChange={(e) => setWhat(e.target.value)} hint={tx('Se añade a las tareas, y el trabajo vuelve a estar en proceso.', 'It is added to the tasks, and the job goes back to in progress.')} />
      {trouble}
    </Sheet>
  )
}

/** A fact of the job. With `end`, the button inside covers the whole row and `end` is its picture. When `of` changes, the row says so. Without room for its words beside the name, they go under it. */
function Row({ name, end: End, of, busy, children }: { name: ReactNode; end?: Icon | false; of?: unknown; /** Its change is being saved. */ busy?: boolean; children: ReactNode }) {
  const at = useSettle<HTMLDivElement>(of)
  return (
    <div ref={at} aria-busy={busy || undefined} className={cn('relative flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-2.5 text-sm pointer-coarse:py-3', End && 'hover:bg-muted/60')}><dt className="w-20 shrink-0 text-soft">{name}</dt><dd className="min-w-0 flex-[1_1_min(8rem,calc(100%-1.75rem))]"><Grow>{children}</Grow></dd>{busy ? <CircleNotchIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 animate-spin text-soft" /> : End && <End aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-soft" />}</div>
  )
}
/** On a button inside a row: the row is what a finger presses. */
const WHOLE = 'text-left outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-brand'

/** The date, how late it is and what goes with it. */
function DateOf({ job, onChange }: { job: CrewOrder; onChange: (() => void) | false }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { words } = useLabels()
  const date = words.dueOf(job), days = lateBy(view, job, today), late = days > 0 && job.stage === 'open' ? words.late(days) : ''
  const said = words.notesOf(job).date ?? (late && !runs(view.me) ? { text: late, bad: true } : null)
  // Red is only for how late it is, as on Today.
  const red = !said?.bad ? '' : late && said.text.startsWith(late) ? late : said.text
  const why = runs(view.me) ? date?.first : words.movedLine(job)
  const text = date?.day ?? tx('Sin fecha', 'No date')
  const pause = runs(view.me) ? words.wasHeld(job) : null
  return (
    <Row name={waiting(job) ? tx('Fecha', 'Date') : tx('Fecha límite', 'Due date')} end={onChange && PencilSimpleIcon} of={job.due}>
      {onChange ? <button type="button" className={cn(WHOLE, 'font-medium')} aria-label={`${date?.text ?? text}. ${date ? tx('Cambiar la fecha', 'Change the date') : tx('Poner la fecha', 'Set the date')}`} onClick={onChange}>{text}</button> : <span className={date ? 'font-medium' : 'text-soft'}>{text}</span>}
      {said && <p className="mt-0.5">{red && <span className="font-medium text-bad">{red}</span>}{said.text.slice(red.length)}</p>}
      {why && <p className="mt-0.5 text-soft">{why}</p>}
      {pause && <p className="mt-0.5 text-soft">{pause}</p>}
    </Row>
  )
}

/** The price with its tax, what was paid and what is left. It opens the paper that it is about. Only an owner has it, and there is no row before a price. */
function PriceOf({ id, onOpen }: { id: string; onOpen: (paper: { estimate: string } | { invoice: string }) => void }) {
  const { view } = useStore()
  const { tx } = useLang()
  const { short } = useLabels()
  const price = useStanding().price(view.owner!.orders.find((o) => o.id === id)!)
  if (!price) return null
  return (
    <Row end={CaretRightIcon} of={`${price.amount} ${price.waits} ${price.under}`} name={<span className="flex items-center gap-1.5">{tx('Precio', 'Price')}<LockSimpleIcon aria-label={tx('Solo los dueños lo ven', 'Only owners see this')} className="size-3.5" /></span>}>
      <button type="button" className={cn(WHOLE, 'tabular-nums')} onClick={() => onOpen(price.opens)}><span className="font-medium">{price.amount}</span>{price.waits && tx(', sin respuesta', ', no answer yet')}</button>
      {price.under && <p className="mt-0.5 tabular-nums">{price.under}</p>}
      {price.late && <p className="mt-0.5 font-medium text-bad">{tx(`Venció el ${short(price.late)}`, `Was due ${short(price.late)}`)}</p>}
    </Row>
  )
}

/** Who it is for and how to reach them. Each line does one thing. */
function Customer({ place }: { place: SeenPlace }) {
  const { tx } = useLang()
  const [open, setOpen] = useState(false)
  const line = 'flex min-h-0 gap-3 px-4 py-2.5 text-sm -outline-offset-2 hover:bg-muted/60 hover:no-underline pointer-coarse:py-3'
  return (
    <Part title={tx('Cliente', 'Customer')}>
      <Rows>
        <button type="button" onClick={() => setOpen(true)} className={cn(line, 'w-full items-center text-left')}><span className="min-w-0 flex-1"><span className="block font-medium">{place.name}</span>{place.contact && <span className="block text-soft">{place.contact}</span>}</span><CaretRightIcon aria-hidden="true" className="size-4 shrink-0 text-soft" /></button>
        {place.phone && <PhoneLink place={place} className={line} />}
        {(place.address || place.town) && <MapLink place={place} className={line} />}
      </Rows>
      {open && <CustomerSheet id={place.id} onClose={() => setOpen(false)} />}
    </Part>
  )
}

/** The main button can turn into another one, or go away with its last step. The keyboard stays on it, or goes to the title. */
function useStays() {
  const at = useRef<HTMLSpanElement>(null), last = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (!last.current || last.current.isConnected) return
    last.current = null
    if (document.activeElement !== document.body) return
    const next = at.current?.querySelector<HTMLElement>('button:last-of-type') ?? document.querySelector<HTMLElement>('#main h1')
    if (next?.matches('h1')) next.tabIndex = -1
    next?.focus({ preventScroll: true })
  })
  return { ref: at, onFocus: (e: FocusEvent<HTMLElement>) => { last.current = e.target } }
}

/** The report stays open with its words when the job goes away or its visit is deleted meanwhile. */
export function JobPage({ id, paper }: { id: string; /** An estimate or an invoice to open at once, or a comment to go to. */ paper?: string }) {
  const [report, setReport] = useState<{ visit?: Visit } | null>(null)
  return <><Page id={id} paper={paper} onReport={(visit) => setReport({ visit })} />{report && <ReportSheet job={id} visit={report.visit} onClose={() => setReport(null)} />}</>
}

function Page({ id, paper, onReport }: { id: string; paper?: string; onReport: (visit?: Visit) => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { phase, short, waitsFor, words, only, checkOn } = useLabels()
  const act = useAct()
  const { move, ask } = useMove()
  const resume = useResume(), going = useGoing().get(id), stays = useStays()
  const [open, setOpen] = useState<'edit' | 'crew' | 'date' | 'plan' | 'cancel' | 'hold' | 'back' | null>(null)
  /** The visit that the main button is about. Without one, `open` starts a new one. */
  const [chosen, setChosen] = useState<Visit | undefined>()
  /** `fields`: at the answers, or with the payment ready to write. */
  const [estimate, setEstimate] = useState<{ id: string; fields?: boolean } | null>(null)
  /** `deposit`: a new one asks for the deposit of this estimate. */
  const [invoice, setInvoice] = useState<{ id: string; fields?: boolean; deposit?: string } | null>(null)
  // Only an owner has papers. For the others that address opens the job. An older job comes a moment later, with its papers.
  const ready = view.orders.some((o) => o.id === id)
  useEffect(() => {
    if (!paper || !ready) return
    // It opens once. Afterwards this is the address of the job, also for Back.
    history.replaceState(history.state, '', `#job-${id}`)
    if (view.notes.some((n) => n.id === paper && n.job === id)) requestAnimationFrame(() => { const line = document.getElementById(`note-${paper}`); if (line) bring(line) })
    if (view.owner?.estimates.some((e) => e.id === paper && e.job === id)) setEstimate({ id: paper })
    if (view.owner?.invoices.some((i) => i.id === paper && i.job === id)) setInvoice({ id: paper })
  }, [paper, ready])
  const [some] = useState(() => (runs(view.me) ? cameFrom() : null))
  const job = view.orders.find((o) => o.id === id), older = useOlderJob(id, !job)
  const all = runs(view.me), one = alone(view)
  const back = <Base asChild variant="ghost" className="-ml-3 text-soft"><BackLink to={some ? `jobs-${some}` : 'jobs'}><Named name="back" />{some ? only[some] : all ? tx('Trabajos', 'Jobs') : tx('Mis trabajos', 'My jobs')}</BackLink></Base>
  if (!job && older) return older === 'wait' ? <WaitJob says={tx('Abriendo el trabajo', 'Opening the job')} /> : <><Bar title={back} /><div className="px-4 py-6 md:px-6"><TryAgain {...older} /></div></>
  if (!job) return <><Bar title={back} /><div className="mx-auto max-w-md px-6 py-20 text-center"><h1>{tx('Este trabajo no está aquí', 'This job isn’t here')}</h1><p className="mt-2 text-soft">{tx('Lo cancelaron, o ya no estás en el equipo.', 'Someone cancelled it, or you’re no longer on its crew.')}</p></div></>
  const place = view.places.find((p) => p.id === job.place)!
  const now = phaseOf(job)
  const fixed = !isOpen(job), waits = waiting(job), held = isHeld(job) && !fixed && !waits
  const owner = view.owner
  const full = owner?.orders.find((o) => o.id === id)
  const pending = owner && pendingOf(owner, id, today), live = !!owner && liveOf(owner, id).length > 0
  // While today's visit has no report, a report is the one of that visit.
  const here = visitsOf(view, id).reverse().find((v) => v.report === null && v.day === today && (all || v.people.includes(view.me.id)))
  const close = () => { setOpen(null); setChosen(undefined) }
  const visitOf = (visit: string | null) => view.visits.find((v) => v.id === visit)
  const start = () => move(id, 'working')
  // One main button: the next thing this person does with this job, and what fixes the sentence under its status or its date.
  const next = nextStep(view, job, today), step = next?.step
  const go = (s: Step): unknown => {
    switch (s.do) {
      case 'report': return onReport(visitOf(s.visit) ?? here)
      case 'plan': setChosen(visitOf(s.visit)); return setOpen('plan')
      case 'assign': return setOpen('crew')
      case 'resume': return resume(job)
      case 'start': return start()
      case 'review': case 'done': return move(id, s.do)
      case 'reprice': return setEstimate({ id: s.paper ?? newId() })
      case 'deposit': return setInvoice({ id: s.paper ?? newId(), deposit: s.estimate })
      case 'share': return s.kind === 'estimate' ? setEstimate({ id: s.paper }) : setInvoice({ id: s.paper })
      case 'estimate': case 'answer': return setEstimate({ id: s.paper ?? newId(), fields: s.do === 'answer' })
      case 'invoice': case 'payment': return setInvoice({ id: s.paper ?? newId(), fields: s.do === 'payment' })
    }
  }
  const sharing = owner && step?.do === 'share' ? { link: linkOf(owner, step.paper), paper: paperOf(owner, { [step.kind]: step.paper }, today) } : null
  // It goes where its button is: up here when the main one fixes it, and otherwise with its visit. The main one looks at the next seven days, and each visit at any day.
  const clash = fixed ? undefined : clashesOf(view, id, today)[0], twice = clash && step?.do === 'plan' && step.visit && clash.visits.includes(step.visit) ? { ...clash, visit: step.visit } : undefined
  const also = () => (next?.also === 'back' ? setOpen('back') : start())
  const reporting = step?.do === 'report', planning = step?.do === 'plan'
  // On hold it can move and still wait.
  const state = held && going !== now ? <><PauseIcon aria-hidden="true" weight="fill" className="text-working" />{tx('En pausa', 'On hold')}</> : <><PhaseMark phase={going ?? now} />{phase[going ?? now]}</>
  const moves = !waits && now !== 'cancelled' && !(now === 'done' && !all)
  const status = moves ? <MoveMenu job={job} align="start"><button type="button" className={cn(WHOLE, 'inline-flex items-center gap-1.5 font-medium')}>{state}</button></MoveMenu> : <span className="flex items-center gap-1.5 font-medium">{state}</span>
  const note = words.notesOf(job).status
  const reopens = owner ? fixed : all && now === 'done'
  return (
    <>
      <Bar title={back}>
        {!fixed && !planning && !reporting && <Button icon="camera" onClick={() => onReport(here)} className="max-sm:hidden">{tx('Informe', 'Report')}</Button>}
        {/* With large text the words of the main button take two lines, and the other one stays beside it. */}
        <div className="flex min-w-0 items-center gap-2 max-[19rem]:[&_button[data-variant=default]]:h-auto max-[19rem]:[&_button[data-variant=default]]:shrink max-[19rem]:[&_button[data-variant=default]]:whitespace-normal"><span {...stays} className="contents">{next?.also && <Button className="max-sm:hidden" onClick={also}>{words.step({ do: next.also })}</Button>}
        {sharing?.link && sharing.paper ? <ShareButton full look="main" link={sharing.link} paper={sharing.paper} /> : step && <Button look="main" onClick={() => go(step) as void}>{words.step(step)}</Button>}</span>
        {(owner || reopens || (!fixed && (all || !waits))) && <DropdownMenu>
          <DropdownMenuTrigger asChild><Base variant="ghost" size="icon" className="shrink-0" aria-label={tx('Más opciones', 'More options')}><DotsThreeIcon weight="bold" className="size-5" /></Base></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52">
            {next?.also && <DropdownMenuItem className="sm:hidden" onSelect={() => void also()}>{next.also === 'back' ? <PlusIcon /> : <PlayIcon />}{words.step({ do: next.also })}</DropdownMenuItem>}
            {all && !fixed && <DropdownMenuItem onSelect={() => setOpen('edit')}><PencilSimpleIcon />{tx('Editar', 'Edit')}</DropdownMenuItem>}
            {all && !fixed && <DropdownMenuItem onSelect={() => setOpen('plan')}><CalendarPlusIcon />{tx('Planear visita', 'Plan a visit')}</DropdownMenuItem>}
            {!fixed && !waits && <DropdownMenuItem onSelect={() => setOpen('hold')}><PauseIcon />{held ? tx('Cambiar la pausa', 'Change the hold') : tx('Poner en pausa', 'Put on hold')}</DropdownMenuItem>}
            {owner && waits && <DropdownMenuItem onSelect={() => void along(id, 'todo', () => act({ do: 'startOrder', id, day: today }, { said: tx(`Estado: ${phase.todo}`, `Status: ${phase.todo}`), undo: { do: 'holdOrder', id } }))}><PlayIcon />{tx('Empezar sin aprobación', 'Start without approval')}</DropdownMenuItem>}
            {owner && now === 'todo' && approvedOf(owner, id) === null && <DropdownMenuItem onSelect={() => void along(id, 'quote', () => act({ do: 'holdOrder', id }, tx(`Estado: ${phase.quote}`, `Status: ${phase.quote}`)))}><FileTextIcon />{tx('Hacer un estimado primero', 'Make an estimate first')}</DropdownMenuItem>}
            {reopens && <DropdownMenuItem onSelect={() => void move(id, now === 'cancelled' ? 'todo' : 'working')}><PlayIcon />{tx('Abrir otra vez', 'Reopen')}</DropdownMenuItem>}
            {owner && !fixed && <><DropdownMenuSeparator /><DropdownMenuItem variant="destructive" onSelect={() => setOpen('cancel')}><ProhibitIcon />{tx('Cancelar trabajo', 'Cancel job')}</DropdownMenuItem></>}
          </DropdownMenuContent>
        </DropdownMenu>}</div>
      </Bar>
      <div className="grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 px-4 py-6 md:px-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:[reading-flow:grid-order]">
        <header className="lg:col-span-2 lg:-order-1">
          {job.number && <p className="mb-1 text-sm text-soft tabular-nums">{tx('Trabajo', 'Job')} {job.number}</p>}
          <h1>{job.title}</h1>
          {waits && !all && <p className="mt-2 text-sm">{tx('Por ahora, solo para ver y medir.', 'For now, only look and measure.')}</p>}
          <Grow className="pt-2 text-sm">{twice && <p>{words.needLine(twice).fact}. {words.needLine(twice).about}</p>}</Grow>
        </header>
        <aside className="space-y-6 lg:order-last lg:space-y-8">
          <section>
            <h2 className="mb-2 flex min-h-9 items-center max-lg:sr-only">{tx('Detalles', 'Details')}</h2>
            <Grow><dl className="divide-y divide-line overflow-clip rounded-lg border border-transparent bg-white shadow-card">
              <Row name={tx('Estado', 'Status')} end={moves && CaretDownIcon} of={`${now} ${held}`} busy={!!going}><span className="flex flex-wrap items-center gap-x-3 gap-y-1">{status}<Urgent job={job} /></span>{held && words.holdOf(job) && <p className="mt-0.5 first-letter:uppercase">{words.holdOf(job)}</p>}{held && job.holdCheck && (job.holdCheck > today || !all) && <p className="mt-0.5 text-soft">{checkOn(job.holdCheck)}</p>}{(note ?? (waits && waitsFor(job))) && <p className="mt-0.5">{note ?? waitsFor(job)}</p>}</Row>
              {job.closed ? <Row name={tx('Cierre', 'Closed')}>{short(job.closed)}</Row> : <DateOf job={job} onChange={may(view.me, 'setDue') && !fixed && (() => setOpen('date'))} />}
              {owner && <PriceOf id={id} onOpen={(p) => ('estimate' in p ? setEstimate({ id: p.estimate }) : setInvoice({ id: p.invoice }))} />}
              {!(one && job.crew.every((c) => c === one)) && <Row name={tx('Equipo', 'Crew')} end={all && !fixed && PencilSimpleIcon} of={job.crew.join()}>
                {job.crew.length ? <ul className="space-y-1.5">{job.crew.map((c) => <li key={c} className="flex items-center gap-2"><Face id={c} className="size-5 max-[19rem]:hidden" /><span className="min-w-0">{view.people.find((p) => p.id === c)?.name}</span></li>)}</ul> : <span className="text-soft">{tx('Sin asignar', 'Unassigned')}</span>}
                {all && !fixed && <button type="button" className="absolute inset-0 -outline-offset-2" aria-label={job.crew.length ? tx('Cambiar el equipo', 'Change the crew') : tx('Asignar a alguien', 'Assign someone')} onClick={() => setOpen('crew')} />}
              </Row>}
            </dl></Grow>
          </section>
          <Customer place={place} />
          {owner && <div className="max-lg:hidden"><Price id={id} onEstimate={(e) => setEstimate({ id: e })} onInvoice={(i, deposit) => setInvoice({ id: i, deposit })} /></div>}
          <div className="max-lg:hidden"><Files job={id} fixed={fixed} /></div>
        </aside>
        <div className="min-w-0 space-y-8">
          {job.about && <p className="max-w-prose whitespace-pre-line">{job.about}</p>}
          {full?.note && <div className="rounded-lg bg-muted px-4 py-3 text-sm"><p className="flex items-center gap-1.5 text-xs text-soft"><LockSimpleIcon aria-hidden="true" className="size-3.5" />{tx('Solo los dueños lo ven', 'Only owners see this')}</p><p className="mt-1 whitespace-pre-line">{full.note}</p></div>}
          <Tasks job={job} fixed={fixed} />
          <Visits job={job} here={here} reporting={reporting} said={twice} onReport={onReport} onPlan={() => setOpen('plan')} />
          {owner && <div className="lg:hidden"><Price id={id} onEstimate={(e) => setEstimate({ id: e })} onInvoice={(i, deposit) => setInvoice({ id: i, deposit })} /></div>}
          <div className="lg:hidden"><Files job={id} fixed={fixed} /></div>
          <Activity key={view.me.id} job={id} />
        </div>
      </div>
      {ask}
      {estimate && <EstimateSheet key={estimate.id} id={estimate.id} job={id} answering={estimate.fields} onClose={() => setEstimate(null)} />}
      {invoice && <InvoiceSheet key={invoice.id} id={invoice.id} job={id} paying={invoice.fields} deposit={invoice.deposit} onClose={() => setInvoice(null)} />}
      {open === 'edit' && <JobSheet order={full ?? job} onClose={close} />}
      {open === 'crew' && <CrewSheet job={job} onClose={close} />}
      {open === 'date' && <DateSheet job={job} onClose={close} />}
      {open === 'plan' && <PlanSheet job={id} visit={chosen} onClose={close} />}
      {open === 'hold' && <HoldSheet job={job} onClose={close} />}
      {open === 'back' && <BackSheet job={job} onClose={close} />}
      {open === 'cancel' && (live ? <CloseSheet job={id} onClose={close} />
        : <Ask title={tx('Cancelar el trabajo', 'Cancel the job')} yes={tx('Cancelar trabajo', 'Cancel job')} action={{ do: 'cancelOrder', id }} onClose={close}>{tx('El equipo deja de verlo. Puedes abrirlo otra vez.', 'The crew stops seeing it. You can reopen it later.')}{pending && tx(' El estimado sin respuesta se retira.', ' This also withdraws the unanswered estimate.')}</Ask>)}
    </>
  )
}
