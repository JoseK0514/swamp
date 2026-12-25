import { ArrowClockwiseIcon, CalendarPlusIcon, CheckIcon, DotsThreeIcon, PencilSimpleIcon, TrashIcon, WarningIcon } from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button as Base } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { may } from '../../domain/actions'
import { clashesAhead, type Clash } from '../../domain/attention'
import { runs, type CrewOrder, type Visit } from '../../domain/types'
import { isOpen, visitsOf } from '../../domain/work'
import { useLabels } from '../../labels'
import { useLang } from '../../lang'
import { cn } from '../../lib/utils'
import { PlanSheet } from '../../sheets/VisitSheets'
import { useStore } from '../../store'
import { comingOf, Names, Part, ReportWords, Rows } from '../../ui/bits'
import { Grow, useSettle } from '../../ui/flow'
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

/** The place of a photo is there before it arrives. One that did not can be asked for again. */
function Photo({ src, alt, onOpen, onFailed }: { src: string; alt: string; onOpen: (shape: number) => void; onFailed: (failed: boolean) => void }) {
  const { tx } = useLang()
  const [failed, setFailed] = useState(false), at = useRef<HTMLImageElement>(null)
  const tell = (now: boolean) => { setFailed(now); onFailed(now) }
  return (
    <button type="button" aria-label={failed ? tx(`${alt}. Intentar otra vez`, `${alt}. Try again`) : undefined} onClick={() => (failed ? tell(false) : onOpen((at.current?.naturalWidth || 1) / (at.current?.naturalHeight || 1)))} className="grid aspect-square place-items-center overflow-clip rounded-md bg-ink/8 outline-offset-2">
      {failed ? <ArrowClockwiseIcon aria-hidden="true" className="size-6 text-soft" /> : <img ref={at} src={src} loading="lazy" alt={alt} onError={() => tell(true)} className="size-full object-cover text-transparent" />}
    </button>
  )
}

/** The overlap that the top of the page says, and the visit that its button changes. */
export interface Said { key: string; visit: string }

