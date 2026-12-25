import { CalendarPlusIcon, CheckIcon, DotsThreeIcon, PencilSimpleIcon, TrashIcon, WarningIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { Button as Base } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { may } from '../../domain/actions'
import { clashesOf } from '../../domain/attention'
import { runs, type CrewOrder, type Visit } from '../../domain/types'
import { isOpen, visitsOf } from '../../domain/work'
import { useLabels } from '../../labels'
import { useLang } from '../../lang'
import { cn } from '../../lib/utils'
import { PlanSheet } from '../../sheets/VisitSheets'
import { useStore } from '../../store'
import { comingOf, Names, Part, ReportWords, Rows } from '../../ui/bits'
import { Ask, Button, Sheet } from '../../ui/kit'

/** What this person still believed about a visit that changed. Opening the job is learning of it, and its line stays until they leave. */
function useChanges(job: string) {
  const { view, send } = useStore()
  const { words } = useLabels()
  const me = view.me.id
  const [knew, setKnew] = useState<Record<string, Visit['was']>>({})
  const told = useRef(new Set<string>())
  useEffect(() => {
    for (const v of view.visits) {
      const key = `${v.id} ${JSON.stringify(v.was[me])}`
      if (v.job !== job || !v.was[me] || told.current.has(key)) continue
      told.current.add(key)
      setKnew((all) => ({ ...all, [v.id]: v.was }))
      void send({ do: 'seeVisit', id: v.id })
    }
  })
  return (v: Visit) => {
    const was = v.was[me] ?? knew[v.id]?.[me]
    return was && v.report === null && (was.off || was.day !== v.day || was.time !== v.time || was.place) ? words.changed({ ...v, was: { [me]: was } }) : null
  }
}

function VisitEntry({ visit, fixed, changed, onReport }: { visit: Visit; fixed: boolean; changed: string | null; onReport: () => void }) {
  const { view, today, photo } = useStore()
  const { tx } = useLang()
  const { full, words } = useLabels()
  const clash = visit.report === null ? clashesOf(view, visit.job, today).find((c) => c.visits.includes(visit.id)) : undefined
  const [open, setOpen] = useState<'plan' | 'remove' | null>(null)
  const [shown, setShown] = useState<string | null>(null)
  const photos = view.photos.filter((p) => p.visit === visit.id), coming = comingOf(visit, today)
  const mayWrite = !fixed && visit.day <= today && (view.owner || !visit.by || visit.by === view.me.id)
  const planned = visit.report === null
  const mayPlan = planned && may(view.me, 'planVisit'), mayRemove = !!view.owner || mayPlan
  const close = () => setOpen(null)
  return (
    <div className="px-4 py-3">
      <div className="flex items-start gap-2">
        {!planned && <CheckIcon aria-hidden="true" weight="bold" className="mt-0.5 size-4 shrink-0 text-brand" />}
        <div className="min-w-0 grow">
          <p className="text-sm"><span className={cn('inline-block first-letter:uppercase', planned ? 'font-medium' : 'text-soft')}>{visit.day === today ? tx('Hoy', 'Today') : full(visit.day)}{visit.time && `, ${words.hours({ time: visit.time, minutes: visit.minutes })}`}</span>{planned && (fixed ? <span className="ml-2 text-xs text-soft">{tx('Sin informe', 'No report')}</span> : visit.day < today && <span className="ml-2 text-xs font-medium text-bad">{tx('Falta el informe', 'Report missing')}</span>)}</p>
          {visit.people.length > 0 && <p className="text-xs text-soft"><Names ids={visit.people} /></p>}
          {changed && <p className="mt-1 text-sm">{changed}</p>}
          {clash && <p className="mt-1 flex items-start gap-1.5 text-sm"><WarningIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span className="min-w-0">{words.clashAt(clash, visit.id)}</span></p>}
        </div>
        {(mayRemove || (mayWrite && !planned)) && !fixed && <DropdownMenu>
          <DropdownMenuTrigger asChild><Base variant="ghost" size="icon-sm" className="-mt-1 -mr-2 text-soft" aria-label={tx('Opciones de la visita', 'Visit options')}><DotsThreeIcon weight="bold" /></Base></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {mayWrite && <DropdownMenuItem onSelect={onReport}><PencilSimpleIcon />{planned ? tx('Escribir informe', 'Write report') : tx('Corregir informe o añadir fotos', 'Edit report or add photos')}</DropdownMenuItem>}
            {mayPlan && <DropdownMenuItem onSelect={() => setOpen('plan')}><CalendarPlusIcon />{tx('Cambiar visita', 'Change visit')}</DropdownMenuItem>}
            {mayRemove && <DropdownMenuItem variant="destructive" onSelect={() => setOpen('remove')}><TrashIcon />{tx('Borrar visita', 'Delete visit')}</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>
      {visit.report !== null && <p className="mt-2 text-xs font-medium text-soft">{tx('Informe', 'Report')}</p>}
      {planned ? visit.plan && <p className="mt-1 text-sm whitespace-pre-line">{visit.plan}</p> : <p className="text-sm whitespace-pre-line"><ReportWords visit={visit} /></p>}
      {!planned && visit.report && !photos.length && !coming && <p className="mt-1 text-xs text-soft">{tx('Sin fotos', 'No photos')}</p>}
      {photos.length > 0 && <div className="mt-3 grid grid-cols-4 gap-2">{photos.map((p, i) => <button key={p.id} type="button" onClick={() => setShown(p.id)}><img src={photo(p.id)} loading="lazy" alt={tx(`Foto ${i + 1} de la visita`, `Visit photo ${i + 1}`)} className="aspect-square w-full rounded-md object-cover outline outline-1 -outline-offset-1 outline-black/10" /></button>)}</div>}
      {coming > 0 && <p className="mt-2 text-sm">{coming === 1 ? tx('Falta 1 foto por llegar.', '1 photo still to arrive.') : tx(`Faltan ${coming} fotos por llegar.`, `${coming} photos still to arrive.`)}</p>}
      {(clash || (planned && mayWrite)) && <div className="mt-2.5 flex flex-wrap gap-2">
        {planned && mayWrite && <Button size="sm" onClick={onReport}>{tx('Escribir informe', 'Write report')}</Button>}
        {clash && !fixed && <Button size="sm" onClick={() => setOpen('plan')}>{tx('Cambiar visita', 'Change visit')}</Button>}
      </div>}
      {open === 'plan' && <PlanSheet job={visit.job} visit={visit} onClose={close} />}
      {open === 'remove' && <Ask title={tx('Borrar la visita', 'Delete the visit')} yes={tx('Borrar visita', 'Delete visit')} action={{ do: 'removeVisit', id: visit.id }} onClose={close}>{planned ? tx('El equipo deja de verla. No se puede deshacer.', 'The crew stops seeing it. You can’t undo it.') : tx('También se borran su informe y sus fotos. No se puede deshacer.', 'This also deletes its report and photos. You can’t undo it.')}</Ask>}
      {shown && <Sheet title={tx('Foto', 'Photo')} onClose={() => setShown(null)} footer={<Button onClick={() => setShown(null)}>{tx('Cerrar', 'Close')}</Button>}><img src={photo(shown)} alt={tx('Foto de la visita', 'Visit photo')} className="mx-auto max-h-[70dvh] max-w-full rounded-md" /></Sheet>}
    </div>
  )
}

/** The visits of a job, the newest first. `here` is today's visit without a report, and `reporting`: the main button already writes one. */
export function Visits({ job, here, reporting, onReport, onPlan }: { job: CrewOrder; here?: Visit; reporting: boolean; onReport: (visit?: Visit) => void; onPlan: () => void }) {
  const { view } = useStore()
  const { tx } = useLang()
  const changed = useChanges(job.id)
  const all = runs(view.me), fixed = !isOpen(job), visits = visitsOf(view, job.id).reverse()
  return (
    <Part title={tx('Visitas', 'Visits')} count={visits.length || undefined} action={!fixed && <span className="flex flex-wrap justify-end">{!here && !reporting && <Button look="quiet" size="sm" icon="camera" className="sm:hidden" onClick={() => onReport(here)}>{tx('Informe', 'Report')}</Button>}{all && <Button look="quiet" size="sm" icon="plus" onClick={onPlan}>{tx('Planear', 'Plan')}</Button>}</span>}>
      {visits.length ? <Rows>{visits.map((v) => <VisitEntry key={v.id} visit={v} fixed={fixed} changed={changed(v)} onReport={() => onReport(v)} />)}</Rows> : <p className="text-sm text-soft">{fixed ? tx('No hubo visitas.', 'There were no visits.') : all ? tx('Planea la primera visita y saldrá en la agenda.', 'Plan the first visit and it will be on the schedule.') : tx('Todavía no hay visitas.', 'No visits yet.')}</p>}
    </Part>
  )
}
