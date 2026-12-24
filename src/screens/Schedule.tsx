import { useState } from 'react'
import { addDays } from '../domain/time'
import type { Visit } from '../domain/types'
import { waiting } from '../domain/work'
import { useLabels } from '../labels'
import { useLang } from '../lang'
import { cn } from '../lib/utils'
import { ReportSheet } from '../sheets/VisitSheets'
import { useStore } from '../store'
import { Bar, Faces } from '../ui/bits'
import { Button } from '../ui/kit'

/** One visit in a list. The button is the next thing to do with it. */
export function VisitRow({ visit }: { visit: Visit }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { hour, short } = useLabels()
  const [open, setOpen] = useState(false)
  const job = view.orders.find((o) => o.id === visit.job)!
  const place = view.places.find((p) => p.id === job.place)
  const due = visit.report === null && visit.day <= today
  return (
    <div className="grid grid-cols-[4.75rem_minmax(0,1fr)_auto] gap-x-3 px-4 py-3.5">
      <span className="text-sm font-medium tabular-nums">{visit.day < today && visit.report === null ? <span className="text-bad">{short(visit.day)}</span> : visit.time ? hour(visit.time) : tx('Sin hora', 'Any time')}</span>
      <div className="min-w-0">
        <a href={`#job-${job.id}`} className="text-sm font-medium hover:underline">{job.title}</a>
        <p className="mt-0.5 text-xs text-soft">{[place?.name, place?.address].filter(Boolean).join(', ')}</p>
        {(visit.report ?? visit.plan) && <p className="mt-1.5 text-sm">{visit.report ?? visit.plan}</p>}
        {visit.report === null && waiting(job) && <p className="mt-1.5 text-sm">{tx('Solo para ver y medir. El cliente no lo ha aprobado.', 'Look and measure only. The customer hasn’t approved it.')}</p>}
        {due && <Button size="sm" className="mt-3" look={visit.day < today ? 'main' : 'plain'} onClick={() => setOpen(true)}>{tx('Escribir reporte', 'Write report')}</Button>}
      </div>
      <Faces ids={visit.people} />
      {open && <ReportSheet job={job.id} visit={visit} onClose={() => setOpen(false)} />}
    </div>
  )
}

export const byTime = (a: Visit, b: Visit) => (a.time ?? '99').localeCompare(b.time ?? '99')

export function Schedule() {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { weekday, short, hour, full } = useLabels()
  const monday = addDays(today, -((new Date(Date.parse(today)).getUTCDay() + 6) % 7))
  const [start, setStart] = useState(monday)
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((day) => ({ day, visits: view.visits.filter((v) => v.day === day).sort(byTime) }))
  return (
    <div className="flex min-h-full flex-col">
      <Bar title={<h1>{tx('Agenda', 'Schedule')} <span className="hidden text-base font-normal tracking-normal text-soft sm:inline">{short(start)} {tx('al', 'to')} {short(addDays(start, 6))}</span></h1>}>
        <Button look="quiet" icon="before" aria-label={tx('Semana anterior', 'Previous week')} onClick={() => setStart(addDays(start, -7))} />
        <Button disabled={start === monday} onClick={() => setStart(monday)}>{tx('Esta semana', 'This week')}</Button>
        <Button look="quiet" icon="next" aria-label={tx('Semana siguiente', 'Next week')} onClick={() => setStart(addDays(start, 7))} />
      </Bar>
      <div className="hidden grow grid-cols-7 divide-x divide-line lg:grid">
        {days.map(({ day, visits }) => (
          <section key={day} aria-label={full(day)} className={cn('min-w-0 p-2', day === today && 'bg-brand-wash/50')}>
            <h2 className={cn('px-1.5 pt-1 pb-3 text-sm', day === today ? 'text-brand' : 'font-medium text-soft')}>{weekday(day)}</h2>
            <div className="space-y-2">{visits.map((v) => { const job = view.orders.find((o) => o.id === v.job)!; return (
              <a key={v.id} href={`#job-${v.job}`} className="block space-y-1.5 rounded-md border border-transparent bg-white p-2.5 shadow-card hover:shadow-lift"><span className="flex items-center justify-between gap-1 text-xs text-soft tabular-nums">{v.time ? hour(v.time) : tx('Sin hora', 'Any time')}<Faces ids={v.people} max={2} /></span><span className="block text-sm/5 font-medium">{job.title}</span><span className="block text-xs text-soft">{view.places.find((p) => p.id === job.place)?.name}</span></a>
            ) })}</div>
          </section>
        ))}
      </div>
      <div className="space-y-6 px-4 py-5 lg:hidden">
        {days.filter((d) => d.visits.length || d.day === today).map(({ day, visits }) => <section key={day}><h2 className={cn('mb-2', day === today && 'text-brand')}>{day === today ? tx('Hoy', 'Today') : full(day)}</h2>{visits.length ? <div className="divide-y divide-line rounded-lg border border-transparent bg-white shadow-card">{visits.map((v) => <VisitRow key={v.id} visit={v} />)}</div> : <p className="text-sm text-soft">{tx('Sin visitas.', 'No visits.')}</p>}</section>)}
      </div>
    </div>
  )
}