function VisitEntry({ visit, clashes, fixed, changed, said, onReport }: { said?: Said; visit: Visit; clashes: Clash[]; fixed: boolean; changed: string | null; onReport: () => void }) {
  const { view, today, photo } = useStore()
  const { tx } = useLang()
  const { full, words } = useLabels()
  const clash = visit.report === null ? clashes.find((c) => c.visits.includes(visit.id) && c.key !== said?.key) : undefined, fixes = !!clash && !fixed && said?.visit !== visit.id
  const [open, setOpen] = useState<'plan' | 'remove' | null>(null)
  const [shown, setShown] = useState<{ id: string; /** Its width for each unit of height. */ shape: number } | null>(null)
  const [lost, setLost] = useState<string[]>([])
  const at = useSettle<HTMLDivElement>(`${visit.report} ${visit.day} ${visit.time} ${visit.minutes} ${visit.people} ${visit.plan}`)
  const photos = view.photos.filter((p) => p.visit === visit.id), coming = comingOf(visit, today)
  const mayWrite = !fixed && visit.day <= today && (view.owner || !visit.by || visit.by === view.me.id)
  const planned = visit.report === null
  const mayPlan = planned && may(view.me, 'planVisit'), mayRemove = !!view.owner || mayPlan
  const moment = `${visit.day === today ? tx('Hoy', 'Today') : full(visit.day)}${visit.time ? `, ${words.hours({ time: visit.time, minutes: visit.minutes })}` : ''}`
  const close = () => setOpen(null)
  return (
    <div ref={at} className="px-4 py-3">
      <div className="flex items-start gap-2">
        {!planned && <CheckIcon aria-hidden="true" weight="bold" className="mt-0.5 size-4 shrink-0 text-brand" />}
        <div className="min-w-0 grow">
          <p className="text-sm"><span className={cn('inline-block first-letter:uppercase', planned ? 'font-medium' : 'text-soft')}>{moment}</span>{planned && (fixed ? <span className="ml-2 text-xs text-soft">{tx('Sin informe', 'No report')}</span> : visit.day < today && <span className="ml-2 text-xs font-medium text-bad">{tx('Falta el informe', 'Report missing')}</span>)}</p>
          {visit.people.length > 0 && <p className="text-xs text-soft"><Names ids={visit.people} /></p>}
          {changed && <p className="mt-1 text-sm">{changed}</p>}
          {clash && <p className="mt-1 flex items-start gap-1.5 text-sm"><WarningIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span className="min-w-0">{words.clashAt(clash, visit.id)}</span></p>}
        </div>
        {(mayRemove || (mayWrite && !planned)) && !fixed && <DropdownMenu>
          <DropdownMenuTrigger asChild><Base variant="ghost" size="icon-sm" className="-mt-1 -mr-2 text-soft" aria-label={tx(`Opciones de la visita: ${moment}`, `Options for the visit: ${moment}`)}><DotsThreeIcon weight="bold" /></Base></DropdownMenuTrigger>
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
      {photos.length > 0 && <div className="mt-3 grid grid-cols-4 gap-2">{photos.map((p, i) => <Photo key={p.id} src={photo(p.id)} alt={tx(`Foto ${i + 1} de la visita`, `Visit photo ${i + 1}`)} onOpen={(shape) => setShown({ id: p.id, shape })} onFailed={(failed) => setLost((all) => [...all.filter((x) => x !== p.id), ...(failed ? [p.id] : [])])} />)}</div>}
      {lost.length > 0 && <p role="status" className="mt-2 text-sm">{lost.length === 1 ? tx('Una foto no abrió. Tócala para intentar otra vez.', 'One photo didn’t load. Tap it to try again.') : tx(`${lost.length} fotos no abrieron. Tócalas para intentar otra vez.`, `${lost.length} photos didn’t load. Tap them to try again.`)}</p>}
      {coming > 0 && <p className="mt-2 text-sm">{coming === 1 ? tx('Falta 1 foto por llegar.', '1 photo still to arrive.') : tx(`Faltan ${coming} fotos por llegar.`, `${coming} photos still to arrive.`)}</p>}
      {(fixes || (planned && mayWrite)) && <div className="mt-2.5 flex flex-wrap gap-2">
        {planned && mayWrite && <Button size="sm" onClick={onReport}>{tx('Escribir informe', 'Write report')}</Button>}
        {fixes && <Button size="sm" onClick={() => setOpen('plan')}>{tx('Cambiar visita', 'Change visit')}</Button>}
      </div>}
      {open === 'plan' && <PlanSheet job={visit.job} visit={visit} onClose={close} />}
      {open === 'remove' && <Ask title={tx('Borrar la visita', 'Delete the visit')} yes={tx('Borrar visita', 'Delete visit')} action={{ do: 'removeVisit', id: visit.id }} onClose={close}>{planned ? tx('El equipo deja de verla. No se puede deshacer.', 'The crew stops seeing it. You can’t undo it.') : tx('También se borran su informe y sus fotos. No se puede deshacer.', 'This also deletes its report and photos. You can’t undo it.')}</Ask>}
      {shown && <Sheet title={tx('Foto', 'Photo')} onClose={() => setShown(null)} footer={<Button onClick={() => setShown(null)}>{tx('Cerrar', 'Close')}</Button>}><img src={photo(shown.id)} alt={tx('Foto de la visita', 'Visit photo')} style={{ aspectRatio: shown.shape, width: `min(100%, ${70 * shown.shape}dvh)` }} className="mx-auto rounded-md bg-ink/8" /></Sheet>}
    </div>
  )
}

/** The visits of a job, the newest first. `here` is today's visit without a report, and `reporting`: the main button already writes one. */
export function Visits({ job, here, reporting, said, onReport, onPlan }: { said?: Said; job: CrewOrder; here?: Visit; reporting: boolean; onReport: (visit?: Visit) => void; onPlan: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const changed = useChanges(job.id), clashes = useMemo(() => clashesAhead(view, today), [view, today])
  const all = runs(view.me), fixed = !isOpen(job), visits = visitsOf(view, job.id).reverse()
  return (
    <Part title={tx('Visitas', 'Visits')} count={visits.length || undefined} action={!fixed && <span className="flex flex-wrap justify-end">{!here && !reporting && <Button look="quiet" size="sm" icon="camera" className="sm:hidden" onClick={() => onReport(here)}>{tx('Informe', 'Report')}</Button>}{all && <Button look="quiet" size="sm" icon="plus" onClick={onPlan}>{tx('Planear', 'Plan')}</Button>}</span>}>
      <Grow>{visits.length ? <Rows>{visits.map((v) => <VisitEntry key={v.id} said={said} visit={v} clashes={clashes} fixed={fixed} changed={changed(v)} onReport={() => onReport(v)} />)}</Rows> : <p className="text-sm text-soft">{fixed ? tx('No hubo visitas.', 'There were no visits.') : all ? tx('Planea la primera visita y saldrá en la agenda.', 'Plan the first visit and it will be on the schedule.') : tx('Todavía no hay visitas.', 'No visits yet.')}</p>}</Grow>
    </Part>
  )
}
