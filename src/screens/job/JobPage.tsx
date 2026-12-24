import { CalendarPlusIcon, CaretDownIcon, DotsThreeIcon, LockSimpleIcon, MapPinIcon, PauseIcon, PencilSimpleIcon, PhoneIcon, PlayIcon, PlusIcon, ProhibitIcon, TrashIcon } from '@phosphor-icons/react'
import { useState, type ReactNode } from 'react'
import { Button as Base } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { approvedOf, billedOf, billingOf, estimateState, invoiceState, totalOf } from '../../domain/money'
import type { CrewOrder, Task, Visit } from '../../domain/types'
import { clockOf, isOpen, phaseOf, tasksOf, visitsOf, waiting } from '../../domain/work'
import { addressOf, useLabels, usd } from '../../labels'
import { useLang } from '../../lang'
import { cn } from '../../lib/utils'
import { EstimateSheet } from '../../sheets/EstimateSheet'
import { InvoiceSheet } from '../../sheets/InvoiceSheet'
import { JobSheet } from '../../sheets/JobSheet'
import { PlanSheet, ReportSheet } from '../../sheets/VisitSheets'
import { newId, useStore } from '../../store'
import { Bar, Face, Faces, Part, Quiet, Rows, useAct } from '../../ui/bits'
import { Icon } from '../../ui/Icon'
import { Ask, Button, Field, Sheet, Tick, useSave } from '../../ui/kit'
import { PhaseMark, TaskRing } from '../../ui/Mark'
import { Due, MoveMenu, useMove } from '../Jobs'
import { Activity } from './Activity'
import { Files } from './Files'

