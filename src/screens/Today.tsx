import { CalendarPlusIcon, CaretRightIcon, ChatTextIcon, CheckCircleIcon, CircleIcon, ClockIcon, FileTextIcon, FolderOpenIcon, HourglassMediumIcon, MagnifyingGlassIcon, PauseIcon, NotePencilIcon, ReceiptIcon, UserPlusIcon, WarningIcon, type Icon as Picture } from '@phosphor-icons/react'
import { useRef, useState, type Ref } from 'react'
import { flushSync } from 'react-dom'
import { Checkbox } from '@/components/ui/checkbox'
import { may } from '../domain/actions'
import { shownOf, todayOf, type DueLine, type Need, type Snag } from '../domain/attention'
import { runs, type CrewOrder, type Task, type Visit } from '../domain/types'
import { phaseOf } from '../domain/work'
import { useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { cn } from '../lib/utils'
import type { Line } from '../words'
import { JobSheet } from '../sheets/JobSheet'
import { AddTodo, editsTodo, NewButton, TodoSheet } from '../sheets/TodoSheet'
import { ReportSheet } from '../sheets/VisitSheets'
import { useStore } from '../store'
import { Bar, Part, Quiet, Rows, useAct, useSoon } from '../ui/bits'
import { Grow, useSettle } from '../ui/flow'
import { useKept } from '../ui/place'
import { JobRow, Urgent } from './Jobs'
import { VisitRow } from './Schedule'
import { PersonSheet } from './Settings'

const LOOK: Record<Exclude<Need['why'], 'group'>, Picture> = { reply: ChatTextIcon, comment: ChatTextIcon, clash: WarningIcon, lateInvoices: WarningIcon, review: MagnifyingGlassIcon, hold: PauseIcon, noReport: NotePencilIcon, nobody: UserPlusIcon, plan: CalendarPlusIcon, noneGoing: UserPlusIcon, tasksDone: CheckCircleIcon, estimate: FileTextIcon, changes: ChatTextIcon, declined: FileTextIcon, expired: HourglassMediumIcon, answer: HourglassMediumIcon, deposit: ReceiptIcon, invoice: ReceiptIcon }

/** What is wrong, in a picture. A line without a problem has the clock. */
const WRONG: Record<Snag['why'], Picture> = { noReport: NotePencilIcon, hold: PauseIcon, nobody: UserPlusIcon, tasksDone: CheckCircleIcon, noneGoing: UserPlusIcon, noVisit: CalendarPlusIcon, visitLate: WarningIcon, lateTasks: WarningIcon }

type Row = { key: string; line: Line; look: Picture; job?: CrewOrder; /** Opens the form of a to-do. */ open?: () => void }
function LineRow({ line, look: Shape, job, open }: Row) {
  const row = 'flex w-full items-center gap-3 px-4 py-3 text-left', press = cn(row, '-outline-offset-2 hover:bg-muted/60')
  const inside = <>
    <Shape aria-hidden="true" className={cn('size-5 shrink-0 max-[19rem]:hidden', line.bad ? 'text-bad' : 'text-soft')} />
    <span className="min-w-0 grow text-sm"><span className="line-clamp-3 max-[19rem]:line-clamp-none"><span className={cn('font-medium', line.bad && 'text-bad')}>{line.fact}</span>{line.rest && <span className={line.quiet ? 'text-soft' : undefined}>. {line.rest}</span>}</span> <span className="block text-soft">{job?.urgent && <span className="mr-1"><Urgent job={job} />{' '}</span>}{line.about}</span></span>
  </>
  const arrow = <CaretRightIcon aria-hidden="true" className="size-4 shrink-0 text-soft" />
  if (line.to) return <a href={`#${line.to}`} className={press}>{inside}{arrow}</a>
  return open ? <button type="button" onClick={open} className={press}>{inside}{arrow}</button> : <div className={row}>{inside}</div>
}
/** `name` keeps apart the list that somebody opened whole. */
function Lines({ name, lines }: { name: string; lines: Row[] }) {
  const { tx } = useLang()
  const [all, setAll] = useKept(`all ${name}`, false)
  const list = useRef<HTMLDivElement>(null)
  const shown = shownOf(lines.length), left = lines.length - shown
  // The button goes away, so the keyboard goes on with the first line that it brought.
  const more = () => { flushSync(() => setAll(true)); (list.current?.querySelectorAll('[data-line]')[shown]?.firstElementChild as HTMLElement | null)?.focus() }
  return <div ref={list}><Rows>{lines.slice(0, all ? undefined : shown).map((l) => <div key={l.key} data-line><LineRow {...l} /></div>)}{!all && left > 0 && <button type="button" onClick={more} className="min-h-11 w-full px-4 py-3 text-left text-sm font-medium text-brand -outline-offset-2 hover:bg-muted/60">{tx(`Ver ${left} más`, `Show ${left} more`)}</button>}</Rows></div>
}

/** Only the box finishes a task. The words open its job, or the form of a to-do for whoever may change it. */
function MyTask({ task, onFinish, onOpen }: { task: Task; onFinish: () => void; onOpen: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { words, taskDay } = useLabels()
  const day = task.done ? taskDay(task) : words.dayOf(task)
  const act = useAct()
  const job = view.orders.find((o) => o.id === task.job)
  const [done, busy, choose] = useSoon(!!task.done), at = useSettle<HTMLDivElement>(!!task.done)
  const set = async (done: boolean) => {
    if (!done) return act({ do: 'setTask', id: task.id, done })
    onFinish()
    const open = { do: 'setTask' as const, id: task.id, done: false }
    // The first finished task starts the job, so taking it back takes that back too. Not once somebody moved the job again.
    return act({ do: 'setTask', id: task.id, done }, { said: job ? tx('Tarea terminada', 'Task finished') : tx('Pendiente terminado', 'To-do finished'), undo: job && phaseOf(job) === 'todo' ? [{ do: 'moveOrder', id: job.id, to: 'todo', day: today, from: 'working' }, open] : open })
  }
  const row = 'flex min-w-0 grow items-center gap-3 py-2.5 pr-4 pl-1.5 text-left text-sm', press = cn(row, '-outline-offset-2 hover:bg-muted/60')
  const inside = <span className="min-w-0 grow"><span className={cn('block font-medium', task.done && 'font-normal text-soft line-through')}>{task.what}</span> <span className="block text-soft">{job?.title ?? tx('Pendiente', 'To-do')}</span>{day && <span className={cn('block first-letter:uppercase', day.bad ? 'font-medium text-bad' : 'text-soft')}>{day.text}</span>}</span>
  const arrow = <CaretRightIcon aria-hidden="true" className="size-4 shrink-0 text-soft" />
  return (
    <div ref={at} className="flex items-center pl-1.5">
      <label className="grid size-11 shrink-0 place-items-center"><Checkbox checked={done} aria-busy={busy || undefined} onCheckedChange={(on) => void choose(on === true, () => set(on === true))} aria-label={task.what} className="size-5" /></label>
      {job ? <a href={`#job-${job.id}`} className={press}>{inside}{arrow}</a> : !task.done && editsTodo(view.me, task) ? <button type="button" onClick={onOpen} className={press}>{inside}{arrow}</button> : <div className={row}>{inside}</div>}
    </div>
  )
}

/** A to-do that somebody else has. Its maker sees who has it and when it was done. */
function GivenRow({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const { view } = useStore()
  const { words, taskDay } = useLabels()
  const at = useSettle<HTMLElement>(`${task.done} ${task.what} ${task.who} ${task.due}`)
  const day = task.done ? taskDay(task) : words.dayOf(task), inside = <>
    {task.done ? <CheckCircleIcon aria-hidden="true" weight="fill" className="size-5 shrink-0 text-brand" /> : <CircleIcon aria-hidden="true" className="size-5 shrink-0 text-soft" />}
    <span className="min-w-0 grow"><span className={cn('block', task.done ? 'text-soft' : 'font-medium')}>{task.what}</span> <span className="block text-soft">{words.name(task.who)}{day && <>, <span className={cn(day.bad && 'font-medium text-bad')}>{task.done ? day.text : day.text.charAt(0).toLowerCase() + day.text.slice(1)}</span></>}</span></span>
  </>
  const row = 'flex w-full items-center gap-3 px-4 py-3 text-left text-sm'
  return !task.done && editsTodo(view.me, task) ? <button ref={at as Ref<HTMLButtonElement>} type="button" onClick={onOpen} className={cn(row, '-outline-offset-2 hover:bg-muted/60')}>{inside}<CaretRightIcon aria-hidden="true" className="size-4 shrink-0 text-soft" /></button> : <div ref={at as Ref<HTMLDivElement>} className={row}>{inside}</div>
}

/** The order of a phone. A wide screen reads the same one, one column after the other. */
export function Today() {
  const { view, today, room } = useStore()
  const { tx } = useLang()
  const { full, words } = useLabels()
  const [adding, setAdding] = useState<'job' | 'person' | null>(null)
  const [todo, setTodo] = useState<Task | null>(null)
  const [finished, setFinished] = useState<string[]>([])
  // Here and not in its row: the row goes away once the report is saved, and its photos are still on their way.
  const [report, setReport] = useState<Visit | null>(null)
  const { start, due, needs, calm, money, scheduleFirst, visits: now, changed, next, missing, mine, given, jobs } = todayOf(view, today)
  // What was finished here keeps its place until the person leaves.
  const tasks = [...mine, ...view.tasks.filter((t) => t.done && finished.includes(t.id))].sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || view.tasks.indexOf(a) - view.tasks.indexOf(b))
  const dueRow = (l: DueLine): Row => {
    const own = l.of === 'todo' ? view.tasks.find((t) => t.id === l.task) : undefined
    return { key: l.key, line: words.dueLine(l), look: l.of === 'job' && l.snag ? WRONG[l.snag.why] : l.of === 'tasks' ? WarningIcon : l.of === 'task' && !l.one ? UserPlusIcon : ClockIcon, job: view.orders.find((o) => o.id === l.job), open: own && editsTodo(view.me, own) ? () => setTodo(own) : undefined }
  }
  // Without room nobody can add a photo, so it goes before the jobs.
  const tight = room && words.roomLine(room)
  const needRows: Row[] = [...(tight ? [{ key: 'room', line: tight, look: FolderOpenIcon }] : []), ...needs.map((n) => ({ key: n.key, line: words.needLine(n), look: LOOK[n.why === 'group' ? n.of : n.why], job: n.why === 'group' || n.why === 'clash' ? undefined : view.orders.find((o) => o.id === n.job) }))]
  const lists = due && (() => {
    const { title, until, late } = words.dueTitle(due), empty = words.dueEmpty(due)
    return <>
      <Part title={<span>{title}{late && <>, <span className="text-bad">{late}</span></>}</span>} action={due.lines.length > 0 && <span className="text-xs text-soft">{until}</span>}>
        <Grow>{due.lines.length ? <Lines name="due" lines={due.lines.map(dueRow)} /> : <Quiet>{empty.text}{empty.noDate && <a href="#jobs-noDate" className="mt-1 flex min-h-6 items-center font-medium text-brand hover:underline pointer-coarse:-mb-3 pointer-coarse:min-h-11">{empty.noDate}</a>}</Quiet>}</Grow>
      </Part>
      <Part title={tx('Te toca a ti', 'Needs you')} count={needRows.length || undefined}>
        <Grow>{needRows.length ? <Lines name="needs" lines={needRows} /> : <Quiet>{calm ? tx('Estás al día.', 'You’re all caught up.') : tx('Nada espera una decisión tuya.', 'Nothing is waiting for a decision.')}</Quiet>}</Grow>
      </Part>
      <Grow>{money && <a href="#money" className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 rounded-lg px-4 py-3 text-sm -outline-offset-2 hover:bg-muted"><span><span className="font-medium tabular-nums">{usd(money.owed)}</span> <span className="text-soft">{tx('por cobrar', 'owed to you')}</span></span>{money.late > 0 && <span className="font-medium text-bad tabular-nums">{usd(money.late)} {tx('vencido', 'overdue')}</span>}</a>}</Grow>
    </>
  })()
  const clashes = needs.filter((n) => n.why === 'clash')
  const schedule = <Part title={tx('Agenda de hoy', 'Today’s schedule')} count={now.length || undefined}>
    <Grow>{now.length || next ? <Rows>{now.map((v) => <VisitRow clashes={clashes} key={v.id} visit={v} onReport={() => setReport(v)} />)}{next && <VisitRow clashes={clashes} key={next.id} visit={next} next />}</Rows>
      : <Quiet>{due ? tx('Nadie tiene visitas hoy. Planea una desde un trabajo.', 'No one has a visit today. Plan one from a job.') : tx('No tienes visitas hoy.', 'You have no visits today.')}</Quiet>}</Grow>
  </Part>
  // These parts are there only while they have something, and the ones under them make room.
  const unwritten = <Grow>{missing.length > 0 && <Part title={tx('Faltan informes', 'Missing reports')} count={missing.length}><Rows>{missing.map((v) => <VisitRow clashes={clashes} key={v.id} visit={v} dated onReport={() => setReport(v)} />)}</Rows></Part>}</Grow>
  const news = <Grow>{changed.length > 0 && <Part title={tx('Visitas que cambiaron', 'Changed visits')} count={changed.length}><Rows>{changed.map((v) => <VisitRow clashes={clashes} key={v.id} visit={v} dated />)}</Rows></Part>}</Grow>
  const list = tasks.length > 0 && <Rows>{tasks.map((t) => <MyTask key={t.id} task={t} onFinish={() => setFinished((ids) => [...ids, t.id])} onOpen={() => setTodo(t)} />)}</Rows>
  // Before the first job there are three things to do, and an empty list would be a fourth.
  const todos = runs(view.me) && (list || !start) && <Part title={tx('Mis pendientes', 'My to-dos')} count={mine.length || undefined} action={<AddTodo />}><Grow>{list || <Quiet>{tx('No tienes pendientes.', 'You have no to-dos.')}</Quiet>}</Grow></Part>
  const others = <Grow>{given.length > 0 && <Part title={tx('Pendientes que di', 'To-dos I gave')} count={given.filter((t) => !t.done).length || undefined}><Rows>{given.map((t) => <GivenRow key={t.id} task={t} onOpen={() => setTodo(t)} />)}</Rows></Part>}</Grow>
  // The first visit, then the crew, then whoever runs the work.
  const [one, two] = start ? [<Part title={words.startTitle}><Rows>{start.map((r) => (
    <button key={r.do} type="button" onClick={() => (r.do === 'name' ? (location.hash = 'settings') : setAdding(r.do === 'crew' ? 'person' : 'job'))} className="flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium -outline-offset-2 hover:bg-muted/60">
      {r.done ? <CheckCircleIcon aria-hidden="true" weight="fill" className="size-5 shrink-0 text-brand" /> : <CircleIcon aria-hidden="true" className="size-5 shrink-0 text-soft" />}
      <span className="min-w-0 grow">{words.startName(r)}{r.done && <span className="sr-only">. {tx('Hecho', 'Done')}</span>}</span><CaretRightIcon aria-hidden="true" className="size-4 shrink-0 text-soft" />
    </button>
  ))}</Rows></Part>, todos && <>{todos}{others}</>]
    : !lists ? [<>{schedule}{news}{unwritten}</>, <>
      <Part title={tx('Mis tareas', 'My tasks')} count={mine.length || undefined}><Grow>{list || <Quiet>{tx('No te queda ninguna tarea.', 'You have no tasks left.')}</Quiet>}</Grow></Part>
      <Part title={tx('Mis trabajos', 'My jobs')} count={jobs.length || undefined}><Grow>{jobs.length ? <Rows>{jobs.map((o) => <JobRow key={o.id} job={o} />)}</Rows> : <Quiet>{tx('Aparecen aquí cuando te asignan a uno.', 'They show up here when you’re assigned to one.')}</Quiet>}</Grow></Part>
    </>]
    : scheduleFirst ? [<>{schedule}{news}</>, <>{lists}{todos}{others}</>] : [lists, <>{schedule}{news}{todos}{others}</>]
  return (
    <>
      <Bar title={<h1>{tx('Hoy', 'Today')} <span className="block text-sm/5 font-normal tracking-normal text-soft first-letter:uppercase sm:inline sm:text-base">{full(today)}</span></h1>}>{may(view.me, 'addOrder') && <NewButton onJob={() => setAdding('job')} />}</Bar>
      <div className="grid max-w-6xl grid-cols-[minmax(0,1fr)] items-start gap-x-10 gap-y-8 px-4 py-6 md:px-6 lg:grid-cols-2">
        <div className="space-y-8">{one}</div>
        {two && <div className="space-y-8">{two}</div>}
      </div>
      {adding === 'job' && <JobSheet onClose={() => setAdding(null)} />}
      {adding === 'person' && <PersonSheet onClose={() => setAdding(null)} />}
      {todo && <TodoSheet key={todo.id} todo={todo} onClose={() => setTodo(null)} />}
      {report && <ReportSheet job={report.job} visit={report} onClose={() => setReport(null)} />}
    </>
  )
}
