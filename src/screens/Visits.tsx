import { useState } from 'react'
import { addDays } from '../domain/time'
import type { Visit } from '../domain/types'
import { waiting } from '../domain/work'
import { useLabels } from '../labels'
import { useLang } from '../lang'
import { ReportSheet } from '../sheets/VisitSheets'
import { useStore } from '../store'
import { Button, Empty, Head } from '../ui/kit'

/** One visit in a list. The button is the next thing to do with it. */
export function VisitRow({ visit }: { visit: Visit }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { hour } = useLabels()
  const [open, setOpen] = useState(false)
  const order = view.orders.find((o) => o.id === visit.job)!
  const place = view.places.find((p) => p.id === order.place)
  const due = visit.report === null && visit.day <= today
  return (
    <div className="row sm:grid-cols-[6rem_minmax(0,1fr)_auto] sm:items-start">
      <span className="font-semibold whitespace-nowrap">{visit.time ? hour(visit.time) : tx('Sin hora', 'No time')}</span>
      <div className="min-w-0">
        <a href={`#orden-${order.id}`} className="font-semibold underline-offset-4 hover:underline">{order.title}</a>
        <p className="text-small text-soft">{[place?.name, place?.town].filter(Boolean).join(', ')} · {visit.people.map((id) => view.people.find((p) => p.id === id)?.name.split(' ')[0]).join(', ') || tx('Nadie asignado', 'Nobody assigned')}</p>
        {visit.report === null && waiting(order) && <p className="text-small">{tx('El cliente no lo ha aprobado. Solo se va a ver y medir.', 'The client has not approved it yet. This visit is only to look and measure.')}</p>}
        {(visit.report ?? visit.plan) && <p className="mt-1">{visit.report ?? visit.plan}</p>}
      </div>
      {due && <Button look={visit.day < today ? 'main' : 'plain'} onClick={() => setOpen(true)}>{tx('Escribir reporte', 'Write report')}</Button>}
      {visit.report !== null && <span className="text-small text-soft">{tx('Con reporte', 'Reported')}</span>}
      {open && <ReportSheet job={order.id} visit={visit} onClose={() => setOpen(false)} />}
    </div>
  )
}

export const byTime = (a: Visit, b: Visit) => (a.time ?? '99').localeCompare(b.time ?? '99')

export function Visits() {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { full, short } = useLabels()
  const monday = addDays(today, -((new Date(Date.parse(today)).getUTCDay() + 6) % 7))
  const [start, setStart] = useState(monday)
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((day) => ({ day, visits: view.visits.filter((v) => v.day === day).sort(byTime) })).filter((d) => d.visits.length)
  return (
    <>
      <Head title={tx('Visitas', 'Visits')}>
        <div className="flex gap-2">
          <Button icon="back" aria-label={tx('Semana anterior', 'Previous week')} onClick={() => setStart(addDays(start, -7))} />
          <Button disabled={start === monday} className="disabled:text-soft" onClick={() => setStart(monday)}>{tx('Esta semana', 'This week')}</Button>
          <Button icon="next" aria-label={tx('Semana siguiente', 'Next week')} onClick={() => setStart(addDays(start, 7))} />
        </div>
      </Head>
      <p className="border-b border-ink pb-3 text-soft">{short(start)} {tx('a', 'to')} {short(addDays(start, 6))}</p>
      {days.map(({ day, visits }) => (
        <section key={day} className="pt-6"><h2 className="border-b border-ink pb-2 first-letter:uppercase">{day === today ? tx('Hoy, ', 'Today, ') : ''}{full(day)}</h2><div className="rows">{visits.map((v) => <VisitRow key={v.id} visit={v} />)}</div></section>
      ))}
      {!days.length && <Empty>{tx('No hay visitas esta semana. Se planifican desde la página de cada orden.', 'No visits this week. Plan them from each order’s page.')}</Empty>}
    </>
  )
}
