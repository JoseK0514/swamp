import { CaretRightIcon, CheckCircleIcon, WarningIcon } from '@phosphor-icons/react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { byTime, clashesAhead, scheduleOf, type Clash } from '../domain/attention'
import { addDays } from '../domain/time'
import { RECENT, runs, type Visit } from '../domain/types'
import { alone, isOpen, lateBy, waiting } from '../domain/work'
import { useLabels } from '../labels'
import { useLang } from '../lang'
import { cn } from '../lib/utils'
import { ReportSheet } from '../sheets/VisitSheets'
import { current } from '../older'
import { useStore, With } from '../store'
import { Bar, MapLink, Names, PhoneLink, Quiet, ReportWords, Rows } from '../ui/bits'
import { useSettle } from '../ui/flow'
import { Button } from '../ui/kit'
import { TryAgain, useOlder } from '../ui/Older'
import { useKept } from '../ui/place'
import { WaitRows } from '../ui/Waiting'
import { Hold } from './Jobs'

/** One visit, in a list or in a day of the week (`small`). With a report it is finished, so it is quieter and leaves out how to get there. `next` is one of another day, among those of today. `clashes` are the ones of the whole list. */
export function VisitRow({ visit, clashes, dated, next, small, onReport }: { visit: Visit; clashes: Clash[]; dated?: boolean; next?: boolean; small?: boolean; onReport?: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { short, late: daysLate, words } = useLabels()
  const job = view.orders.find((o) => o.id === visit.job)!
  const place = view.places.find((p) => p.id === job.place)
  const done = visit.report !== null
  const late = !done && job.stage === 'open' ? lateBy(view, job, today) : 0
  const missing = !done && visit.day < today && isOpen(job)
  const changed = done ? null : words.changed(visit), off = !!visit.was[view.me.id]?.off
  const clash = done ? undefined : clashes.find((c) => c.visits.includes(visit.id))
  const at = useSettle<HTMLDivElement>(`${done} ${visit.day} ${visit.time} ${visit.minutes} ${visit.people}`)
  return (
    <div ref={at} className={cn('relative text-sm', small ? cn('rounded-md border border-transparent p-2.5', done ? 'bg-muted' : 'bg-white shadow-card hover:shadow-lift') : 'px-4 py-3.5 hover:bg-muted/60')}>
      <p className="flex flex-wrap items-center justify-between gap-x-3">
        <span className={cn('inline-flex items-center gap-1.5 text-balance tabular-nums', done ? 'text-soft' : 'font-medium')}>{done && <CheckCircleIcon aria-hidden="true" weight="fill" className="size-4 text-brand" />}{[next ? words.nextVisitLine({ ...visit, time: null }) : dated && short(visit.day), visit.time ? words.hours({ time: visit.time, minutes: visit.minutes }) : !next && tx('Sin hora', 'Any time')].filter(Boolean).join(', ')}</span>
        {alone(view) === null && <span className="text-xs text-soft"><Names ids={visit.people} /></span>}
      </p>
      {changed && <p className="font-medium">{changed}</p>}
      <a href={`#job-${job.id}`} className={cn('mt-1 flex items-start justify-between gap-2 outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-brand', small ? 'after:rounded-md' : 'text-[0.9375rem]', !done && 'font-semibold')}><span className="min-w-0 wrap-anywhere">{job.title}</span><CaretRightIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-soft" /></a>
      {!!late && <p className="font-medium text-bad">{daysLate(late)}</p>}
      {clash && <p className="flex items-start gap-1.5"><WarningIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span className="min-w-0">{words.clashAt(clash, visit.id)}</span></p>}
      {!done && <Hold job={job} />}
      {place && <p className="text-soft">{place.name}</p>}
      {!done && !off && place && <p className="flex flex-wrap gap-x-5"><MapLink place={place} short={small} /><PhoneLink place={place} /></p>}
      {done ? <p className={cn('mt-1.5', small && 'line-clamp-4')}><span className="block text-xs font-medium text-soft">{tx('Informe', 'Report')}</span><ReportWords visit={visit} /></p> : !off && visit.plan && <p className="mt-1.5">{visit.plan}</p>}
      {!done && !off && waiting(job) && <p className="mt-1.5">{tx('Solo para ver y medir. El cliente no ha aprobado el trabajo.', 'Look and measure only. The customer hasn’t approved the job.')}</p>}
      {missing && !dated && <p className="mt-1.5 font-medium text-bad">{tx('Falta el informe', 'Report missing')}</p>}
      {onReport && !done && !off && visit.day <= today && isOpen(job) && <Button size="sm" className="relative z-1 mt-2.5" onClick={onReport}>{tx('Escribir informe', 'Write report')}</Button>}
    </div>
  )
}

export function Schedule() {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { weekday, short, full } = useLabels()
  const monday = addDays(today, -((new Date(Date.parse(today)).getUTCDay() + 6) % 7))
  const [start, setStart] = useKept('week', monday)
  // Here and not in its row: the row changes once the report is saved, and its photos are still on their way.
  const [report, setReport] = useState<Visit | null>(null)
  const from = short(start), to = short(addDays(start, 6))
  // Before that day there are also visits of older jobs.
  const older = useOlder(start <= addDays(today, -RECENT) ? { week: start } : null), was = older.list && { ...older.list.view, orders: older.jobs }
  const past = was ? scheduleOf(was, today).filter((v) => was.orders.some((o) => o.id === v.job)) : [], here = new Set(current(view, view.orders).map((o) => o.id))
  const visits = [...scheduleOf(view, today).filter((v) => here.has(v.job)), ...past].sort(byTime)
  const clashes = useMemo(() => clashesAhead(view, today), [view, today])
  const row = (v: Visit, more: { small?: boolean; onReport?: () => void }) => (was && past.includes(v) ? <With key={v.id} view={was}><VisitRow visit={v} clashes={clashes} {...more} /></With> : <VisitRow key={v.id} visit={v} clashes={clashes} {...more} />)
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((day) => ({ day, visits: visits.filter((v) => v.day === day) }))
  const any = days.some((d) => d.visits.length)
  // The days that passed stay above, and the page opens on today. Somebody who comes back finds it as it was.
  const now = useRef<HTMLElement>(null), title = useRef<HTMLHeadingElement>(null)
  const [opened, setOpened] = useKept('opened', false), drawn = useRef(start), moved = useRef(false)
  if (drawn.current !== start) moved.current = true
  const toToday = () => { if (now.current?.offsetParent && now.current.previousElementSibling) now.current.scrollIntoView() }
  useEffect(() => { if (!opened) { toToday(); setOpened(true) } }, [])
  // Another week starts at its top.
  useLayoutEffect(() => {
    if (drawn.current === start) return
    drawn.current = start
    document.getElementById('main')?.scrollTo(0, 0)
    scrollTo(0, 0)
    toToday()
  }, [start])
  // The button goes away, so the keyboard goes to the name of the week.
  const thisWeek = () => { title.current?.focus({ preventScroll: true }); setStart(monday) }
  const named = (day: string) => (day === today ? `${tx('Hoy', 'Today')}, ${full(day)}` : day === addDays(today, 1) ? `${tx('Mañana', 'Tomorrow')}, ${full(day)}` : full(day))
  return (
    <div className="flex min-h-full flex-col">
      <Bar title={<h1>{tx('Agenda', 'Schedule')}</h1>}>
        {/* Its room is always there. A phone has none, and shows it with the other week. */}
        <Button className={cn('max-sm:hidden', start === monday && 'invisible')} onClick={thisWeek}>{tx('Hoy', 'Today')}</Button>
        <div className="flex max-w-full min-w-0 items-center">
          <Button look="quiet" icon="before" aria-label={tx('Semana anterior', 'Previous week')} onClick={() => setStart(addDays(start, -7))} />
          <h2 ref={title} tabIndex={-1} aria-live="polite" className="w-34 text-center text-base outline-none">{tx(`${from} a ${to}`, `${from} to ${to}`)}</h2>
          <Button look="quiet" icon="next" aria-label={tx('Semana siguiente', 'Next week')} onClick={() => setStart(addDays(start, 7))} />
        </div>
      </Bar>
      <div key={start} className={cn('flex grow flex-col', moved.current && 'arrive')}>
      {start !== monday && <Button className="mx-4 mt-4 self-start sm:hidden" onClick={thisWeek}>{tx('Volver a esta semana', 'Back to this week')}</Button>}
      {older.failure && <div className="px-4 pt-6 md:px-6"><TryAgain failure={older.failure} more={older.more} /></div>}
      {older.waits ? <div className="max-w-2xl px-4 py-6 md:px-6"><WaitRows says={tx('Buscando las visitas', 'Looking for the visits')} count={3} /></div> : !any ? !older.failure && <div className="px-4 py-6 md:px-6"><Quiet>{tx(`No hay visitas del ${from} al ${to}.`, `No visits from ${from} to ${to}.`)}{runs(view.me) && tx(' Planea una desde un trabajo.', ' Plan one from a job.')}</Quiet></div> : <>
        <div className="hidden grow grid-cols-7 divide-x divide-line xl:grid">
          {days.map(({ day, visits }) => (
            <section key={day} aria-label={full(day)} className={cn('min-w-0 p-2', day === today && 'bg-brand-wash/50')}>
              <h3 className={cn('px-1.5 pt-1 pb-3 text-sm first-letter:uppercase', day === today ? 'font-semibold text-brand' : 'font-medium text-soft')}>{weekday(day)}</h3>
              <div className="space-y-2">{visits.map((v) => row(v, { small: true }))}</div>
            </section>
          ))}
        </div>
        <div className="max-w-2xl space-y-6 px-4 py-5 md:px-6 xl:hidden">
          {days.filter((d) => d.visits.length || d.day >= today).map(({ day, visits }) => <section key={day} ref={day === today ? now : undefined}><h3 className={cn('mb-2 font-semibold first-letter:uppercase', day === today && 'text-brand')}>{named(day)}</h3>{visits.length ? <Rows>{visits.map((v) => row(v, { onReport: () => setReport(v) }))}</Rows> : <p className="text-sm text-soft">{tx('Sin visitas.', 'No visits.')}</p>}</section>)}
        </div>
      </>}
      </div>
      {report && <ReportSheet job={report.job} visit={report} onClose={() => setReport(null)} />}
    </div>
  )
}
