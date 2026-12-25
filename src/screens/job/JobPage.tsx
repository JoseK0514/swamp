import { CalendarBlankIcon, CalendarPlusIcon, CaretDownIcon, CheckIcon, DotsThreeIcon, FileTextIcon, LockSimpleIcon, PauseIcon, PencilSimpleIcon, PlayIcon, PlusIcon, ProhibitIcon, TrashIcon } from '@phosphor-icons/react'
import { useId, useState, type ReactNode } from 'react'
import { Button as Base } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { MAX } from '../../domain/actions'
import { unplanned } from '../../domain/attention'
import { approvedOf, balanceOf, billedOf, billingOf, estimateState, invoiceState, leftToBill, toBill, totalOf } from '../../domain/money'
import type { CrewOrder, Task, Visit } from '../../domain/types'
import { isOpen, phaseOf, tasksOf, visitsOf, waiting } from '../../domain/work'
import { useLabels, usd } from '../../labels'
import { useLang } from '../../lang'
import { cn } from '../../lib/utils'
import { EstimateSheet } from '../../sheets/EstimateSheet'
import { InvoiceSheet } from '../../sheets/InvoiceSheet'
import { JobSheet } from '../../sheets/JobSheet'
import { PlanSheet, ReportSheet } from '../../sheets/VisitSheets'
import { newId, useStore } from '../../store'
import { Bar, Face, MapLink, Names, Part, PhoneLink, Rows, useAct } from '../../ui/bits'
import { Icon } from '../../ui/Icon'
import { Ask, Button, Field, Sheet, useSave } from '../../ui/kit'
import { PhaseMark, TaskCount } from '../../ui/Mark'
import { Due, HoldSheet, MoveMenu, useMove, useResume } from '../Jobs'
import { Activity } from './Activity'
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
  const people = view.people.filter((p) => view.orders.find((o) => o.id === task.job)?.crew.includes(p.id) || p.id === task.who)
  const who = task.done ? task.doneBy : task.who, day = taskDay(task)
  return (
    <div className="flex items-start pr-2 pl-1.5">
      <label className="grid size-10 shrink-0 place-items-center pointer-coarse:size-12"><Checkbox aria-labelledby={words} checked={!!task.done} disabled={fixed || lookOnly} onCheckedChange={(on) => void act({ do: 'setTask', id: task.id, done: on === true })} /></label>
      <div className="min-w-0 grow py-2.5 pointer-coarse:py-3.5">
        <p id={words} className={cn('text-sm/5', task.done && 'text-soft line-through')}>{task.what}</p>
        {(who || day) && <p className="text-xs text-soft">{who && <Names ids={[who]} />}{who && day && ', '}{day && <span className={cn(day.bad && 'font-medium text-bad')}>{day.text}</span>}</p>}
      </div>
      {view.owner && !fixed && <DropdownMenu>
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
  const tasks = tasksOf(view, job.id)
  const add = async () => { if (what.trim() && await act({ do: 'addTask', id, job: job.id, what: what.trim() })) { setWhat(''); setId(newId()) } }
  if (!tasks.length && !view.owner) return null
  return (
    <Part title={tx('Tareas', 'Tasks')} action={tasks.length > 0 && <span className="text-xs text-soft"><TaskCount done={tasks.filter((t) => t.done).length} total={tasks.length} /></span>}>
      <Rows>
        {tasks.map((t) => <TaskRow key={t.id} task={t} fixed={fixed} lookOnly={waiting(job)} />)}
        {view.owner && !fixed && <form className="flex items-center gap-3 pr-2 pl-4 -outline-offset-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-brand" onSubmit={(e) => { e.preventDefault(); void add() }}><PlusIcon aria-hidden="true" className="size-[1.125rem] shrink-0 text-soft" /><input aria-label={tx('Tarea nueva', 'New task')} placeholder={tx('Añadir una tarea', 'Add a task')} maxLength={MAX.task} value={what} onChange={(e) => setWhat(e.target.value)} className="h-11 min-w-0 grow bg-transparent text-base outline-none placeholder:text-soft md:text-sm" />{what.trim() && <Button size="sm" type="submit">{tx('Añadir', 'Add')}</Button>}</form>}
      </Rows>
    </Part>
  )
}

function VisitEntry({ visit, fixed }: { visit: Visit; fixed: boolean }) {
  const { view, today, photo } = useStore()
  const { tx } = useLang()
  const { full, hour } = useLabels()
  const [open, setOpen] = useState<'report' | 'plan' | 'remove' | null>(null)
  const [shown, setShown] = useState<string | null>(null)
  const photos = view.photos.filter((p) => p.visit === visit.id)
  const mayWrite = !fixed && visit.day <= today && (view.owner || !visit.by || visit.by === view.me.id)
  const planned = visit.report === null
  const close = () => setOpen(null)
  return (
    <div className="px-4 py-3">
      <div className="flex items-start gap-2">
        {!planned && <CheckIcon aria-hidden="true" weight="bold" className="mt-0.5 size-4 shrink-0 text-brand" />}
        <div className="min-w-0 grow">
          <p className="text-sm"><span className={cn('inline-block first-letter:uppercase', planned ? 'font-medium' : 'text-soft')}>{visit.day === today ? tx('Hoy', 'Today') : full(visit.day)}{visit.time && `, ${hour(visit.time)}`}</span>{planned && (fixed ? <span className="ml-2 text-xs text-soft">{tx('Sin informe', 'No report')}</span> : visit.day < today && <span className="ml-2 text-xs font-medium text-bad">{tx('Falta el informe', 'Report missing')}</span>)}</p>
          {visit.people.length > 0 && <p className="text-xs text-soft"><Names ids={visit.people} /></p>}
        </div>
        {(view.owner || (mayWrite && !planned)) && !fixed && <DropdownMenu>
          <DropdownMenuTrigger asChild><Base variant="ghost" size="icon-sm" className="-mt-1 -mr-2 text-soft" aria-label={tx('Opciones de la visita', 'Visit options')}><DotsThreeIcon weight="bold" /></Base></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {mayWrite && <DropdownMenuItem onSelect={() => setOpen('report')}><PencilSimpleIcon />{planned ? tx('Escribir informe', 'Write report') : tx('Corregir informe o añadir fotos', 'Edit report or add photos')}</DropdownMenuItem>}
            {view.owner && planned && <DropdownMenuItem onSelect={() => setOpen('plan')}><CalendarPlusIcon />{tx('Cambiar día o equipo', 'Change day or crew')}</DropdownMenuItem>}
            {view.owner && <DropdownMenuItem variant="destructive" onSelect={() => setOpen('remove')}><TrashIcon />{tx('Borrar visita', 'Delete visit')}</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>
      {visit.report !== null && <p className="mt-2 text-xs font-medium text-soft">{tx('Informe', 'Report')}</p>}
      {(visit.report ?? visit.plan) && <p className={cn('text-sm whitespace-pre-line', planned && 'mt-1')}>{visit.report ?? visit.plan}</p>}
      {photos.length > 0 && <div className="mt-3 grid grid-cols-4 gap-2">{photos.map((p, i) => <button key={p.id} type="button" onClick={() => setShown(p.id)}><img src={photo(p.id)} loading="lazy" alt={tx(`Foto ${i + 1} de la visita`, `Visit photo ${i + 1}`)} className="aspect-square w-full rounded-md object-cover outline outline-1 -outline-offset-1 outline-black/10" /></button>)}</div>}
      {planned && mayWrite && <Button size="sm" className="mt-2.5" onClick={() => setOpen('report')}>{tx('Escribir informe', 'Write report')}</Button>}
      {open === 'report' && <ReportSheet job={visit.job} visit={visit} onClose={close} />}
      {open === 'plan' && <PlanSheet job={visit.job} visit={visit} onClose={close} />}
      {open === 'remove' && <Ask title={tx('Borrar la visita', 'Delete the visit')} yes={tx('Borrar visita', 'Delete visit')} action={{ do: 'removeVisit', id: visit.id }} onClose={close}>{tx('También se borran su informe y sus fotos. No se puede deshacer.', 'This also deletes its report and photos. You can’t undo it.')}</Ask>}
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

const Row = ({ name, children }: { name: string; children: ReactNode }) => <div className="flex flex-wrap items-start gap-x-3 gap-y-1 py-2 text-sm"><dt className="w-23 text-soft">{name}</dt><dd className="min-w-[min(11rem,100%)] flex-1">{children}</dd></div>

export function JobPage({ id }: { id: string }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { phase, short, waitsFor } = useLabels()
  const act = useAct()
  const { move, ask } = useMove()
  const resume = useResume()
  const [open, setOpen] = useState<'edit' | 'plan' | 'report' | 'cancel' | 'hold' | null>(null)
  /** `fields`: with the answer or the payment ready to write. */
  const [estimate, setEstimate] = useState<{ id: string; fields?: boolean } | null>(null)
  const [invoice, setInvoice] = useState<{ id: string; fields?: boolean } | null>(null)
  const job = view.orders.find((o) => o.id === id)
  const back = <Base asChild variant="ghost" className="-ml-3 text-soft"><a href="#jobs"><Icon name="back" />{view.owner ? tx('Trabajos', 'Jobs') : tx('Mis trabajos', 'My jobs')}</a></Base>
  if (!job) return <><Bar title={back} /><div className="mx-auto max-w-md px-6 py-20 text-center"><h1>{tx('Este trabajo no está aquí', 'This job isn’t here')}</h1><p className="mt-2 text-soft">{tx('Lo cancelaron, o ya no estás en el equipo.', 'Someone cancelled it, or you’re no longer on its crew.')}</p></div></>
  const place = view.places.find((p) => p.id === job.place)!
  const visits = visitsOf(view, id).reverse()
  const now = phaseOf(job)
  const fixed = !isOpen(job), waits = waiting(job), held = !!job.hold && !fixed && !waits
  const owner = view.owner
  const full = owner?.orders.find((o) => o.id === id)
  const estimates = owner?.estimates.filter((e) => e.job === id) ?? [], invoices = owner?.invoices.filter((i) => i.job === id) ?? []
  const pending = estimates.find((e) => estimateState(e) === 'pending'), draft = estimates.find((e) => !e.sent), unsent = invoices.find((i) => !i.sent)
  const billing = owner && full ? billingOf(owner, full, today) : 'none'
  const owed = owner && invoices.find((i) => ['late', 'sent', 'partial'].includes(invoiceState(owner.payments, i, today)))
  const live = invoices.find((i) => i.sent && !i.void)
  // While today's visit has no report, a report is the one of that visit.
  const here = visits.find((v) => v.report === null && v.day === today && (owner || v.people.includes(view.me.id)))
  const plan = !!owner && !held && unplanned(view, job)
  const close = () => setOpen(null)
  const main = (words: string, go: () => unknown) => <Button look="main" onClick={go as () => void}>{words}</Button>
  // One main button: the next thing this person does with this job.
  const next = owner && waits ? main(pending ? tx('Anotar la respuesta', 'Record the answer') : draft ? tx('Terminar estimado', 'Finish estimate') : tx('Hacer estimado', 'Create estimate'), () => setEstimate({ id: (pending ?? draft)?.id ?? newId(), fields: !!pending }))
    : waits || now === 'cancelled' ? null
    : held ? main(tx('Seguir', 'Resume'), () => resume(job))
    : plan ? <><Button className="max-sm:hidden" onClick={() => move(id, 'working')}>{tx('Empezar', 'Start work')}</Button>{main(tx('Planear visita', 'Plan a visit'), () => setOpen('plan'))}</>
    : now === 'todo' ? main(tx('Empezar', 'Start work'), () => move(id, 'working'))
    : now === 'working' ? main(owner ? tx('Marcar por revisar', 'Mark ready to check') : tx('Mandar a revisar', 'Send to be checked'), () => move(id, 'review'))
    : now === 'review' ? owner && main(tx('Dar por terminado', 'Mark as done'), () => move(id, 'done'))
    // A late payment comes before a new invoice.
    : full && billing !== 'late' && toBill(owner!, full) ? main(unsent ? tx('Terminar factura', 'Finish invoice') : tx('Hacer factura', 'Create invoice'), () => setInvoice({ id: unsent?.id ?? newId() }))
    : owed ? main(tx('Anotar un pago', 'Record a payment'), () => setInvoice({ id: owed.id, fields: true })) : null
  const state = held ? <><PauseIcon aria-hidden="true" weight="fill" className="text-working" />{tx('En pausa', 'On hold')}</> : <><PhaseMark phase={now} />{phase[now]}</>
  const status = !waits && now !== 'cancelled' && !(now === 'done' && !owner) ? <MoveMenu job={job} align="start"><Base variant="outline" size="sm" className="-my-1.5 -ml-1 pointer-coarse:my-0">{state}<CaretDownIcon className="size-3 text-soft" /></Base></MoveMenu> : <span className="flex items-center gap-1.5">{state}</span>
  return (
    <>
      <Bar title={back}>
        {!fixed && !plan && <Button icon="camera" onClick={() => setOpen('report')} className="max-sm:hidden">{tx('Informe', 'Report')}</Button>}
        {next}
        {(owner || (!fixed && !waits)) && <DropdownMenu>
          <DropdownMenuTrigger asChild><Base variant="ghost" size="icon" aria-label={tx('Más opciones', 'More options')}><DotsThreeIcon weight="bold" className="size-5" /></Base></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52">
            {plan && <DropdownMenuItem className="sm:hidden" onSelect={() => void move(id, 'working')}><PlayIcon />{tx('Empezar', 'Start work')}</DropdownMenuItem>}
            {owner && !fixed && <DropdownMenuItem onSelect={() => setOpen('edit')}><PencilSimpleIcon />{tx('Editar', 'Edit')}</DropdownMenuItem>}
            {owner && !fixed && <DropdownMenuItem onSelect={() => setOpen('plan')}><CalendarPlusIcon />{tx('Planear visita', 'Plan a visit')}</DropdownMenuItem>}
            {!fixed && !waits && (held ? <DropdownMenuItem onSelect={() => void resume(job)}><PlayIcon />{tx('Seguir', 'Resume')}</DropdownMenuItem> : <DropdownMenuItem onSelect={() => setOpen('hold')}><PauseIcon />{tx('Poner en pausa', 'Put on hold')}</DropdownMenuItem>)}
            {owner && waits && <DropdownMenuItem onSelect={() => void act({ do: 'startOrder', id, day: today }, { said: tx(`Estado: ${phase.todo}`, `Status: ${phase.todo}`), undo: { do: 'holdOrder', id } })}><PlayIcon />{tx('Empezar sin aprobación', 'Start without approval')}</DropdownMenuItem>}
            {owner && now === 'todo' && approvedOf(owner, id) === null && <DropdownMenuItem onSelect={() => void act({ do: 'holdOrder', id }, tx(`Estado: ${phase.quote}`, `Status: ${phase.quote}`))}><FileTextIcon />{tx('Hacer un estimado primero', 'Make an estimate first')}</DropdownMenuItem>}
            {owner && fixed && <DropdownMenuItem onSelect={() => void move(id, now === 'cancelled' ? 'todo' : 'working')}><PlayIcon />{tx('Abrir otra vez', 'Reopen')}</DropdownMenuItem>}
            {owner && !fixed && <><DropdownMenuSeparator /><DropdownMenuItem variant="destructive" onSelect={() => setOpen('cancel')}><ProhibitIcon />{tx('Cancelar trabajo', 'Cancel job')}</DropdownMenuItem></>}
          </DropdownMenuContent>
        </DropdownMenu>}
      </Bar>
      <div className="grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 px-4 py-6 md:px-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:[reading-flow:grid-order]">
        <header className="lg:col-span-2 lg:-order-1">
          <h1>{job.title}</h1>
          {waits && !owner && <p className="mt-2 text-sm">{tx('Por ahora, solo para ver y medir.', 'For now, only look and measure.')}</p>}
        </header>
        <aside className="lg:order-last lg:space-y-8">
          <dl className="divide-y divide-line border-y border-line">
            <Row name={tx('Estado', 'Status')}>{status}{(held || waits) && <p className="mt-2">{held ? job.hold : waitsFor(job)}</p>}</Row>
            <Row name={job.closed ? tx('Cierre', 'Closed') : tx('Fecha límite', 'Due')}>{job.closed ? short(job.closed) : <><Due job={job} icon={false} bare />{!job.days && <span className="text-soft">{tx('Sin fecha', 'No date')}</span>}</>}</Row>
            <Row name={tx('Equipo', 'Crew')}>{job.crew.length ? <ul className="space-y-1.5">{job.crew.map((c) => <li key={c} className="flex items-center gap-2"><Face id={c} className="size-5" />{view.people.find((p) => p.id === c)?.name}</li>)}</ul> : owner && !fixed ? <button type="button" className="font-medium text-brand hover:underline" onClick={() => setOpen('edit')}>{tx('Asignar a alguien', 'Assign someone')}</button> : <span className="text-soft">{tx('Sin asignar', 'Unassigned')}</span>}</Row>
            <Row name={tx('Cliente', 'Customer')}><span className="block font-medium">{place.name}</span>{place.contact && <span className="block text-soft">{place.contact}</span>}<span className="mt-1 flex flex-col items-start"><PhoneLink place={place} /><MapLink place={place} /></span></Row>
            {job.number && <Row name={tx('Número', 'Number')}>{job.number}</Row>}
          </dl>
          {owner && <div className="max-lg:hidden"><Money id={id} onEstimate={(e) => setEstimate({ id: e })} onInvoice={(i) => setInvoice({ id: i })} /></div>}
          <div className="max-lg:hidden"><Files job={id} fixed={fixed} /></div>
        </aside>
        <div className="min-w-0 space-y-8">
          {job.about && <p className="max-w-prose whitespace-pre-line">{job.about}</p>}
          {full?.note && <div className="rounded-lg bg-muted px-4 py-3 text-sm"><p className="flex items-center gap-1.5 text-xs text-soft"><LockSimpleIcon aria-hidden="true" className="size-3.5" />{tx('Solo los dueños lo ven', 'Only owners see this')}</p><p className="mt-1 whitespace-pre-line">{full.note}</p></div>}
          <Tasks job={job} fixed={fixed} />
          <Part title={tx('Visitas', 'Visits')} count={visits.length || undefined} action={!fixed && <span className="flex flex-wrap justify-end">{!here && <Button look="quiet" size="sm" icon="camera" className="sm:hidden" onClick={() => setOpen('report')}>{tx('Informe', 'Report')}</Button>}{owner && <Button look="quiet" size="sm" icon="plus" onClick={() => setOpen('plan')}>{tx('Planear', 'Plan')}</Button>}</span>}>
            {visits.length ? <Rows>{visits.map((v) => <VisitEntry key={v.id} visit={v} fixed={fixed} />)}</Rows> : <p className="text-sm text-soft">{fixed ? tx('No hubo visitas.', 'There were no visits.') : owner ? tx('Planea la primera visita para que el equipo la vea en su agenda.', 'Plan the first visit so the crew sees it on their schedule.') : tx('Todavía no hay visitas.', 'No visits yet.')}</p>}
          </Part>
          {owner && <div className="lg:hidden"><Money id={id} onEstimate={(e) => setEstimate({ id: e })} onInvoice={(i) => setInvoice({ id: i })} /></div>}
          <div className="lg:hidden"><Files job={id} fixed={fixed} /></div>
          <Activity key={view.me.id} job={id} />
        </div>
      </div>
      {ask}
      {estimate && <EstimateSheet key={estimate.id} id={estimate.id} job={id} answering={estimate.fields} onClose={() => setEstimate(null)} />}
      {invoice && <InvoiceSheet key={invoice.id} id={invoice.id} job={id} paying={invoice.fields} onClose={() => setInvoice(null)} />}
      {open === 'edit' && <JobSheet order={full} onClose={close} />}
      {open === 'plan' && <PlanSheet job={id} onClose={close} />}
      {open === 'report' && <ReportSheet job={id} visit={here} onClose={close} />}
      {open === 'hold' && <HoldSheet job={job} onClose={close} />}
      {open === 'cancel' && (live ? <Sheet title={tx('Cancelar el trabajo', 'Cancel the job')} onClose={close} footer={<Button onClick={close}>{tx('Cerrar', 'Close')}</Button>}><p>{owner!.payments.some((p) => p.invoice === live.id) ? tx(`Primero quita los pagos de la factura ${live.number} y anúlala.`, `First remove the payments of invoice ${live.number} and void it.`) : tx(`Primero anula la factura ${live.number}.`, `First void invoice ${live.number}.`)}</p></Sheet>
        : <Ask title={tx('Cancelar el trabajo', 'Cancel the job')} yes={tx('Cancelar trabajo', 'Cancel job')} action={{ do: 'cancelOrder', id }} onClose={close}>{tx('El equipo deja de verlo. Puedes abrirlo otra vez.', 'The crew stops seeing it. You can reopen it later.')}{pending && tx(' El estimado sin respuesta se retira.', ' This also withdraws the unanswered estimate.')}</Ask>)}
    </>
  )
}
