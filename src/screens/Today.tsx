import { CalendarPlusIcon, CaretRightIcon, CheckCircleIcon, ClockIcon, FileTextIcon, HourglassMediumIcon, MagnifyingGlassIcon, PauseIcon, ReceiptIcon, UserPlusIcon, WarningIcon, type Icon as Picture } from '@phosphor-icons/react'
import { useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { moneyNow, needsOf, unreported, visitsNow, type Need } from '../domain/attention'
import { billedOf, leftToBill } from '../domain/money'
import { addDays } from '../domain/time'
import type { Task, Visit } from '../domain/types'
import { isOpen, phaseOf, tasksFor } from '../domain/work'
import { useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { cn } from '../lib/utils'
import { JobSheet } from '../sheets/JobSheet'
import { ReportSheet } from '../sheets/VisitSheets'
import { useStore } from '../store'
import { Bar, Part, Quiet, Rows, useAct } from '../ui/bits'
import { Button } from '../ui/kit'
import { JobRow } from './Jobs'
import { byTime, VisitRow } from './Schedule'

const LOOK: Record<Need['why'], Picture> = { review: MagnifyingGlassIcon, hold: PauseIcon, lateInvoice: WarningIcon, toBill: ReceiptIcon, estimate: FileTextIcon, declined: FileTextIcon, unassigned: UserPlusIcon, noVisit: CalendarPlusIcon, lateWork: ClockIcon, answer: HourglassMediumIcon }

/** More than these fit in one look only after asking for them. */
const MOST = 8

function NeedRow({ need }: { need: Need }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { short, late } = useLabels()
  const owner = view.owner!
  const job = view.orders.find((o) => o.id === need.job)!
  const draft = (all: { job: string; sent: string | null }[]) => all.some((x) => x.job === job.id && !x.sent)
  const said = (): string => {
    switch (need.why) {
      case 'lateInvoice': { const due = owner.invoices.find((i) => i.id === need.invoice)!.due!; return tx(`Cobra ${usd(need.owed)}. Venció el ${short(due)}`, `Collect ${usd(need.owed)}. It was due ${short(due)}`) }
      case 'lateWork': return late(need.days)
      case 'review': return tx('Revisa el trabajo', 'Check the finished work')
      case 'hold': return tx(`En pausa: ${job.hold}`, `On hold: ${job.hold}`)
      case 'toBill': return draft(owner.invoices) ? tx('Termina la factura', 'Finish the invoice') : billedOf(owner, job.id) > 0 ? tx(`Factura lo que falta: ${usd(leftToBill(owner, job.id)!)}`, `Bill the remaining ${usd(leftToBill(owner, job.id)!)}`) : tx('Haz la factura', 'Create the invoice')
      case 'estimate': return draft(owner.estimates) ? tx('Termina el estimado', 'Finish the estimate') : tx('Haz el estimado', 'Create the estimate')
      case 'declined': return tx('No aprobaron el estimado', 'They declined the estimate')
      case 'unassigned': return tx('Asigna a alguien', 'Assign someone')
      case 'noVisit': return tx('Planea la primera visita', 'Plan the first visit')
      case 'answer': { const sent = short(addDays(today, -need.days)); return tx(`Estimado sin respuesta desde el ${sent}`, `Estimate: no answer since ${sent}`) }
    }
  }
  const bad = need.why === 'lateWork' || need.why === 'lateInvoice'
  const Shape = LOOK[need.why]
  return (
    <a href={`#job-${job.id}`} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 -outline-offset-2 hover:bg-muted/60">
      <Shape aria-hidden="true" className={cn('size-5', bad ? 'text-bad' : 'text-soft')} />
      <span className="min-w-0 text-sm"><span className={cn('font-medium', need.why === 'hold' ? 'line-clamp-3' : 'block', bad && 'text-bad')}>{said()}</span><span className="block truncate text-soft max-[19rem]:whitespace-normal">{job.title}, {view.places.find((p) => p.id === job.place)?.name}</span></span>
      <CaretRightIcon aria-hidden="true" className="size-4 text-soft" />
    </a>
  )
}

/** Only the box finishes a task. The words open its job. */
function MyTask({ task, onFinish }: { task: Task; onFinish: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const day = useLabels().taskDay(task)
  const act = useAct()
  const job = view.orders.find((o) => o.id === task.job)!
  const set = async (done: boolean) => {
    if (!done) return void act({ do: 'setTask', id: task.id, done })
    onFinish()
    const open = { do: 'setTask' as const, id: task.id, done: false }
    // The first finished task starts the job, so taking it back takes that back too.
    void act({ do: 'setTask', id: task.id, done }, { said: tx('Tarea terminada', 'Task finished'), undo: phaseOf(job) === 'todo' ? [open, { do: 'moveOrder', id: job.id, to: 'todo', day: today }] : open })
  }
  return (
    <div className="flex items-center pl-1.5">
      <label className="grid size-11 shrink-0 place-items-center"><Checkbox checked={!!task.done} onCheckedChange={(on) => void set(on === true)} aria-label={task.what} className="size-5" /></label>
      <a href={`#job-${job.id}`} className="flex min-w-0 grow items-center gap-3 py-2.5 pr-4 pl-1.5 text-sm -outline-offset-2 hover:bg-muted/60">
        <span className="min-w-0 grow"><span className={cn('block font-medium', task.done && 'font-normal text-soft line-through')}>{task.what}</span><span className="block text-soft">{job.title}</span>{day && <span className={cn('block first-letter:uppercase', day.bad ? 'font-medium text-bad' : 'text-soft')}>{day.text}</span>}</span>
        <CaretRightIcon aria-hidden="true" className="size-4 shrink-0 text-soft" />
      </a>
    </div>
  )
}

/** The rows that a phone shows first come first, and a wide screen reads the same order, one column after the other. */
export function Today() {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { full } = useLabels()
  const [adding, setAdding] = useState(false)
  const [all, setAll] = useState(false)
  const [finished, setFinished] = useState<string[]>([])
  // Here and not in its row: the row goes away once the report is saved, and its photos are still on their way.
  const [report, setReport] = useState<Visit | null>(null)
  const owner = view.owner
  const mine = (people: string[]) => !!owner || people.includes(view.me.id)
  const now = visitsNow(view).filter((v) => v.day === today && mine(v.people)).sort(byTime)
  const missing = unreported(view, today).filter((v) => mine(v.people))
  const needs = owner ? needsOf(owner, today) : []
  const mineLeft = owner ? [] : tasksFor(view, view.me.id)
  // What was finished here keeps its place until the person leaves.
  const tasks = [...mineLeft, ...view.tasks.filter((t) => t.done && finished.includes(t.id))].sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || view.tasks.indexOf(a) - view.tasks.indexOf(b))
  const jobs = view.orders.filter(isOpen)
  const money = owner && moneyNow(owner, today)
  const visits = <>
    <Part title={tx('Agenda de hoy', 'Today’s schedule')} count={now.length || undefined}>{now.length ? <Rows>{now.map((v) => <VisitRow key={v.id} visit={v} onReport={() => setReport(v)} />)}</Rows> : <Quiet>{owner ? tx('Nadie tiene visitas hoy. Planea una desde un trabajo.', 'No one has a visit today. Plan one from a job.') : tx('No tienes visitas hoy.', 'You have no visits today.')}</Quiet>}</Part>
    {missing.length > 0 && <Part title={tx('Faltan informes', 'Missing reports')} count={missing.length}><Rows>{missing.map((v) => <VisitRow key={v.id} visit={v} dated onReport={() => setReport(v)} />)}</Rows></Part>}
  </>
  return (
    <>
      <Bar title={<h1>{tx('Hoy', 'Today')} <span className="hidden text-base font-normal tracking-normal text-soft sm:inline">{full(today)}</span></h1>}>{owner && <Button look="main" icon="plus" onClick={() => setAdding(true)}>{tx('Trabajo nuevo', 'New job')}</Button>}</Bar>
      <div className="grid max-w-6xl grid-cols-[minmax(0,1fr)] items-start gap-x-10 gap-y-8 px-4 py-6 md:px-6 lg:grid-cols-2">
        {owner ? <>
          <div className="space-y-4">
            <Part title={tx('Te toca a ti', 'Needs you')} count={needs.length || undefined}>
              {needs.length ? <Rows>{needs.slice(0, all ? undefined : MOST).map((n) => <NeedRow key={n.why + n.job + ('invoice' in n ? n.invoice : '')} need={n} />)}{!all && needs.length > MOST && <button type="button" onClick={() => setAll(true)} className="w-full px-4 py-3 text-left text-sm font-medium text-brand -outline-offset-2 hover:bg-muted/60">{tx(`Ver ${needs.length - MOST} más`, `Show ${needs.length - MOST} more`)}</button>}</Rows>
                : <p className="flex items-center gap-2 rounded-lg bg-muted px-4 py-5 text-sm text-soft"><CheckCircleIcon aria-hidden="true" className="size-5 text-brand" />{tx('Estás al día.', 'You’re all caught up.')}</p>}
            </Part>
            {money && money.owed > 0 && <a href="#money" className="flex flex-wrap items-center justify-between gap-x-3 rounded-lg px-4 py-3 text-sm hover:bg-muted"><span><span className="font-medium tabular-nums">{usd(money.owed)}</span> <span className="text-soft">{tx('por cobrar', 'owed to you')}</span></span>{money.late > 0 && <span className="font-medium text-bad tabular-nums">{usd(money.late)} {tx('vencido', 'overdue')}</span>}</a>}
          </div>
          <div className="space-y-8">{visits}</div>
        </> : <>
          <div className="space-y-8">{visits}</div>
          <div className="space-y-8">
            <Part title={tx('Mis tareas', 'My tasks')} count={mineLeft.length || undefined}>{tasks.length ? <Rows>{tasks.map((t) => <MyTask key={t.id} task={t} onFinish={() => setFinished((ids) => [...ids, t.id])} />)}</Rows> : <Quiet>{tx('No te queda ninguna tarea.', 'You have no tasks left.')}</Quiet>}</Part>
            <Part title={tx('Mis trabajos', 'My jobs')} count={jobs.length || undefined}>{jobs.length ? <Rows>{jobs.map((o) => <JobRow key={o.id} job={o} />)}</Rows> : <Quiet>{tx('Aparecen aquí cuando te asignan a uno.', 'They show up here when you’re assigned to one.')}</Quiet>}</Part>
          </div>
        </>}
      </div>
      {adding && <JobSheet onClose={() => setAdding(false)} />}
      {report && <ReportSheet job={report.job} visit={report} onClose={() => setReport(null)} />}
    </>
  )
}