function TaskRow({ task, fixed, lookOnly }: { task: Task; fixed: boolean; lookOnly: boolean }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { short } = useLabels()
  const act = useAct()
  const people = view.people.filter((p) => view.orders.find((o) => o.id === task.job)?.crew.includes(p.id) || p.id === task.who)
  const set = (change: { who?: string | null; due?: string | null }) => void act({ do: 'editTask', id: task.id, set: change })
  return (
    <div className="flex items-start gap-2 pr-2 pl-4">
      <div className="min-w-0 grow py-0.5"><Tick checked={!!task.done} disabled={fixed || lookOnly} onChange={(done) => void act({ do: 'setTask', id: task.id, done })}><span className={cn(task.done && 'text-soft line-through')}>{task.what}</span></Tick></div>
      <span className="flex min-h-10 shrink-0 items-center gap-2 text-xs text-soft pointer-coarse:min-h-12">
        {task.done ? <>{short(task.done)}{task.doneBy && <Faces ids={[task.doneBy]} />}</> : <>{task.due && <span className={cn(task.due < today && 'font-medium text-bad')}>{task.due === today ? tx('Hoy', 'Today') : short(task.due)}</span>}{task.who && <Faces ids={[task.who]} />}</>}
        {view.owner && !fixed && <DropdownMenu>
          <DropdownMenuTrigger asChild><Base variant="ghost" size="icon-sm" aria-label={tx(`Opciones de ${task.what}`, `Options for ${task.what}`)}><DotsThreeIcon weight="bold" /></Base></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52">
            {!task.done && <>
              {people.map((p) => <DropdownMenuCheckboxItem key={p.id} checked={task.who === p.id} onCheckedChange={(on) => set({ who: on ? p.id : null })}>{p.name}</DropdownMenuCheckboxItem>)}
              {people.length > 0 && <DropdownMenuSeparator />}
              <label className="flex items-center justify-between gap-3 px-2 py-1.5 text-sm">{tx('Para el', 'Due')}<input type="date" value={task.due ?? ''} onChange={(e) => set({ due: e.target.value || null })} onKeyDown={(e) => e.stopPropagation()} className="rounded-sm border border-input px-1.5 py-0.5" /></label>
              <DropdownMenuSeparator />
            </>}
            <DropdownMenuItem variant="destructive" onSelect={() => void act({ do: 'removeTask', id: task.id }, tx('Tarea borrada', 'Task deleted'))}><TrashIcon />{tx('Borrar tarea', 'Delete task')}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>}
      </span>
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
    <Part title={tx('Tareas', 'Tasks')} action={tasks.length > 0 && <span className="text-xs text-soft"><TaskRing done={tasks.filter((t) => t.done).length} total={tasks.length} /></span>}>
      <Rows>
        {tasks.map((t) => <TaskRow key={t.id} task={t} fixed={fixed} lookOnly={waiting(job)} />)}
        {view.owner && !fixed && <form className="flex items-center gap-3 pr-2 pl-4 focus-within:bg-muted/60" onSubmit={(e) => { e.preventDefault(); void add() }}><PlusIcon aria-hidden="true" className="size-[1.125rem] shrink-0 text-soft" /><input aria-label={tx('Tarea nueva', 'New task')} placeholder={tx('Añadir una tarea', 'Add a task')} maxLength={300} value={what} onChange={(e) => setWhat(e.target.value)} className="h-11 min-w-0 grow bg-transparent text-base outline-none placeholder:text-soft md:text-sm" />{what.trim() && <Button size="sm" type="submit">{tx('Añadir', 'Add')}</Button>}</form>}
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
      <div className="flex items-center gap-3">
        <p className="min-w-0 grow text-sm"><span className="font-medium">{visit.day === today ? tx('Hoy', 'Today') : full(visit.day)}{visit.time && `, ${hour(visit.time)}`}</span>{planned && visit.day < today && <span className="ml-2 text-xs font-medium text-bad">{tx('Falta el reporte', 'Report missing')}</span>}</p>
        <Faces ids={visit.people} />
        {(view.owner || (mayWrite && !planned)) && !fixed && <DropdownMenu>
          <DropdownMenuTrigger asChild><Base variant="ghost" size="icon-sm" className="-mr-2 text-soft" aria-label={tx('Opciones de la visita', 'Visit options')}><DotsThreeIcon weight="bold" /></Base></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {mayWrite && <DropdownMenuItem onSelect={() => setOpen('report')}><PencilSimpleIcon />{planned ? tx('Escribir reporte', 'Write report') : tx('Corregir reporte o añadir fotos', 'Edit report or add photos')}</DropdownMenuItem>}
            {view.owner && planned && <DropdownMenuItem onSelect={() => setOpen('plan')}><CalendarPlusIcon />{tx('Cambiar día o equipo', 'Change day or crew')}</DropdownMenuItem>}
            {view.owner && <DropdownMenuItem variant="destructive" onSelect={() => setOpen('remove')}><TrashIcon />{tx('Borrar visita', 'Delete visit')}</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>
      {(visit.report ?? visit.plan) && <p className={cn('mt-1 text-sm whitespace-pre-line', planned && 'text-soft')}>{visit.report ?? visit.plan}</p>}
      {photos.length > 0 && <div className="mt-3 grid grid-cols-4 gap-2">{photos.map((p, i) => <button key={p.id} type="button" onClick={() => setShown(p.id)}><img src={photo(p.id)} loading="lazy" alt={tx(`Foto ${i + 1} de la visita`, `Visit photo ${i + 1}`)} className="aspect-square w-full rounded-md object-cover outline outline-1 -outline-offset-1 outline-black/10" /></button>)}</div>}
      {planned && mayWrite && <Button size="sm" className="mt-2.5" onClick={() => setOpen('report')}>{tx('Escribir reporte', 'Write report')}</Button>}
      {open === 'report' && <ReportSheet job={visit.job} visit={visit} onClose={close} />}
      {open === 'plan' && <PlanSheet job={visit.job} visit={visit} onClose={close} />}
      {open === 'remove' && <Ask title={tx('Borrar la visita', 'Delete the visit')} yes={tx('Borrar visita', 'Delete visit')} action={{ do: 'removeVisit', id: visit.id }} onClose={close}>{tx('También se borran su reporte y sus fotos. No se puede deshacer.', 'This also deletes its report and photos. You can’t undo it.')}</Ask>}
      {shown && <Sheet title={tx('Foto', 'Photo')} onClose={() => setShown(null)} footer={<Button onClick={() => setShown(null)}>{tx('Cerrar', 'Close')}</Button>}><img src={photo(shown)} alt={tx('Foto de la visita', 'Visit photo')} className="mx-auto max-h-[70dvh] max-w-full rounded-md" /></Sheet>}
    </div>
  )
}

/** Estimates and invoices of the job, on one card. Only an owner has it. */
function Money({ id, onEstimate, onInvoice }: { id: string; onEstimate: (id: string) => void; onInvoice: (id: string) => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { estimate: said, invoice: words, short } = useLabels()
  const owner = view.owner!
  const job = owner.orders.find((o) => o.id === id)!
  const estimates = owner.estimates.filter((e) => e.job === id), invoices = owner.invoices.filter((i) => i.job === id)
  const approved = approvedOf(owner, id), billed = billedOf(owner, id)
  const papers = [
    ...estimates.map((e) => ({ id: e.id, name: e.number ? tx(`Estimado ${e.number}`, `Estimate ${e.number}`) : tx('Estimado', 'Estimate'), state: said[estimateState(e)], bad: false, day: e.answered ?? e.sent, total: totalOf(e), open: () => onEstimate(e.id) })),
    ...invoices.map((i) => { const state = invoiceState(owner.payments, i, today); return { id: i.id, name: i.number ? tx(`Factura ${i.number}`, `Invoice ${i.number}`) : tx('Factura', 'Invoice'), state: words[state], bad: state === 'late', day: state === 'late' ? i.due : i.sent, total: totalOf(i), open: () => onInvoice(i.id) } }),
  ]
  return (
    <Part title={<>{tx('Precio y pagos', 'Price and payments')}<LockSimpleIcon aria-label={tx('Solo los dueños lo ven', 'Only owners see this')} className="size-3.5 text-soft" /></>} action={job.stage !== 'cancelled' && (
      <DropdownMenu><DropdownMenuTrigger asChild><Base variant="ghost" size="sm"><PlusIcon />{tx('Añadir', 'Add')}</Base></DropdownMenuTrigger><DropdownMenuContent align="end">{isOpen(job) && <DropdownMenuItem onSelect={() => onEstimate(newId())}>{tx('Estimado', 'Estimate')}</DropdownMenuItem>}<DropdownMenuItem onSelect={() => onInvoice(newId())}>{tx('Factura', 'Invoice')}</DropdownMenuItem></DropdownMenuContent></DropdownMenu>)}>
      {papers.length ? <Rows>{papers.map((p) => (
        <button key={p.id} type="button" onClick={p.open} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left -outline-offset-2 hover:bg-muted/60"><span className="min-w-0"><span className="block truncate text-sm font-medium">{p.name}</span><span className={cn('block text-xs', p.bad ? 'font-medium text-bad' : 'text-soft')}>{p.state}{p.day && ` ${short(p.day)}`}</span></span><span className="text-sm font-medium tabular-nums">{usd(p.total)}</span></button>
      ))}</Rows> : <p className="text-sm text-soft">{job.limit !== null ? tx(`Precio sugerido ${usd(job.limit)}. Nada enviado.`, `Suggested price ${usd(job.limit)}. Nothing sent.`) : tx('Nada enviado.', 'Nothing sent yet.')}</p>}
      {approved !== null && <p className="mt-2 px-1 text-xs text-soft tabular-nums">{tx(`Facturado ${usd(billed)} de ${usd(approved)} aprobados, sin impuestos`, `${usd(billed)} billed of ${usd(approved)} approved, before tax`)}</p>}
    </Part>
  )
}

const Row = ({ name, children }: { name: string; children: ReactNode }) => <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-3 py-2 text-sm"><dt className="text-soft">{name}</dt><dd className="min-w-0">{children}</dd></div>

function HoldSheet({ job, onClose }: { job: CrewOrder; onClose: () => void }) {
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const [hold, setHold] = useState(job.hold)
  return <Sheet title={tx('Detener el trabajo', 'Put the job on hold')} onClose={onClose} onSubmit={async () => { if (await save({ do: 'setHold', id: job.id, hold: hold.trim() })) onClose() }} footer={<Button look="main" type="submit" busy={busy}>{tx('Detener', 'Put on hold')}</Button>}><Field label={tx('Qué falta para seguir', 'What are you waiting for?')} required maxLength={200} value={hold} onChange={(e) => setHold(e.target.value)} hint={tx('El equipo lo ve en la tarjeta.', 'The crew sees it on the card.')} />{trouble}</Sheet>
}

export function JobPage({ id }: { id: string }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { phase, short } = useLabels()
  const act = useAct()
  const move = useMove()
  const [open, setOpen] = useState<'edit' | 'plan' | 'report' | 'cancel' | 'hold' | null>(null)
  const [estimate, setEstimate] = useState<string | null>(null)
  const [invoice, setInvoice] = useState<string | null>(null)
  const job = view.orders.find((o) => o.id === id)
  const back = <Base asChild variant="ghost" className="-ml-3 text-soft"><a href="#jobs"><Icon name="back" />{view.owner ? tx('Trabajos', 'Jobs') : tx('Mis trabajos', 'My jobs')}</a></Base>
  if (!job) return <><Bar title={back} /><div className="mx-auto max-w-md px-6 py-20 text-center"><h1>{tx('Este trabajo no está aquí', 'This job isn’t here')}</h1><p className="mt-2 text-soft">{tx('Lo cancelaron, o ya no estás en el equipo.', 'Someone cancelled it, or you’re no longer on its crew.')}</p></div></>
  const place = view.places.find((p) => p.id === job.place)!
  const visits = visitsOf(view, id).reverse()
  const now = phaseOf(job)
  const fixed = !isOpen(job), waits = waiting(job)
  const owner = view.owner
  const full = owner?.orders.find((o) => o.id === id)
  const estimates = owner?.estimates.filter((e) => e.job === id) ?? []
  const pending = estimates.find((e) => estimateState(e) === 'pending'), draft = estimates.find((e) => !e.sent)
  const billing = owner && full ? billingOf(owner, full, today) : 'none'
  const owed = owner?.invoices.find((i) => i.job === id && ['late', 'sent', 'partial'].includes(invoiceState(owner.payments, i, today)))
  const clock = clockOf(job, today)
  const where = addressOf(place)
  const close = () => setOpen(null)
  const main = (words: string, go: () => unknown) => <Button look="main" onClick={go as () => void}>{words}</Button>
  // One main button: the next thing this person does with this job.
  const next = owner && waits ? main(pending ? tx('Anotar respuesta', 'Record the answer') : draft ? tx('Terminar estimado', 'Finish the estimate') : tx('Hacer estimado', 'Create estimate'), () => setEstimate((pending ?? draft)?.id ?? newId()))
    : waits || now === 'cancelled' ? null
    : now === 'todo' ? main(tx('Empezar', 'Start work'), () => move(id, 'working'))
    : now === 'working' ? main(tx('Listo para revisar', 'Ready for review'), () => move(id, 'review'))
    : now === 'review' ? owner && main(tx('Dar por terminado', 'Mark as done'), () => move(id, 'done'))
    : billing === 'toBill' ? main(tx('Hacer factura', 'Create invoice'), () => setInvoice(owner!.invoices.find((i) => i.job === id && !i.sent)?.id ?? newId()))
    : owed ? main(tx('Anotar un pago', 'Record a payment'), () => setInvoice(owed.id)) : null
  const status = !waits && now !== 'cancelled' && !(now === 'done' && !owner) ? <MoveMenu job={job} align="start"><Base variant="outline" size="sm" className="-my-1.5 -ml-1"><PhaseMark phase={now} />{phase[now]}<CaretDownIcon className="size-3 text-soft" /></Base></MoveMenu> : <span className="flex items-center gap-1.5"><PhaseMark phase={now} />{phase[now]}</span>
  const wait = !waits ? null : !owner ? tx('Solo para ver y medir. El cliente no ha aprobado el precio.', 'Look and measure only. The customer hasn’t approved the price.')
    : pending ? tx(`Enviaste el estimado ${pending.number} el ${short(pending.sent!)}. Anota la respuesta cuando llegue.`, `You sent estimate ${pending.number} on ${short(pending.sent!)}. Record the answer when it comes.`)
    : draft ? tx('El estimado está en borrador.', 'The estimate is still a draft.') : estimates.at(-1)?.answer === 'declined' ? tx('El cliente no aprobó el estimado. Envía otro o cancela el trabajo.', 'The customer declined the estimate. Send another or cancel the job.') : tx('El cliente espera un precio.', 'The customer is waiting for a price.')
  return (
    <>
      <Bar title={back}>
        {!fixed && <Button icon="camera" onClick={() => setOpen('report')} className="max-sm:hidden">{tx('Reporte', 'Report')}</Button>}
        {next}
        {(owner || (!fixed && !waits)) && <DropdownMenu>
          <DropdownMenuTrigger asChild><Base variant="ghost" size="icon" aria-label={tx('Más opciones', 'More options')}><DotsThreeIcon weight="bold" className="size-5" /></Base></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52">
            {owner && !fixed && <DropdownMenuItem onSelect={() => setOpen('edit')}><PencilSimpleIcon />{tx('Editar', 'Edit')}</DropdownMenuItem>}
            {owner && !fixed && <DropdownMenuItem onSelect={() => setOpen('plan')}><CalendarPlusIcon />{tx('Planificar visita', 'Plan a visit')}</DropdownMenuItem>}
            {!fixed && !waits && (job.hold ? <DropdownMenuItem onSelect={() => void act({ do: 'setHold', id, hold: '' })}><PlayIcon />{tx('Reanudar', 'Take off hold')}</DropdownMenuItem> : <DropdownMenuItem onSelect={() => setOpen('hold')}><PauseIcon />{tx('Detener', 'Put on hold')}</DropdownMenuItem>)}
            {owner && waits && <DropdownMenuItem onSelect={() => void act({ do: 'startOrder', id, day: today })}><PlayIcon />{tx('Empezar sin aprobación', 'Start without approval')}</DropdownMenuItem>}
            {owner && now === 'todo' && approvedOf(owner, id) === null && <DropdownMenuItem onSelect={() => void act({ do: 'holdOrder', id })}><PauseIcon />{tx('Esperar un estimado', 'Wait for an estimate')}</DropdownMenuItem>}
            {owner && fixed && <DropdownMenuItem onSelect={() => void move(id, now === 'cancelled' ? 'todo' : 'working')}><PlayIcon />{tx('Abrir otra vez', 'Reopen')}</DropdownMenuItem>}
            {owner && !fixed && <><DropdownMenuSeparator /><DropdownMenuItem variant="destructive" onSelect={() => setOpen('cancel')}><ProhibitIcon />{tx('Cancelar trabajo', 'Cancel job')}</DropdownMenuItem></>}
          </DropdownMenuContent>
        </DropdownMenu>}
      </Bar>
      <div className="grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 px-4 py-6 md:px-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <header className="lg:col-span-2">
          <h1>{job.title}</h1>
          {(wait || (job.hold && !fixed)) && <p className="mt-2 flex items-start gap-2 text-sm">{job.hold && !wait ? <><PauseIcon aria-hidden="true" weight="fill" className="mt-0.5 size-4 shrink-0 text-working" /><span><span className="font-medium">{tx('Detenido.', 'On hold.')}</span> {job.hold}</span></> : wait}</p>}
        </header>
        <aside className="space-y-8 lg:order-last">
          <dl className="divide-y divide-line border-y border-line">
            <Row name={tx('Estado', 'Status')}>{status}</Row>
            <Row name={tx('Fecha', 'Due')}>{clock || job.closed ? <Due job={job} icon={false} bare /> : <span className="text-soft">{waits && job.days ? tx(`${job.days} días desde la aprobación`, `${job.days} days after approval`) : tx('Sin fecha', 'No date')}</span>}</Row>
            <Row name={tx('Equipo', 'Crew')}>{job.crew.length ? <ul className="space-y-1.5">{job.crew.map((c) => <li key={c} className="flex items-center gap-2"><Face id={c} className="size-5" />{view.people.find((p) => p.id === c)?.name}</li>)}</ul> : owner && !fixed ? <button type="button" className="font-medium text-brand hover:underline" onClick={() => setOpen('edit')}>{tx('Asignar a alguien', 'Assign someone')}</button> : <span className="text-soft">{tx('Sin asignar', 'Unassigned')}</span>}</Row>
            <Row name={tx('Cliente', 'Customer')}><span className="font-medium">{place.name}</span>{place.contact && <span className="block text-soft">{place.contact}</span>}
              {place.phone && <a href={`tel:${place.phone}`} className="mt-1.5 flex min-h-6 items-center gap-1.5 text-brand hover:underline pointer-coarse:min-h-10"><PhoneIcon aria-hidden="true" className="size-4 shrink-0" />{place.phone}</a>}
              {where && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`} target="_blank" rel="noreferrer" className="mt-0.5 flex min-h-6 items-start gap-1.5 text-brand hover:underline"><MapPinIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{where}</a>}
            </Row>
            {job.number && <Row name={tx('Número', 'Number')}>{job.number}</Row>}
          </dl>
          {owner && <div className="max-lg:hidden"><Money id={id} onEstimate={setEstimate} onInvoice={setInvoice} /></div>}
          <div className="max-lg:hidden"><Files job={id} fixed={fixed} /></div>
        </aside>
        <div className="min-w-0 space-y-8">
          {job.about && <p className="max-w-prose whitespace-pre-line">{job.about}</p>}
          {full?.note && <p className="flex items-start gap-2 rounded-lg bg-muted px-4 py-3 text-sm whitespace-pre-line"><LockSimpleIcon aria-label={tx('Nota privada', 'Private note')} className="mt-0.5 size-4 shrink-0 text-soft" />{full.note}</p>}
          <Tasks job={job} fixed={fixed} />
          <Part title={tx('Visitas', 'Visits')} count={visits.length || undefined} action={!fixed && (owner ? <Button look="quiet" size="sm" icon="plus" onClick={() => setOpen('plan')}>{tx('Planificar', 'Plan')}</Button> : <Button look="quiet" size="sm" icon="plus" onClick={() => setOpen('report')}>{tx('Reporte', 'Report')}</Button>)}>
            {visits.length ? <Rows>{visits.map((v) => <VisitEntry key={v.id} visit={v} fixed={fixed} />)}</Rows> : <Quiet>{owner ? tx('Planifica la primera visita para que el equipo la vea en su agenda.', 'Plan the first visit so the crew sees it on their schedule.') : tx('Todavía no hay visitas.', 'No visits yet.')}</Quiet>}
          </Part>
          {owner && <div className="lg:hidden"><Money id={id} onEstimate={setEstimate} onInvoice={setInvoice} /></div>}
          <div className="lg:hidden"><Files job={id} fixed={fixed} /></div>
          <Activity job={id} />
        </div>
      </div>
      {estimate && <EstimateSheet key={estimate} id={estimate} job={id} onClose={() => setEstimate(null)} />}
      {invoice && <InvoiceSheet key={invoice} id={invoice} job={id} onClose={() => setInvoice(null)} />}
      {open === 'edit' && <JobSheet order={full} onClose={close} />}
      {open === 'plan' && <PlanSheet job={id} onClose={close} />}
      {open === 'report' && <ReportSheet job={id} onClose={close} />}
      {open === 'hold' && <HoldSheet job={job} onClose={close} />}
      {open === 'cancel' && <Ask title={tx('Cancelar el trabajo', 'Cancel the job')} yes={tx('Cancelar trabajo', 'Cancel job')} action={{ do: 'cancelOrder', id }} onClose={close}>{tx('El equipo deja de verlo. Puedes abrirlo otra vez. Si tiene una factura enviada, anúlala primero.', 'The crew stops seeing it. You can reopen it later. If you sent an invoice for it, void that first.')}{pending && tx(' El estimado sin respuesta se retira.', ' This also withdraws the unanswered estimate.')}</Ask>}
    </>
  )
}
