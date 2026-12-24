import { ArrowRightIcon, CalendarBlankIcon, DotsThreeIcon, FlagIcon, FunnelSimpleIcon, PauseIcon, UserPlusIcon } from '@phosphor-icons/react'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button as Base } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import type { Goal } from '../domain/actions'
import { billingOf } from '../domain/money'
import type { CrewOrder } from '../domain/types'
import { byNeed, clockOf, isOpen, phaseOf, PHASES, tasksOf, type Phase } from '../domain/work'
import { useLabels } from '../labels'
import { useLang } from '../lang'
import { cn } from '../lib/utils'
import { JobSheet } from '../sheets/JobSheet'
import { useStore } from '../store'
import { Bar, Faces, Quiet, Rows, useAct } from '../ui/bits'
import { Board } from '../ui/Board'
import { Button, Tabs } from '../ui/kit'
import { PhaseMark, TaskRing } from '../ui/Mark'

export const GOALS: Goal[] = ['todo', 'working', 'review', 'done']
export const search = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Moves a job, and offers the way out when it still waits for its approval. */
export function useMove() {
  const { view, today, send } = useStore()
  const { tx } = useLang()
  const { phase, problem } = useLabels()
  const act = useAct()
  return async (id: string, to: Phase) => {
    if (to === 'quote' || to === 'cancelled') return void toast.error(tx('Un trabajo llega ahí cuando espera por su estimado.', 'Jobs land there while their estimate waits for an answer.'))
    const failure = await send({ do: 'moveOrder', id, to, day: today })
    if (!failure) return void toast.success(tx(`Ahora está en ${phase[to]}`, `Moved to ${phase[to]}`))
    toast.error(problem[failure], failure === 'waiting' && view.owner ? { action: { label: tx('Empezar igual', 'Start anyway'), onClick: () => void act({ do: 'startOrder', id, day: today }).then((ok) => ok && act({ do: 'moveOrder', id, to, day: today })) } } : undefined)
  }
}

