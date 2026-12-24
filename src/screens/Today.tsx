import { CaretRightIcon, CheckCircleIcon, ClockIcon, FileTextIcon, HourglassMediumIcon, MagnifyingGlassIcon, ReceiptIcon, UserPlusIcon, WarningIcon, type Icon as Picture } from '@phosphor-icons/react'
import { useState } from 'react'
import { moneyNow, needsOf, unreported, type Need } from '../domain/attention'
import { isOpen, tasksFor } from '../domain/work'
import { useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { cn } from '../lib/utils'
import { JobSheet } from '../sheets/JobSheet'
import { useStore } from '../store'
import { Bar, Part, Quiet, Rows, useAct } from '../ui/bits'
import { Button, Tick } from '../ui/kit'
import { JobRow } from './Jobs'
import { byTime, VisitRow } from './Schedule'

const LOOK: Record<Need['why'], Picture> = { review: MagnifyingGlassIcon, lateInvoice: WarningIcon, toBill: ReceiptIcon, estimate: FileTextIcon, declined: FileTextIcon, unassigned: UserPlusIcon, lateWork: ClockIcon, answer: HourglassMediumIcon }

function NeedRow({ need }: { need: Need }) {
  const { view } = useStore()
  const { tx } = useLang()
  const job = view.orders.find((o) => o.id === need.job)!
  const days = 'days' in need ? need.days : 0
  const said: Record<Need['why'], string> = {
    review: tx('Revisa el trabajo', 'Check the finished work'),
    lateInvoice: tx(`Cobra ${usd('owed' in need ? need.owed : 0)} vencidos`, `Collect ${usd('owed' in need ? need.owed : 0)} overdue`),
    toBill: tx('Envía la factura', 'Send the invoice'),
    estimate: tx('Prepara el estimado', 'Prepare the estimate'),
    declined: tx('No aprobaron el estimado', 'They declined the estimate'),
    unassigned: tx('Asigna a alguien', 'Assign someone'),
    lateWork: tx(`${days} ${days === 1 ? 'día' : 'días'} de atraso`, `${days} ${days === 1 ? 'day' : 'days'} late`),
    answer: days ? tx(`Estimado sin respuesta hace ${days} ${days === 1 ? 'día' : 'días'}`, `No answer to the estimate for ${days} ${days === 1 ? 'day' : 'days'}`) : tx('El estimado salió hoy', 'The estimate went out today'),
  }
  const bad = need.why === 'lateWork' || need.why === 'lateInvoice'
  const Shape = LOOK[need.why]
  return (
    <a href={`#job-${job.id}`} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 -outline-offset-2 hover:bg-muted/60">
      <Shape aria-hidden="true" className={cn('size-5', bad ? 'text-bad' : 'text-soft')} />
      <span className="min-w-0"><span className={cn('block text-sm font-medium', bad && 'text-bad')}>{said[need.why]}</span><span className="block truncate text-xs text-soft">{job.title}, {view.places.find((p) => p.id === job.place)?.name}</span></span>
      <CaretRightIcon aria-hidden="true" className="size-4 text-soft" />
    </a>
  )
}

export function Today() {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { full, short } = useLabels()
  const act = useAct()
  const [adding, setAdding] = useState(false)
  const [all, setAll] = useState(false)
  const owner = view.owner
  const mine = (people: string[]) => !!owner || people.includes(view.me.id)
  const now = view.visits.filter((v) => v.day === today && mine(v.people)).sort(byTime)
  const missing = unreported(view, today).filter((v) => mine(v.people))
  const needs = owner ? needsOf(owner, today) : []
  const tasks = owner ? [] : tasksFor(view, view.me.id)
  const money = owner && moneyNow(owner, today)
  return (
    <>
      <Bar title={<h1>{tx('Hoy', 'Today')} <span className="hidden text-base font-normal tracking-normal text-soft sm:inline">{full(today)}</span></h1>}>{owner && <Button look="main" icon="plus" onClick={() => setAdding(true)}>{tx('Trabajo nuevo', 'New job')}</Button>}</Bar>
      <div className="grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-8 px-4 py-6 md:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="space-y-8">
          <Part title={tx('Agenda de hoy', 'Today’s schedule')} count={now.length || undefined}>{now.length ? <Rows>{now.map((v) => <VisitRow key={v.id} visit={v} />)}</Rows> : <Quiet>{tx('Nadie tiene visitas hoy. Planifícalas desde la página de un trabajo.', 'No one has a visit today. Plan one from a job’s page.')}</Quiet>}</Part>
          {missing.length > 0 && <Part title={tx('Falta el reporte', 'Missing reports')} count={missing.length}><Rows>{missing.map((v) => <VisitRow key={v.id} visit={v} />)}</Rows></Part>}
          {!owner && <Part title={tx('Mis trabajos', 'My jobs')}><Rows>{view.orders.filter(isOpen).map((o) => <JobRow key={o.id} job={o} />)}</Rows></Part>}
        </div>
        {owner ? (
          <div className="space-y-8 max-lg:order-first">
            <Part title={tx('Te toca a ti', 'Needs you')} count={needs.length || undefined}>
              {needs.length ? <Rows>{needs.slice(0, all ? undefined : 5).map((n) => <NeedRow key={n.why + n.job + ('invoice' in n ? n.invoice : '')} need={n} />)}{!all && needs.length > 5 && <button type="button" onClick={() => setAll(true)} className="w-full px-4 py-3 text-left text-sm font-medium text-brand -outline-offset-2 hover:bg-muted/60">{tx(`Ver ${needs.length - 5} más`, `Show ${needs.length - 5} more`)}</button>}</Rows>
                : <p className="flex items-center gap-2 rounded-lg bg-muted px-4 py-5 text-sm text-soft"><CheckCircleIcon aria-hidden="true" className="size-5 text-brand" />{tx('Estás al día.', 'You’re all caught up.')}</p>}
            </Part>
            {money && money.owed > 0 && <a href="#money" className="flex items-center justify-between gap-3 rounded-lg px-4 py-3 text-sm hover:bg-muted"><span><span className="font-medium tabular-nums">{usd(money.owed)}</span> <span className="text-soft">{tx('por cobrar', 'owed to you')}</span></span>{money.late > 0 && <span className="font-medium text-bad tabular-nums">{usd(money.late)} {tx('vencido', 'overdue')}</span>}</a>}
          </div>
        ) : (
          <Part className="max-lg:order-first" title={tx('Mis tareas', 'My tasks')} count={tasks.length || undefined}>
            {tasks.length ? <Rows>{tasks.map((t) => <div key={t.id} className="px-4 py-1"><Tick checked={false} onChange={() => void act({ do: 'setTask', id: t.id, done: true }, tx('Tarea terminada', 'Task finished'))}><span className="font-medium">{t.what}</span><span className="block text-xs text-soft">{view.orders.find((o) => o.id === t.job)?.title}{t.due && <span className={t.due < today ? 'text-bad' : ''}>, {t.due === today ? tx('para hoy', 'due today') : short(t.due)}</span>}</span></Tick></div>)}</Rows> : <Quiet>{tx('No te queda ninguna tarea.', 'You have no tasks left.')}</Quiet>}
          </Part>
        )}
      </div>
      {adding && <JobSheet onClose={() => setAdding(false)} />}
    </>
  )
}
