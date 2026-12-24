import { useState } from 'react'
import { approvedOf, billedOf, estimateState, invoiceState, leftToBill, paidOf, totalOf } from '../domain/money'
import type { CrewOrder, Visit } from '../domain/types'
import { clockOf, isOpen, phaseOf, tasksOf, visitsOf, waiting } from '../domain/work'
import { useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { EstimateSheet } from '../sheets/EstimateSheet'
import { InvoiceSheet } from '../sheets/InvoiceSheet'
import { OrderSheet } from '../sheets/OrderSheet'
import { PlanSheet, ReportSheet } from '../sheets/VisitSheets'
import { newId, useStore } from '../store'
import { Icon } from '../ui/Icon'
import { Ask, Button, Cell, Empty, Part, Sheet, Tick, useSave } from '../ui/kit'
import { Clock } from './Orders'

function Tasks({ id }: { id: string }) {
  const { view } = useStore()
  const { tx } = useLang()
  const { short } = useLabels()
  const { save, busy, trouble } = useSave()
  const [what, setWhat] = useState('')
  const [fresh, setFresh] = useState(newId)
  const tasks = tasksOf(view, id)
  const order = view.orders.find((o) => o.id === id)!
  const fixed = !isOpen(order)
  return (
    <Part title={tx('Tareas', 'Tasks')} action={<span className="text-soft">{tasks.filter((t) => t.done).length}/{tasks.length}</span>}>
      <div className="rows">
        {tasks.map((t) => (
          <div key={t.id} className="flex items-center justify-between gap-2">
            <Tick checked={!!t.done} disabled={fixed || waiting(order)} onChange={(done) => void save({ do: 'setTask', id: t.id, done })}>
              {t.what}{t.done && <span className="block text-small text-soft">{view.people.find((p) => p.id === t.doneBy)?.name}, {short(t.done)}</span>}
            </Tick>
            {view.owner && !fixed && !t.done && <Button look="quiet" icon="close" aria-label={tx(`Quitar ${t.what}`, `Remove ${t.what}`)} onClick={() => save({ do: 'removeTask', id: t.id })} />}
          </div>
        ))}
      </div>
      {!tasks.length && <Empty>{tx('Esta orden no tiene tareas.', 'This order has no tasks.')}</Empty>}
      {view.owner && !fixed && (
        <form className="mt-3 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (what.trim() && await save({ do: 'addTask', id: fresh, job: id, what: what.trim() })) { setWhat(''); setFresh(newId()) } }}>
          <input className="field" aria-label={tx('Nueva tarea', 'New task')} placeholder={tx('Nueva tarea', 'New task')} maxLength={200} value={what} onChange={(e) => setWhat(e.target.value)} />
          <Button type="submit" busy={busy}>{tx('Añadir', 'Add')}</Button>
        </form>
      )}
      {trouble}
    </Part>
  )
}

function VisitEntry({ visit, fixed }: { visit: Visit; fixed: boolean }) {
  const { view, today, photo } = useStore()
  const { tx } = useLang()
  const { full, hour } = useLabels()
  const [open, setOpen] = useState<'report' | 'plan' | 'remove' | null>(null)
  const photos = view.photos.filter((p) => p.visit === visit.id)
  const names = visit.people.map((id) => view.people.find((p) => p.id === id)?.name).join(', ')
  const mayWrite = !fixed && visit.day <= today && (view.owner || !visit.by || visit.by === view.me.id)
  const close = () => setOpen(null)
  const [shown, setShown] = useState<string | null>(null)
  return (
    <article className="py-4">
      <h3 className="font-semibold first-letter:uppercase">{full(visit.day)}{visit.time && `, ${hour(visit.time)}`}</h3>
      <p className="text-small text-soft">{visit.report === null ? tx('Planificada', 'Planned') : tx('Hecha', 'Done')} · {names || tx('Nadie asignado', 'Nobody assigned')}</p>
      {(visit.report ?? visit.plan) && <p className="mt-2 whitespace-pre-line">{visit.report ?? visit.plan}</p>}
      {photos.length > 0 && <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">{photos.map((p, i) => <button key={p.id} type="button" onClick={() => setShown(p.id)}><img src={photo(p.id)} loading="lazy" alt={tx(`Foto ${i + 1} de la visita`, `Visit photo ${i + 1}`)} className="aspect-square w-full border border-rule object-cover" /></button>)}</div>}
      <div className="mt-2 -ml-2 flex flex-wrap gap-x-2">
        {mayWrite && <Button look="quiet" onClick={() => setOpen('report')}>{visit.report === null ? tx('Escribir reporte', 'Write report') : tx('Corregir reporte o añadir fotos', 'Edit report or add photos')}</Button>}
        {view.owner && !fixed && visit.report === null && <Button look="quiet" onClick={() => setOpen('plan')}>{tx('Cambiar', 'Change')}</Button>}
        {view.owner && !fixed && <Button look="quiet" onClick={() => setOpen('remove')}>{tx('Quitar', 'Remove')}</Button>}
      </div>
      {open === 'report' && <ReportSheet job={visit.job} visit={visit} onClose={close} />}
      {shown && <Sheet title={tx('Foto', 'Photo')} onClose={() => setShown(null)} footer={<Button onClick={() => setShown(null)}>{tx('Cerrar', 'Close')}</Button>}><img src={photo(shown)} alt={tx('Foto de la visita', 'Visit photo')} className="mx-auto max-h-[70dvh] max-w-full" /></Sheet>}
      {open === 'plan' && <PlanSheet job={visit.job} visit={visit} onClose={close} />}
      {open === 'remove' && <Ask title={tx('Quitar la visita', 'Remove the visit')} yes={tx('Quitar visita', 'Remove visit')} action={{ do: 'removeVisit', id: visit.id }} onClose={close}>{tx('Se borran también su reporte y sus fotos. No se puede deshacer.', 'Its report and photos are deleted too. This can’t be undone.')}</Ask>}
    </article>
  )
}

function Estimates({ id, onOpen }: { id: string; onOpen: (id: string) => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { estimate: words, short } = useLabels()
  const { save, trouble } = useSave()
  const owner = view.owner!
  const order = owner.orders.find((o) => o.id === id)!
  const estimates = owner.estimates.filter((e) => e.job === id)
  return (
    <Part title={tx('Estimados', 'Estimates')} action={isOpen(order) && <Button look="quiet" icon="plus" onClick={() => onOpen(newId())}>{tx('Nuevo estimado', 'New estimate')}</Button>}>
      <p className="border-b border-rule py-2.5 text-small text-soft">{tx('Solo tú ves esta parte.', 'Only you see this part.')}</p>
      <div className="rows">
        {estimates.map((e) => { const state = estimateState(e); const day = e.answered ?? e.sent; return (
          <button key={e.id} type="button" className="row w-full grid-cols-[minmax(0,1fr)_auto] text-left" onClick={() => onOpen(e.id)}>
            <span><span className="block font-semibold">{e.number ?? tx('Sin número', 'No number')}</span><span className="line-clamp-2 text-small text-soft">{e.what}</span></span>
            <span className="text-right"><span className="block font-semibold">{usd(totalOf(e))}</span><span className={`block text-small ${state === 'approved' ? 'font-semibold text-teal' : 'text-soft'}`}>{words[state]}</span>{day && <span className="block text-small text-soft">{short(day)}</span>}</span>
          </button>
        ) })}
      </div>
      {!estimates.length && <Empty>{tx('Todavía no hay estimados.', 'No estimates yet.')}</Empty>}
      {waiting(order) && <Button className="mt-3" onClick={() => save({ do: 'startOrder', id, day: today })}>{tx('Empezar sin la aprobación', 'Start without the approval')}</Button>}
      {phaseOf(view, order) === 'todo' && approvedOf(owner, id) === null && <Button look="quiet" className="-ml-2" onClick={() => save({ do: 'holdOrder', id })}>{tx('Esperar la aprobación del cliente', 'Wait for the client’s approval')}</Button>}
      {trouble}
    </Part>
  )
}

function Money({ id }: { id: string }) {
  const { view: { owner }, today } = useStore()
  const { tx } = useLang()
  const { invoice: words, short } = useLabels()
  const [open, setOpen] = useState<string | null>(null)
  if (!owner) return null
  const order = owner.orders.find((o) => o.id === id)!
  const invoices = owner.invoices.filter((i) => i.job === id)
  const billed = usd(billedOf(owner, id))
  const approved = approvedOf(owner, id)
  return (
    <Part title={tx('Facturas', 'Invoices')} action={order.stage !== 'cancelled' && <Button look="quiet" icon="plus" onClick={() => setOpen(newId())}>{tx('Nueva factura', 'New invoice')}</Button>}>
      <p className="border-b border-rule py-2.5 text-small text-soft">{tx('Solo tú ves esta parte.', 'Only you see this part.')}{order.limit !== null && ` ${tx('Precio sugerido', 'Suggested price')}: ${usd(order.limit)}.`}{approved !== null ? ` ${tx('Lo aprobado y lo facturado van sin IVU.', 'Approved and billed amounts are before tax.')}` : order.limit !== null && ` ${tx('Facturado', 'Billed')}: ${billed}.`}</p>
      {approved !== null && <dl className="boxes mt-3 grid-cols-2 sm:grid-cols-3">
        <Cell label={tx('Aprobado', 'Approved')}>{usd(approved)}</Cell>
        <Cell label={tx('Facturado', 'Billed')}>{billed}</Cell>
        <Cell className="col-span-2 sm:col-span-1" label={tx('Por facturar', 'Left to bill')}>{usd(leftToBill(owner, id)!)}</Cell>
      </dl>}
      <div className="rows">
        {invoices.map((i) => { const state = invoiceState(owner.payments, i, today); return (
          <button key={i.id} type="button" className="row w-full grid-cols-[minmax(0,1fr)_auto] text-left" onClick={() => setOpen(i.id)}>
            <span><span className="block font-semibold">{i.number ?? tx('Borrador', 'Draft')}</span><span className="line-clamp-2 text-small text-soft">{i.what}</span></span>
            <span className="text-right"><span className="block font-semibold">{usd(totalOf(i))}</span><span className={`block text-small ${state === 'late' ? 'font-semibold text-bad' : 'text-soft'}`}>{state === 'partial' || (state === 'late' && paidOf(owner.payments, i.id)) ? `${words[state]}, ${tx('pagado', 'paid')} ${usd(paidOf(owner.payments, i.id))}` : words[state]}{i.sent && state !== 'void' ? ` · ${short(i.sent)}` : ''}</span></span>
          </button>
        ) })}
      </div>
      {!invoices.length && <Empty>{tx('Todavía no hay facturas.', 'No invoices yet.')}</Empty>}
      {open && <InvoiceSheet key={open} id={open} job={id} onClose={() => setOpen(null)} />}
    </Part>
  )
}

/** How long the work may take. With an estimate the days start on the day it was approved. */
function Time({ order }: { order: CrewOrder }) {
  const { today } = useStore()
  const { tx } = useLang()
  const { withYear } = useLabels()
  const clock = clockOf(order, today)
  const noLimit = tx('Sin límite', 'No limit')
  const small = (text: string) => <span className="block text-small font-normal text-soft">{text}</span>
  if (waiting(order) && order.days) return <>{order.days} {order.days === 1 ? tx('día', 'day') : tx('días', 'days')}{small(tx('Empiezan a contar con la aprobación', 'They start counting with the approval'))}</>
  if (!clock) return <>{noLimit}{small(withYear(order.started ?? order.issued))}</>
  return <>{order.closed ? tx(`Tomó ${clock.day} de ${clock.days} días`, `Took ${clock.day} of ${clock.days} days`) : <Clock order={order} />}{small(`${withYear(clock.start)} ${tx('a', 'to')} ${withYear(clock.end)}`)}</>
}

export function OrderPage({ id }: { id: string }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { phase, short } = useLabels()
  const { save, trouble } = useSave()
  const [open, setOpen] = useState<'edit' | 'plan' | 'report' | 'cancel' | null>(null)
  const [estimate, setEstimate] = useState<string | null>(null)
  const order = view.orders.find((o) => o.id === id)
  const back = <a href="#ordenes" className="btn btn-quiet -ml-2 mb-3"><Icon name="back" />{view.owner ? tx('Órdenes', 'Orders') : tx('Mis trabajos', 'My jobs')}</a>
  if (!order) return <>{back}<h1>{tx('Esta orden no está aquí', 'This order isn’t here')}</h1><Empty>{tx('Se quitó, o no estás asignado a ella.', 'It was removed, or you are not assigned to it.')}</Empty></>
  const place = view.places.find((p) => p.id === order.place)!
  const visits = visitsOf(view, id).reverse()
  const now = phaseOf(view, order)
  const waits = waiting(order)
  const estimates = view.owner?.estimates.filter((e) => e.job === id) ?? []
  const pending = estimates.find((e) => estimateState(e) === 'pending')
  const draft = estimates.find((e) => !e.sent)
  const missing = !view.owner ? tx('El cliente todavía no ha aprobado este trabajo. Puedes ir a ver y medir, pero no empieces las tareas.', 'The client has not approved this job yet. You can go to look and measure, but don’t start the tasks.')
    : pending ? tx(`Falta la respuesta del cliente al estimado ${pending.number}, enviado el ${short(pending.sent!)}.`, `The client has not answered estimate ${pending.number}, sent ${short(pending.sent!)}.`)
    : draft ? tx('El estimado está en borrador. Falta enviárselo al cliente.', 'The estimate is a draft. It still has to go to the client.')
    : estimates.at(-1)?.answer === 'declined' ? tx('El cliente no aprobó el estimado. Haz otro para seguir.', 'The client declined the estimate. Make another to go on.')
    : tx('Falta el estimado. El trabajo empieza cuando el cliente lo apruebe.', 'The estimate is missing. Work starts when the client approves it.')
  const fixed = !isOpen(order)
  const close = () => setOpen(null)
  const where = [place.address, place.town].filter(Boolean).join(', ')
  const note = view.owner?.orders.find((o) => o.id === id)?.note
  return (
    <>
      {back}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-2xl"><p className="text-soft">{tx('Orden', 'Order')} {order.number}</p><h1>{order.title}</h1>{waits && <p className="mt-2">{missing}</p>}</div>
        <div className="flex flex-wrap gap-2">
          {view.owner && !fixed && <Button onClick={() => setOpen('edit')}>{tx('Editar', 'Edit')}</Button>}
          {view.owner && order.stage === 'review' && <Button onClick={() => save({ do: 'reopenOrder', id })}>{tx('Falta algo', 'Not ready yet')}</Button>}
          {view.owner && waits && <Button look="main" onClick={() => setEstimate((pending ?? draft)?.id ?? newId())}>{pending ? tx('Anotar respuesta', 'Record the answer') : draft ? tx('Terminar estimado', 'Finish the estimate') : tx('Hacer estimado', 'Make an estimate')}</Button>}
          {view.owner && !fixed && !waits && <Button look={order.stage === 'review' ? 'main' : 'plain'} onClick={() => save({ do: 'closeOrder', id, day: today })}>{tx('Cerrar trabajo', 'Close job')}</Button>}
          {view.owner && fixed && <Button onClick={() => save({ do: 'reopenOrder', id })}>{tx('Abrir otra vez', 'Open again')}</Button>}
          {!view.owner && order.stage === 'open' && !waits && <Button onClick={() => save({ do: 'askReview', id })}>{tx('Listo para revisar', 'Ready for review')}</Button>}
        </div>
      </div>
      {trouble}
      <dl className="boxes mb-9 grid-cols-2 lg:grid-cols-4">
        <Cell label={tx('Estado', 'Status')}>{phase[now]}{order.closed && `, ${short(order.closed)}`}</Cell>
        <Cell label={tx('Tiempo', 'Time')}><Time order={order} /></Cell>
        <Cell className="col-span-2 sm:col-span-1" label={tx('Lugar', 'Place')}>{place.name}{where && <a className="block text-small font-normal text-teal underline underline-offset-4" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${where}, Puerto Rico`)}`} target="_blank" rel="noreferrer">{where}</a>}{place.phone && <span className="block text-small font-normal"><a className="text-teal underline underline-offset-4" href={`tel:${place.phone}`}>{place.phone}</a>{place.contact && `, ${place.contact}`}</span>}</Cell>
        <Cell className="col-span-2 sm:col-span-1" label={tx('Equipo', 'Crew')}>{order.crew.map((c) => view.people.find((p) => p.id === c)?.name).join(', ') || tx('Sin asignar', 'Unassigned')}</Cell>
        {order.about && <Cell className="col-span-2 lg:col-span-4" label={tx('Qué hay que hacer', 'What to do')}><span className="font-normal whitespace-pre-line">{order.about}</span></Cell>}
        {note && <Cell className="col-span-2 lg:col-span-4" label={tx('Nota privada, solo para ti', 'Private note, only for you')}><span className="font-normal whitespace-pre-line">{note}</span></Cell>}
      </dl>
      <div className="grid gap-9 lg:grid-cols-2 lg:gap-12">
        <div className="space-y-9"><Tasks id={id} />{view.owner && <><Estimates id={id} onOpen={setEstimate} /><Money id={id} /></>}</div>
        <Part title={tx('Visitas', 'Visits')} action={!fixed && <div className="flex">{view.owner && <Button look="quiet" onClick={() => setOpen('plan')}>{tx('Planificar', 'Plan')}</Button>}<Button look="quiet" icon="plus" onClick={() => setOpen('report')}>{tx('Reporte', 'Report')}</Button></div>}>
          <div className="rows">{visits.map((v) => <VisitEntry key={v.id} visit={v} fixed={fixed} />)}</div>
          {!visits.length && <Empty>{tx('Todavía no hay visitas.', 'No visits yet.')}</Empty>}
        </Part>
      </div>
      {view.owner && !fixed && <p className="mt-10"><Button look="quiet" className="-ml-2 text-bad!" onClick={() => setOpen('cancel')}>{tx('Cancelar esta orden', 'Cancel this order')}</Button></p>}
      {estimate && <EstimateSheet key={estimate} id={estimate} job={id} onClose={() => setEstimate(null)} />}
      {open === 'edit' && <OrderSheet order={view.owner!.orders.find((o) => o.id === id)} onClose={close} />}
      {open === 'plan' && <PlanSheet job={id} onClose={close} />}
      {open === 'report' && <ReportSheet job={id} onClose={close} />}
      {open === 'cancel' && <Ask title={tx('Cancelar la orden', 'Cancel the order')} yes={tx('Cancelar orden', 'Cancel order')} action={{ do: 'cancelOrder', id }} onClose={close}>{tx('El equipo deja de verla. Puedes abrirla otra vez después. Si tiene una factura enviada, anúlala primero.', 'The crew stops seeing it. You can open it again later. If it has a sent invoice, void it first.')}{pending && tx(' El estimado sin respuesta queda retirado.', ' The unanswered estimate is withdrawn.')}</Ask>}
    </>
  )
}