/** Every place a job can go, on a phone and with the keyboard too. */
export function MoveMenu({ job, children, align = 'end' }: { job: CrewOrder; children: ReactNode; align?: 'start' | 'end' }) {
  const { view } = useStore()
  const { tx } = useLang()
  const { phase } = useLabels()
  const move = useMove()
  const now = phaseOf(job)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="min-w-48">
        <DropdownMenuLabel className="text-xs font-normal text-soft">{tx('Pasar a', 'Move to')}</DropdownMenuLabel>
        {GOALS.filter((g) => view.owner || g !== 'done').map((g) => <DropdownMenuItem key={g} disabled={g === now} onSelect={() => void move(job.id, g)}><PhaseMark phase={g} />{phase[g]}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** When it is due, and red once it is late. */
export function Due({ job, icon = true, bare }: { job: CrewOrder; icon?: boolean; bare?: boolean }) {
  const { today } = useStore()
  const { clock, short } = useLabels()
  const { tx } = useLang()
  if (job.closed) return <span className="text-soft">{job.stage === 'done' ? tx('Terminó', 'Finished') : tx('Cancelado', 'Cancelled')} {short(job.closed)}</span>
  const c = clockOf(job, today)
  return c && <span className={cn('inline-flex items-center gap-1 whitespace-nowrap', c.late ? 'font-medium text-bad' : 'text-soft')}>{icon && <CalendarBlankIcon aria-hidden="true" className="size-3.5" />}{clock(c, bare)}</span>
}
/** Where the money of a job stands, in words. The crew never receives it. */
export function Billing({ id }: { id: string }) {
  const { view: { owner }, today } = useStore()
  const { billing } = useLabels()
  const job = owner?.orders.find((o) => o.id === id)
  if (!owner || !job) return null
  const state = billingOf(owner, job, today)
  return state === 'none' ? null : <span className={state === 'late' ? 'font-medium text-bad' : 'text-soft'}>{billing[state]}</span>
}
const Hold = ({ job }: { job: CrewOrder }) => job.hold && isOpen(job) ? <span className="flex items-start gap-1.5 text-xs text-ink"><PauseIcon aria-hidden="true" weight="fill" className="mt-0.5 size-3 shrink-0 text-working" /><span className="line-clamp-2">{job.hold}</span></span> : null
const Urgent = ({ job }: { job: CrewOrder }) => {
  const { tx } = useLang()
  return job.urgent && isOpen(job) ? <span className="inline-flex items-center gap-1 text-xs font-medium text-bad"><FlagIcon aria-hidden="true" weight="fill" className="size-3.5" />{tx('Urgente', 'Urgent')}</span> : null
}
const Nobody = () => { const { tx } = useLang(); return <span className="inline-flex items-center gap-1 text-xs text-soft"><UserPlusIcon aria-hidden="true" className="size-3.5" />{tx('Sin asignar', 'Unassigned')}</span> }

function JobCard({ job }: { job: CrewOrder }) {
  const { view } = useStore()
  const { tx } = useLang()
  const tasks = tasksOf(view, job.id)
  return (
    <div className="flex flex-col gap-2 p-3">
      <div className="flex min-h-5 items-center justify-between gap-2 pr-6 text-xs text-soft"><span className="truncate">{view.places.find((p) => p.id === job.place)?.name}</span></div>
      <a href={`#job-${job.id}`} draggable={false} className="block text-sm/5 font-medium outline-none after:absolute after:inset-0">{job.title}</a>
      <Hold job={job} />
      <div className="flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1 text-xs"><Urgent job={job} /><Due job={job} />{tasks.length > 0 && isOpen(job) && <span className="text-soft"><TaskRing done={tasks.filter((t) => t.done).length} total={tasks.length} /></span>}{job.stage === 'done' && <Billing id={job.id} />}<span className="ml-auto">{job.crew.length ? <Faces ids={job.crew} /> : isOpen(job) && <Nobody />}</span></div>
      <MoveMenu job={job}><Base variant="ghost" size="icon-sm" aria-label={tx(`Mover ${job.title}`, `Move ${job.title}`)} className="absolute top-1 right-1 z-1 size-7 text-soft"><DotsThreeIcon weight="bold" /></Base></MoveMenu>
    </div>
  )
}

export function JobRow({ job, status = true }: { job: CrewOrder; status?: boolean }) {
  const { view } = useStore()
  const { phase } = useLabels()
  const now = phaseOf(job)
  const tasks = tasksOf(view, job.id)
  return (
    <a href={`#job-${job.id}`} className="flex items-center gap-x-3 px-4 py-3 -outline-offset-2 hover:bg-muted/60">
      {status && <PhaseMark phase={now} className="mt-0.5 self-start" />}
      <span className="min-w-0 grow">
        <span className="block truncate text-sm font-medium">{job.title}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-soft"><span className="truncate">{view.places.find((p) => p.id === job.place)?.name}</span>{status && <span>{phase[now]}</span>}<Urgent job={job} /><Due job={job} icon={false} />{tasks.length > 0 && isOpen(job) && <TaskRing done={tasks.filter((t) => t.done).length} total={tasks.length} />}{job.stage === 'done' && <Billing id={job.id} />}</span>
        {job.hold && isOpen(job) && <span className="mt-1 block"><Hold job={job} /></span>}
      </span>
      {job.crew.length ? <Faces ids={job.crew} /> : isOpen(job) && <Nobody />}
    </a>
  )
}

const remembered = () => { try { return localStorage.getItem('jobs') === 'list' } catch { return false } }
export function Jobs() {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { phase } = useLabels()
  const move = useMove()
  const [words, setWords] = useState('')
  const [who, setWho] = useState('')
  const [list, setList] = useState(remembered)
  const [adding, setAdding] = useState(false)
  const [old, setOld] = useState(false)
  const matches = view.orders.filter((o) => (!who || o.crew.includes(who)) && search([o.number, o.title, view.places.find((p) => p.id === o.place)?.name].join(' ')).includes(search(words.trim())))
  const at = (p: Phase) => matches.filter((o) => phaseOf(o) === p).sort((a, b) => (p === 'done' || p === 'cancelled' ? (b.closed ?? '').localeCompare(a.closed ?? '') : byNeed(a, b)))
  // A finished job leaves the board after 30 days. The list still has it.
  const recent = (o: CrewOrder) => !o.closed || Date.parse(today) - Date.parse(o.closed) < 30 * 86400_000
  const empty: Record<Phase, string> = { quote: tx('Nadie espera un precio.', 'No one is waiting on a price.'), todo: tx('Nada por empezar.', 'Nothing left to start.'), working: tx('Arrastra aquí lo que empiece hoy.', 'Drag a job here when work starts.'), review: tx('Nada por revisar.', 'Nothing to check.'), done: tx('Nada en los últimos 30 días.', 'Nothing in the last 30 days.'), cancelled: '' }
  const choose = (v: 'board' | 'list') => { setList(v === 'list'); try { localStorage.setItem('jobs', v) } catch { /* private mode */ } }
  const nothing = !view.orders.length
  const groups = PHASES.filter((p) => p !== 'cancelled' || view.owner).map((p) => ({ p, jobs: at(p) })).filter((g) => g.jobs.length)
  return (
    <div className="flex min-h-full flex-col">
      <Bar title={<h1>{view.owner ? tx('Trabajos', 'Jobs') : tx('Mis trabajos', 'My jobs')}</h1>}>
        <div className="hidden lg:block"><Tabs label={tx('Vista', 'View')} value={list ? 'list' : 'board'} onChange={choose} items={[{ value: 'board', label: tx('Tablero', 'Board') }, { value: 'list', label: tx('Lista', 'List') }]} /></div>
        {view.owner && <Button look="main" icon="plus" className="ml-2" onClick={() => setAdding(true)}>{tx('Trabajo nuevo', 'New job')}</Button>}
      </Bar>
      {!nothing && <div className="flex flex-wrap items-center gap-2 px-4 pt-4 md:px-6">
        <label className="relative w-full sm:w-72"><span className="sr-only">{tx('Filtrar trabajos', 'Filter jobs')}</span><FunnelSimpleIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-soft" /><Input type="search" className="pl-9" placeholder={tx('Filtrar por trabajo o cliente', 'Filter by job or customer')} value={words} onChange={(e) => setWords(e.target.value)} /></label>
        {view.owner && view.people.length > 1 && <fieldset className="flex items-center gap-1 max-sm:-ml-1.5"><legend className="sr-only">{tx('Persona', 'Person')}</legend>{view.people.filter((p) => view.orders.some((o) => o.crew.includes(p.id))).map((p) => <button key={p.id} type="button" aria-pressed={who === p.id} title={p.name} onClick={() => setWho(who === p.id ? '' : p.id)} className="grid size-9 place-items-center rounded-full aria-pressed:bg-brand-wash aria-pressed:outline-2 aria-pressed:-outline-offset-2 aria-pressed:outline-brand hover:bg-muted pointer-coarse:size-11"><Faces ids={[p.id]} /></button>)}</fieldset>}
      </div>}
      {nothing ? (
        <div className="grid grow place-content-center justify-items-center gap-4 px-6 py-20 text-center"><PhaseMark phase="working" className="size-12 text-brand" /><div><h2 className="text-base">{view.owner ? tx('Crea tu primer trabajo', 'Create your first job') : tx('Todavía no tienes trabajos', 'You have no jobs yet')}</h2><p className="mt-1 max-w-sm text-soft">{view.owner ? tx('Escribe qué hay que hacer y dónde. Lo demás puede esperar.', 'Write what needs doing and where. The rest can wait.') : tx('Aparecen aquí cuando te asignan a uno.', 'They show up here when you’re assigned to one.')}</p></div>{view.owner && <Button look="main" icon="plus" onClick={() => setAdding(true)}>{tx('Trabajo nuevo', 'New job')}</Button>}</div>
      ) : (
        <>
          {!list && <div className="hidden min-h-0 grow flex-col lg:flex"><Board label={tx('Trabajos por estado', 'Jobs by status')} onMove={(id, to) => void move(id, to as Phase)} onOpen={(id) => { location.hash = `job-${id}` }} columns={PHASES.slice(0, 5).map((p) => ({ id: p, name: phase[p], mark: <PhaseMark phase={p} />, empty: empty[p], cards: at(p).filter(recent).map((job) => ({ id: job.id, name: job.title, job })) }))} draw={(c) => <JobCard job={c.job} />} /></div>}
          <div className={cn('space-y-6 px-4 pt-5 pb-8 md:px-6', !list && 'lg:hidden')}>
            {groups.filter((g) => old || words || (g.p !== 'done' && g.p !== 'cancelled')).map(({ p, jobs }) => <section key={p}><h2 className="mb-2 flex items-center gap-2 text-sm"><PhaseMark phase={p} />{phase[p]}<span className="font-normal text-soft tabular-nums">{jobs.length}</span></h2><Rows>{jobs.map((o) => <JobRow key={o.id} job={o} status={false} />)}</Rows></section>)}
            {!groups.length && <Quiet>{tx('Nada coincide con ese filtro.', 'No job matches that filter.')}</Quiet>}
            {!old && !words && groups.some((g) => g.p === 'done' || g.p === 'cancelled') && <Button look="quiet" onClick={() => setOld(true)}>{tx('Ver los terminados', 'Show finished jobs')}<ArrowRightIcon aria-hidden="true" /></Button>}
          </div>
        </>
      )}
      {adding && <JobSheet onClose={() => setAdding(false)} />}
    </div>
  )
}
