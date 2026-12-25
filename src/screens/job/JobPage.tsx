import { CalendarBlankIcon, CalendarPlusIcon, CaretDownIcon, CaretRightIcon, CheckIcon, DotsThreeIcon, FileTextIcon, LockSimpleIcon, PauseIcon, PencilSimpleIcon, PlayIcon, PlusIcon, ProhibitIcon, TrashIcon, WarningIcon, type Icon } from '@phosphor-icons/react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Button as Base } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { MAX, may } from '../../domain/actions'
import { clashesOf, nextStep, type Step } from '../../domain/attention'
import { approvedOf, balanceOf, billedOf, estimateState, leftToBill, toBill, totalOf } from '../../domain/money'
import { runs, type CrewOrder, type Place, type Task, type Visit } from '../../domain/types'
import { alone, held as isHeld, isOpen, lateBy, phaseOf, tasksOf, visitsOf, waiting } from '../../domain/work'
import { useLabels, usd } from '../../labels'
import { useLang } from '../../lang'
import { cn } from '../../lib/utils'
import { EstimateSheet } from '../../sheets/EstimateSheet'
import { InvoiceSheet } from '../../sheets/InvoiceSheet'
import { CrewSheet, JobSheet } from '../../sheets/JobSheet'
import { PlanSheet, ReportSheet } from '../../sheets/VisitSheets'
import { newId, useStore } from '../../store'
import { Bar, Face, MapLink, Names, Part, PhoneLink, Rows, useAct, useSay } from '../../ui/bits'
import { Icon as Named } from '../../ui/Icon'
import { Ask, Button, Field, Sheet, useSave } from '../../ui/kit'
import { PhaseMark, TaskCount } from '../../ui/Mark'
import { cameFrom, HoldSheet, MoveMenu, Urgent, useMove, useResume } from '../Jobs'
import { CustomerSheet } from '../Customers'
import { Activity } from './Activity'
import { DateSheet } from './DateSheet'
import { Files } from './Files'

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
  const who = task.done ? task.doneBy : task.who, day = taskDay(task)
  return (
    <div className="flex items-start pr-2 pl-1.5">
      <label className="grid size-10 shrink-0 place-items-center pointer-coarse:size-12"><Checkbox aria-labelledby={words} checked={!!task.done} disabled={fixed || lookOnly} onCheckedChange={(on) => void act({ do: 'setTask', id: task.id, done: on === true })} /></label>
      <div className="min-w-0 grow py-2.5 pointer-coarse:py-3.5">
        <p id={words} className={cn('text-sm/5', task.done && 'text-soft line-through')}>{task.what}</p>
        {(who || day) && <p className="text-xs text-soft first-letter:uppercase">{who && <Names ids={[who]} />}{who && day && ', '}{day && <span className={cn(day.bad && 'font-medium text-bad')}>{day.text}</span>}</p>}
      </div>
      {may(view.me, 'editTask') && !fixed && <DropdownMenu>
        <DropdownMenuTrigger asChild><Base variant="ghost" size="icon-sm" className="mt-1 text-soft" aria-label={tx(`Opciones de ${task.what}`, `Options for ${task.what}`)}><DotsThreeIcon weight="bold" /></Base></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          {!task.done && <>
            {people.length > 0 && <><DropdownMenuLabel className="text-xs font-normal text-soft">{tx('Quién la hace', 'Who does it')}</DropdownMenuLabel>
              {people.map((p) => <DropdownMenuCheckboxItem key={p.id} checked={task.who === p.id} onCheckedChange={(on) => void act({ do: 'editTask', id: task.id, set: { who: on ? p.id : null } })}>{p.name}</DropdownMenuCheckboxItem>)}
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
  const add = async () => { if (what.trim() && await act({ do: 'addTask', id, job: job.id, what: what.trim() })) { setWhat(''); setId(newId()) } }
  if (!tasks.length && !mayAdd) return null
  return (
    <Part title={tx('Tareas', 'Tasks')} action={tasks.length > 0 && <span className="text-xs text-soft"><TaskCount done={tasks.filter((t) => t.done).length} total={tasks.length} /></span>}>
      <Rows>
        {tasks.map((t) => <TaskRow key={t.id} task={t} fixed={fixed} lookOnly={waiting(job)} />)}
        {mayAdd && !fixed && <form className="flex items-center gap-3 pr-2 pl-4 -outline-offset-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-brand" onSubmit={(e) => { e.preventDefault(); void add() }}><PlusIcon aria-hidden="true" className="size-[1.125rem] shrink-0 text-soft" /><input aria-label={tx('Tarea nueva', 'New task')} placeholder={tx('Añadir una tarea', 'Add a task')} maxLength={MAX.task} value={what} onChange={(e) => setWhat(e.target.value)} className="h-11 min-w-0 grow bg-transparent text-base outline-none placeholder:text-soft md:text-sm" />{what.trim() && <Button size="sm" type="submit">{tx('Añadir', 'Add')}</Button>}</form>}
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
    say(tx('Tarea añadida. El trabajo está otra vez en proceso.', 'Task added. The job is in progress again.'), [{ do: 'removeTask', id }, { do: 'moveOrder', id: job.id, to: 'review', day: today }])
  }
  return (
    <Sheet title={words.step({ do: 'back' })} onClose={onClose} onSubmit={submit} footer={<Button look="main" type="submit" busy={busy}>{tx('Añadir tarea y seguir', 'Add task and continue')}</Button>}>
      <Field label={tx('¿Qué falta?', 'What is missing?')} required missing={tx('Escribe qué falta.', 'Write what is missing.')} maxLength={MAX.task} value={what} onChange={(e) => setWhat(e.target.value)} hint={tx('Se añade a las tareas, y el trabajo vuelve a estar en proceso.', 'It is added to the tasks, and the job goes back to in progress.')} />
      {trouble}
    </Sheet>
  )
}

/** What this person still believed about a visit that changed. Opening the job is learning of it, and its line stays until they leave. */
function useChanges(job: string) {
  const { view, send } = useStore()
  const { words } = useLabels()
  const me = view.me.id
  const [knew, setKnew] = useState<Record<string, Visit['was']>>({})
  const told = useRef(new Set<string>())
  useEffect(() => {
    for (const v of view.visits) {
      const key = `${v.id} ${JSON.stringify(v.was[me])}`
      if (v.job !== job || !v.was[me] || told.current.has(key)) continue
      told.current.add(key)
      setKnew((all) => ({ ...all, [v.id]: v.was }))
      void send({ do: 'seeVisit', id: v.id })
    }
  })
  return (v: Visit) => {
    const was = v.was[me] ?? knew[v.id]?.[me]
    return was && v.report === null && (was.off || was.day !== v.day || was.time !== v.time || was.place) ? words.changed({ ...v, was: { [me]: was } }) : null
  }
}

function VisitEntry({ visit, fixed, changed, onReport }: { visit: Visit; fixed: boolean; changed: string | null; onReport: () => void }) {
  const { view, today, photo } = useStore()
  const { tx } = useLang()
  const { full, hour, words } = useLabels()
  const clash = visit.report === null ? clashesOf(view, visit.job, today).find((c) => c.visits.includes(visit.id)) : undefined
  const [open, setOpen] = useState<'plan' | 'remove' | null>(null)
  const [shown, setShown] = useState<string | null>(null)
  const photos = view.photos.filter((p) => p.visit === visit.id)
  const mayWrite = !fixed && visit.day <= today && (view.owner || !visit.by || visit.by === view.me.id)
  const planned = visit.report === null
  const mayPlan = planned && may(view.me, 'planVisit'), mayRemove = !!view.owner || mayPlan
  const close = () => setOpen(null)
  return (
    <div className="px-4 py-3">
      <div className="flex items-start gap-2">
        {!planned && <CheckIcon aria-hidden="true" weight="bold" className="mt-0.5 size-4 shrink-0 text-brand" />}
        <div className="min-w-0 grow">
          <p className="text-sm"><span className={cn('inline-block first-letter:uppercase', planned ? 'font-medium' : 'text-soft')}>{visit.day === today ? tx('Hoy', 'Today') : full(visit.day)}{visit.time && `, ${hour(visit.time)}`}</span>{planned && (fixed ? <span className="ml-2 text-xs text-soft">{tx('Sin informe', 'No report')}</span> : visit.day < today && <span className="ml-2 text-xs font-medium text-bad">{tx('Falta el informe', 'Report missing')}</span>)}</p>
          {visit.people.length > 0 && <p className="text-xs text-soft"><Names ids={visit.people} /></p>}
          {changed && <p className="mt-1 text-sm">{changed}</p>}
          {clash && <p className="mt-1 flex items-start gap-1.5 text-sm"><WarningIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span className="min-w-0">{words.clashAt(clash, visit.id)}</span></p>}
        </div>
        {(mayRemove || (mayWrite && !planned)) && !fixed && <DropdownMenu>
          <DropdownMenuTrigger asChild><Base variant="ghost" size="icon-sm" className="-mt-1 -mr-2 text-soft" aria-label={tx('Opciones de la visita', 'Visit options')}><DotsThreeIcon weight="bold" /></Base></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {mayWrite && <DropdownMenuItem onSelect={onReport}><PencilSimpleIcon />{planned ? tx('Escribir informe', 'Write report') : tx('Corregir informe o añadir fotos', 'Edit report or add photos')}</DropdownMenuItem>}
            {mayPlan && <DropdownMenuItem onSelect={() => setOpen('plan')}><CalendarPlusIcon />{tx('Cambiar visita', 'Change visit')}</DropdownMenuItem>}
            {mayRemove && <DropdownMenuItem variant="destructive" onSelect={() => setOpen('remove')}><TrashIcon />{tx('Borrar visita', 'Delete visit')}</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>
      {visit.report !== null && <p className="mt-2 text-xs font-medium text-soft">{tx('Informe', 'Report')}</p>}
      {(visit.report ?? visit.plan) && <p className={cn('text-sm whitespace-pre-line', planned && 'mt-1')}>{visit.report ?? visit.plan}</p>}
      {!planned && !photos.length && <p className="mt-1 text-xs text-soft">{tx('Sin fotos', 'No photos')}</p>}
      {photos.length > 0 && <div className="mt-3 grid grid-cols-4 gap-2">{photos.map((p, i) => <button key={p.id} type="button" onClick={() => setShown(p.id)}><img src={photo(p.id)} loading="lazy" alt={tx(`Foto ${i + 1} de la visita`, `Visit photo ${i + 1}`)} className="aspect-square w-full rounded-md object-cover outline outline-1 -outline-offset-1 outline-black/10" /></button>)}</div>}
      {(clash || (planned && mayWrite)) && <div className="mt-2.5 flex flex-wrap gap-2">
        {planned && mayWrite && <Button size="sm" onClick={onReport}>{tx('Escribir informe', 'Write report')}</Button>}
        {clash && !fixed && <Button size="sm" onClick={() => setOpen('plan')}>{tx('Cambiar visita', 'Change visit')}</Button>}
      </div>}
      {open === 'plan' && <PlanSheet job={visit.job} visit={visit} onClose={close} />}
      {open === 'remove' && <Ask title={tx('Borrar la visita', 'Delete the visit')} yes={tx('Borrar visita', 'Delete visit')} action={{ do: 'removeVisit', id: visit.id }} onClose={close}>{planned ? tx('El equipo deja de verla. No se puede deshacer.', 'The crew stops seeing it. You can’t undo it.') : tx('También se borran su informe y sus fotos. No se puede deshacer.', 'This also deletes its report and photos. You can’t undo it.')}</Ask>}
      {shown && <Sheet title={tx('Foto', 'Photo')} onClose={() => setShown(null)} footer={<Button onClick={() => setShown(null)}>{tx('Cerrar', 'Close')}</Button>}><img src={photo(shown)} alt={tx('Foto de la visita', 'Visit photo')} className="mx-auto max-h-[70dvh] max-w-full rounded-md" /></Sheet>}
    </div>
  )
}

/** Estimates and invoices of the job, on one card. Only an owner has it. */
function Money({ id, onEstimate, onInvoice }: { id: string; onEstimate: (id: string) => void; onInvoice: (id: string) => void }) {
  const { view } = useStore()
  const { tx } = useLang()
  const { estimateLine, invoiceLine } = useLabels()
  const act = useAct()
  const owner = view.owner!
  const job = owner.orders.find((o) => o.id === id)!
  const estimates = owner.estimates.filter((e) => e.job === id), invoices = owner.invoices.filter((i) => i.job === id)
  const approved = approvedOf(owner, id), billed = billedOf(owner, id)
  const rest = toBill(owner, job) && !invoices.some((i) => !i.sent), none = billed ? tx('Nada más por facturar', 'Nothing more to bill') : tx('Nada por facturar', 'Nothing to bill')
  const settle = (settled: boolean) => act({ do: 'settleOrder', id, settled }, settled ? { said: none, undo: { do: 'settleOrder', id, settled: false } } : {})
  const papers = [
    ...estimates.map((e) => ({ id: e.id, name: e.number ? tx(`Estimado ${e.number}`, `Estimate ${e.number}`) : tx('Estimado', 'Estimate'), text: estimateLine(e), bad: false, left: '', total: totalOf(e), open: () => onEstimate(e.id) })),
    ...invoices.map((i) => {
      const left = balanceOf(owner.payments, i), part = left > 0 && left < totalOf(i)
      return { id: i.id, name: i.number ? tx(`Factura ${i.number}`, `Invoice ${i.number}`) : tx('Factura', 'Invoice'), ...invoiceLine(i), left: part ? tx(`Faltan ${usd(left)}`, `${usd(left)} left`) : '', total: totalOf(i), open: () => onInvoice(i.id) }
    }),
  ]
  return (
    <Part title={<>{tx('Precio y pagos', 'Price and payments')}<LockSimpleIcon aria-label={tx('Solo los dueños lo ven', 'Only owners see this')} className="size-3.5 text-soft" /></>} action={job.stage !== 'cancelled' && (
      <DropdownMenu><DropdownMenuTrigger asChild><Base variant="ghost" size="sm"><PlusIcon />{tx('Añadir', 'Add')}</Base></DropdownMenuTrigger><DropdownMenuContent align="end">{isOpen(job) && <DropdownMenuItem onSelect={() => onEstimate(newId())}>{tx('Estimado', 'Estimate')}</DropdownMenuItem>}<DropdownMenuItem onSelect={() => onInvoice(newId())}>{tx('Factura', 'Invoice')}</DropdownMenuItem></DropdownMenuContent></DropdownMenu>)}>
      {papers.length ? <Rows>{papers.map((p) => (
        <button key={p.id} type="button" onClick={p.open} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left -outline-offset-2 hover:bg-muted/60"><span className="min-w-0"><span className="block truncate text-sm font-medium">{p.name}</span><span className={cn('block text-xs', p.bad ? 'font-medium text-bad' : 'text-soft')}>{p.text}</span></span><span className="shrink-0 text-right text-sm font-medium tabular-nums">{usd(p.total)}{p.left && <span className="block text-xs font-normal text-soft">{p.left}</span>}</span></button>
      ))}</Rows> : <p className="text-sm text-soft">{job.limit !== null ? tx(`Precio sugerido: ${usd(job.limit)}`, `Suggested price: ${usd(job.limit)}`) : tx('Todavía no hay estimado ni factura.', 'No estimate or invoice yet.')}</p>}
      {approved !== null && <p className="mt-2 px-1 text-xs text-soft tabular-nums">{tx(`Facturado ${usd(billed)} de ${usd(approved)} aprobados, sin impuestos`, `${usd(billed)} billed of ${usd(approved)} approved, before tax`)}{rest && billed > 0 && tx(`. Quedan ${usd(leftToBill(owner, id)!)}`, `. ${usd(leftToBill(owner, id)!)} left`)}</p>}
      {/* At the other side, so the second press of a double tap does not take it back. */}
      {job.settled && <div className={cn('mt-1 flex min-h-9 flex-wrap items-center justify-between gap-x-3 text-xs text-soft', papers.length > 0 && 'pl-1')}>{none}{toBill(owner, { ...job, settled: null }) && <Button look="quiet" size="sm" className="ml-auto" onClick={() => settle(false)}>{tx('Falta algo por facturar', 'There’s more to bill')}</Button>}</div>}
      {rest && <Button look="quiet" size="sm" className="mt-1 -ml-2" onClick={() => settle(true)}>{billed ? tx('No facturar el resto', 'Don’t bill the rest') : tx('No facturar este trabajo', 'Don’t bill this job')}</Button>}
    </Part>
  )
}

/** A fact of the job. With `end`, the button inside covers the whole row and `end` is its picture. */
const Row = ({ name, end: End, children }: { name: string; end?: Icon | false; children: ReactNode }) => (
  <div className={cn('relative flex items-start gap-3 px-4 py-2.5 text-sm pointer-coarse:py-3', End && 'hover:bg-muted/60')}><dt className="w-20 shrink-0 text-soft">{name}</dt><dd className="min-w-0 flex-1">{children}</dd>{End && <End aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-soft" />}</div>
)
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
    <Row name={waiting(job) ? tx('Fecha', 'Date') : tx('Fecha límite', 'Due date')} end={onChange && PencilSimpleIcon}>
      {onChange ? <button type="button" className={cn(WHOLE, 'font-medium')} aria-label={`${date?.text ?? text}. ${date ? tx('Cambiar la fecha', 'Change the date') : tx('Poner la fecha', 'Set the date')}`} onClick={onChange}>{text}</button> : <span className={date ? 'font-medium' : 'text-soft'}>{text}</span>}
      {said && <p className="mt-0.5">{red && <span className="font-medium text-bad">{red}</span>}{said.text.slice(red.length)}</p>}
      {why && <p className="mt-0.5 text-soft">{why}</p>}
      {pause && <p className="mt-0.5 text-soft">{pause}</p>}
    </Row>
  )
}

/** Who it is for and how to reach them. Each line does one thing. */
function Customer({ place }: { place: Place }) {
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

/** The report stays open with its words when the job goes away or its visit is deleted meanwhile. */
export function JobPage({ id }: { id: string }) {
  const [report, setReport] = useState<{ visit?: Visit } | null>(null)
  return <><Page id={id} onReport={(visit) => setReport({ visit })} />{report && <ReportSheet job={id} visit={report.visit} onClose={() => setReport(null)} />}</>
}

function Page({ id, onReport }: { id: string; onReport: (visit?: Visit) => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { phase, short, waitsFor, words, only, checkOn } = useLabels()
  const act = useAct()
  const { move, ask } = useMove()
  const resume = useResume()
  const changed = useChanges(id)
  const [open, setOpen] = useState<'edit' | 'crew' | 'date' | 'plan' | 'cancel' | 'hold' | 'back' | null>(null)
  /** The visit that the main button is about. Without one, `open` starts a new one. */
  const [chosen, setChosen] = useState<Visit | undefined>()
  /** `fields`: with the answer or the payment ready to write. */
  const [estimate, setEstimate] = useState<{ id: string; fields?: boolean } | null>(null)
  const [invoice, setInvoice] = useState<{ id: string; fields?: boolean } | null>(null)
  const [some] = useState(() => (runs(view.me) ? cameFrom() : null))
  const job = view.orders.find((o) => o.id === id)
  const all = runs(view.me), one = alone(view)
  const back = <Base asChild variant="ghost" className="-ml-3 text-soft"><a href={some ? `#jobs-${some}` : '#jobs'}><Named name="back" />{some ? only[some] : all ? tx('Trabajos', 'Jobs') : tx('Mis trabajos', 'My jobs')}</a></Base>
  if (!job) return <><Bar title={back} /><div className="mx-auto max-w-md px-6 py-20 text-center"><h1>{tx('Este trabajo no está aquí', 'This job isn’t here')}</h1><p className="mt-2 text-soft">{tx('Lo cancelaron, o ya no estás en el equipo.', 'Someone cancelled it, or you’re no longer on its crew.')}</p></div></>
  const place = view.places.find((p) => p.id === job.place)!
  const visits = visitsOf(view, id).reverse()
  const now = phaseOf(job)
  const fixed = !isOpen(job), waits = waiting(job), held = isHeld(job) && !fixed && !waits
  const owner = view.owner
  const full = owner?.orders.find((o) => o.id === id)
  const pending = owner?.estimates.find((e) => e.job === id && estimateState(e) === 'pending'), live = owner?.invoices.find((i) => i.job === id && i.sent && !i.void)
  // While today's visit has no report, a report is the one of that visit.
  const here = visits.find((v) => v.report === null && v.day === today && (all || v.people.includes(view.me.id)))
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
      case 'estimate': case 'answer': return setEstimate({ id: s.paper ?? newId(), fields: s.do === 'answer' })
      case 'invoice': case 'payment': return setInvoice({ id: s.paper ?? newId(), fields: s.do === 'payment' })
    }
  }
  const twice = fixed ? undefined : clashesOf(view, id, today)[0]
  const also = () => (next?.also === 'back' ? setOpen('back') : start())
  const reporting = step?.do === 'report', planning = step?.do === 'plan'
  const state = held ? <><PauseIcon aria-hidden="true" weight="fill" className="text-working" />{tx('En pausa', 'On hold')}</> : <><PhaseMark phase={now} />{phase[now]}</>
  const moves = !waits && now !== 'cancelled' && !(now === 'done' && !all)
  const status = moves ? <MoveMenu job={job} align="start"><button type="button" className={cn(WHOLE, 'inline-flex items-center gap-1.5 font-medium')}>{state}</button></MoveMenu> : <span className="flex items-center gap-1.5 font-medium">{state}</span>
  const note = words.notesOf(job).status
  const reopens = owner ? fixed : all && now === 'done'
  return (
    <>
      <Bar title={back}>
        {!fixed && !planning && !reporting && <Button icon="camera" onClick={() => onReport(here)} className="max-sm:hidden">{tx('Informe', 'Report')}</Button>}
        {next?.also && <Button className="max-sm:hidden" onClick={also}>{words.step({ do: next.also })}</Button>}
        {step && <Button look="main" onClick={() => go(step) as void}>{words.step(step)}</Button>}
        {(owner || reopens || (!fixed && (all || !waits))) && <DropdownMenu>
          <DropdownMenuTrigger asChild><Base variant="ghost" size="icon" aria-label={tx('Más opciones', 'More options')}><DotsThreeIcon weight="bold" className="size-5" /></Base></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52">
            {next?.also && <DropdownMenuItem className="sm:hidden" onSelect={() => void also()}>{next.also === 'back' ? <PlusIcon /> : <PlayIcon />}{words.step({ do: next.also })}</DropdownMenuItem>}
            {all && !fixed && <DropdownMenuItem onSelect={() => setOpen('edit')}><PencilSimpleIcon />{tx('Editar', 'Edit')}</DropdownMenuItem>}
            {all && !fixed && <DropdownMenuItem onSelect={() => setOpen('plan')}><CalendarPlusIcon />{tx('Planear visita', 'Plan a visit')}</DropdownMenuItem>}
            {!fixed && !waits && <DropdownMenuItem onSelect={() => setOpen('hold')}><PauseIcon />{held ? tx('Cambiar la pausa', 'Change the hold') : tx('Poner en pausa', 'Put on hold')}</DropdownMenuItem>}
            {owner && waits && <DropdownMenuItem onSelect={() => void act({ do: 'startOrder', id, day: today }, { said: tx(`Estado: ${phase.todo}`, `Status: ${phase.todo}`), undo: { do: 'holdOrder', id } })}><PlayIcon />{tx('Empezar sin aprobación', 'Start without approval')}</DropdownMenuItem>}
            {owner && now === 'todo' && approvedOf(owner, id) === null && <DropdownMenuItem onSelect={() => void act({ do: 'holdOrder', id }, tx(`Estado: ${phase.quote}`, `Status: ${phase.quote}`))}><FileTextIcon />{tx('Hacer un estimado primero', 'Make an estimate first')}</DropdownMenuItem>}
            {reopens && <DropdownMenuItem onSelect={() => void move(id, now === 'cancelled' ? 'todo' : 'working')}><PlayIcon />{tx('Abrir otra vez', 'Reopen')}</DropdownMenuItem>}
            {owner && !fixed && <><DropdownMenuSeparator /><DropdownMenuItem variant="destructive" onSelect={() => setOpen('cancel')}><ProhibitIcon />{tx('Cancelar trabajo', 'Cancel job')}</DropdownMenuItem></>}
          </DropdownMenuContent>
        </DropdownMenu>}
      </Bar>
      <div className="grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 px-4 py-6 md:px-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:[reading-flow:grid-order]">
        <header className="lg:col-span-2 lg:-order-1">
          {job.number && <p className="mb-1 text-sm text-soft tabular-nums">{tx('Trabajo', 'Job')} {job.number}</p>}
          <h1>{job.title}</h1>
          {waits && !all && <p className="mt-2 text-sm">{tx('Por ahora, solo para ver y medir.', 'For now, only look and measure.')}</p>}
          {twice && <p className="mt-2 text-sm">{words.needLine(twice).fact}</p>}
        </header>
        <aside className="space-y-6 lg:order-last lg:space-y-8">
          <section>
            <h2 className="mb-2 flex min-h-9 items-center max-lg:sr-only">{tx('Detalles', 'Details')}</h2>
            <dl className="divide-y divide-line overflow-clip rounded-lg border border-transparent bg-white shadow-card">
              <Row name={tx('Estado', 'Status')} end={moves && CaretDownIcon}><span className="flex flex-wrap items-center gap-x-3 gap-y-1">{status}<Urgent job={job} /></span>{held && words.holdOf(job) && <p className="mt-0.5 first-letter:uppercase">{words.holdOf(job)}</p>}{held && job.holdCheck && (job.holdCheck > today || !all) && <p className="mt-0.5 text-soft">{checkOn(job.holdCheck)}</p>}{(note ?? (waits && waitsFor(job))) && <p className="mt-0.5">{note ?? waitsFor(job)}</p>}</Row>
              {job.closed ? <Row name={tx('Cierre', 'Closed')}>{short(job.closed)}</Row> : <DateOf job={job} onChange={may(view.me, 'setDue') && !fixed && (() => setOpen('date'))} />}
              {!(one && job.crew.every((c) => c === one)) && <Row name={tx('Equipo', 'Crew')} end={all && !fixed && PencilSimpleIcon}>
                {job.crew.length ? <ul className="space-y-1.5">{job.crew.map((c) => <li key={c} className="flex items-center gap-2"><Face id={c} className="size-5" /><span className="min-w-0">{view.people.find((p) => p.id === c)?.name}</span></li>)}</ul> : <span className="text-soft">{tx('Sin asignar', 'Unassigned')}</span>}
                {all && !fixed && <button type="button" className="absolute inset-0 -outline-offset-2" aria-label={job.crew.length ? tx('Cambiar el equipo', 'Change the crew') : tx('Asignar a alguien', 'Assign someone')} onClick={() => setOpen('crew')} />}
              </Row>}
            </dl>
          </section>
          <Customer place={place} />
          {owner && <div className="max-lg:hidden"><Money id={id} onEstimate={(e) => setEstimate({ id: e })} onInvoice={(i) => setInvoice({ id: i })} /></div>}
          <div className="max-lg:hidden"><Files job={id} fixed={fixed} /></div>
        </aside>
        <div className="min-w-0 space-y-8">
          {job.about && <p className="max-w-prose whitespace-pre-line">{job.about}</p>}
          {full?.note && <div className="rounded-lg bg-muted px-4 py-3 text-sm"><p className="flex items-center gap-1.5 text-xs text-soft"><LockSimpleIcon aria-hidden="true" className="size-3.5" />{tx('Solo los dueños lo ven', 'Only owners see this')}</p><p className="mt-1 whitespace-pre-line">{full.note}</p></div>}
          <Tasks job={job} fixed={fixed} />
          <Part title={tx('Visitas', 'Visits')} count={visits.length || undefined} action={!fixed && <span className="flex flex-wrap justify-end">{!here && !reporting && <Button look="quiet" size="sm" icon="camera" className="sm:hidden" onClick={() => onReport(here)}>{tx('Informe', 'Report')}</Button>}{all && <Button look="quiet" size="sm" icon="plus" onClick={() => setOpen('plan')}>{tx('Planear', 'Plan')}</Button>}</span>}>
            {visits.length ? <Rows>{visits.map((v) => <VisitEntry key={v.id} visit={v} fixed={fixed} changed={changed(v)} onReport={() => onReport(v)} />)}</Rows> : <p className="text-sm text-soft">{fixed ? tx('No hubo visitas.', 'There were no visits.') : all ? tx('Planea la primera visita y saldrá en la agenda.', 'Plan the first visit and it will be on the schedule.') : tx('Todavía no hay visitas.', 'No visits yet.')}</p>}
          </Part>
          {owner && <div className="lg:hidden"><Money id={id} onEstimate={(e) => setEstimate({ id: e })} onInvoice={(i) => setInvoice({ id: i })} /></div>}
          <div className="lg:hidden"><Files job={id} fixed={fixed} /></div>
          <Activity key={view.me.id} job={id} />
        </div>
      </div>
      {ask}
      {estimate && <EstimateSheet key={estimate.id} id={estimate.id} job={id} answering={estimate.fields} onClose={() => setEstimate(null)} />}
      {invoice && <InvoiceSheet key={invoice.id} id={invoice.id} job={id} paying={invoice.fields} onClose={() => setInvoice(null)} />}
      {open === 'edit' && <JobSheet order={full ?? job} onClose={close} />}
      {open === 'crew' && <CrewSheet job={job} onClose={close} />}
      {open === 'date' && <DateSheet job={job} onClose={close} />}
      {open === 'plan' && <PlanSheet job={id} visit={chosen} onClose={close} />}
      {open === 'hold' && <HoldSheet job={job} onClose={close} />}
      {open === 'back' && <BackSheet job={job} onClose={close} />}
      {open === 'cancel' && (live ? <Sheet title={tx('Cancelar el trabajo', 'Cancel the job')} onClose={close} footer={<Button onClick={close}>{tx('Cerrar', 'Close')}</Button>}><p>{owner!.payments.some((p) => p.invoice === live.id) ? tx(`Primero quita los pagos de la factura ${live.number} y anúlala.`, `First remove the payments of invoice ${live.number} and void it.`) : tx(`Primero anula la factura ${live.number}.`, `First void invoice ${live.number}.`)}</p></Sheet>
        : <Ask title={tx('Cancelar el trabajo', 'Cancel the job')} yes={tx('Cancelar trabajo', 'Cancel job')} action={{ do: 'cancelOrder', id }} onClose={close}>{tx('El equipo deja de verlo. Puedes abrirlo otra vez.', 'The crew stops seeing it. You can reopen it later.')}{pending && tx(' El estimado sin respuesta se retira.', ' This also withdraws the unanswered estimate.')}</Ask>)}
    </>
  )
}
