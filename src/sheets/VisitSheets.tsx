import { useState } from 'react'
import { MAX } from '../domain/actions'
import { runs, type Visit } from '../domain/types'
import { alone, joining, orAlone, tasksOf, waiting } from '../domain/work'
import { titleOf, useLabels } from '../labels'
import { useLang } from '../lang'
import { cn } from '../lib/utils'
import { newId, useStore } from '../store'
import { useSay } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { Button, Field, People, Sheet, Tick, useSave } from '../ui/kit'
import { shrink } from '../ui/photos'
import { clashesWith } from './clash'

/** Says who is already somewhere else at that time. It warns and never stops. */
export function Clash({ visit, place }: { visit: Pick<Visit, 'id' | 'job' | 'day' | 'people'> & { time: string }; place?: string }) {
  const { view, today } = useStore()
  const { alreadyAt } = useLabels()
  const found = clashesWith(view, visit, today, place)
  return found.length ? <div role="status" className="space-y-1 text-sm">{found.map((c) => <p key={c.key}>{alreadyAt(c, visit.id)}</p>)}</div> : null
}

export function PlanSheet({ job, visit, onClose }: { job: string; visit?: Visit; onClose: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const say = useSay()
  const [id] = useState(() => visit?.id ?? newId())
  const [day, setDay] = useState(visit?.day ?? today)
  const [time, setTime] = useState(visit?.time ?? '')
  const [plan, setPlan] = useState(visit?.plan ?? '')
  const { crew } = view.orders.find((o) => o.id === job)!
  const [people, setPeople] = useState(() => orAlone(view, visit?.people ?? crew))
  const { words, dayFor } = useLabels()
  const joins = joining(view, { crew }, people)
  const submit = async () => {
    if (!await save({ do: 'planVisit', id, visit: { job, day, time: time || null, people, plan: plan.trim() } })) return
    onClose()
    // Off the visit is not off the job, and their tasks are still theirs.
    const kept = (visit?.people ?? []).filter((p) => !people.includes(p)).flatMap((p) => { const n = tasksOf(view, job).filter((t) => t.who === p && !t.done).length; return n ? [tx(`${words.name(p)} todavía tiene ${n} ${n === 1 ? 'tarea' : 'tareas'} aquí.`, `${words.name(p)} still has ${n} ${n === 1 ? 'task' : 'tasks'} here.`)] : [] })
    say([tx('Visita guardada.', 'Visit saved.'), words.joined(joins), ...kept].filter(Boolean).join(' '), joins.length ? undefined : visit ? { do: 'planVisit', id, visit: { job, day: visit.day, time: visit.time, people: visit.people, plan: visit.plan } } : { do: 'removeVisit', id })
  }
  return (
    <Sheet title={visit ? tx('Cambiar visita', 'Change visit') : tx('Planear visita', 'Plan a visit')} onClose={onClose} onSubmit={submit} footer={<Button look="main" type="submit" busy={busy}>{tx('Guardar visita', 'Save visit')}</Button>}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={tx('Día', 'Day')} type="date" required value={day} onChange={(e) => setDay(e.target.value)} />
        <Field label={tx('Hora', 'Time')} type="time" optional value={time} onChange={(e) => setTime(e.target.value)} />
      </div>
      {!alone(view) && <People label={tx('Quién va', 'Who goes')} from={view.people.filter((p) => p.active || people.includes(p.id))} value={people} onChange={setPeople} about={(p) => { const has = dayFor(p, { id, day, time: time || null }); return <span className={cn('block text-xs', has?.clash ? 'font-medium' : 'text-soft')}>{has?.text ?? '\u00a0'}</span> }} />}
      {joins.length > 0 && <p role="status" className="text-sm">{words.willJoin(joins)}</p>}
      {alone(view) && <Clash visit={{ id, job, day, time, people }} />}
      <Field label={tx('Qué se hará', 'What will be done')} optional lines={3} maxLength={MAX.plan} value={plan} onChange={(e) => setPlan(e.target.value)} />
      {trouble}
    </Sheet>
  )
}

export function ReportSheet({ job, visit, onClose }: { job: string; visit?: Visit; onClose: () => void }) {
  const { view, today, addPhoto } = useStore()
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const say = useSay()
  const [id] = useState(() => visit?.id ?? newId())
  const order = view.orders.find((o) => o.id === job)!
  const planned = visit?.people ?? []
  // An owner or a manager may add anyone. The crew writes for the people on the job.
  const all = runs(view.me), one = alone(view)
  const from = view.people.filter((p) => planned.includes(p.id) || (p.active && (all || order.crew.includes(p.id))))
  const [day, setDay] = useState(visit?.day ?? today)
  const [people, setPeople] = useState(planned.length ? planned : one ? [one] : all ? order.crew : [view.me.id])
  const [report, setReport] = useState(visit?.report ?? '')
  const [done, setDone] = useState<string[]>([])
  const [photos, setPhotos] = useState<{ id: string; picture: Blob; src: string }[]>([])
  const [unread, setUnread] = useState(false)
  // Before the approval a visit is only to look, so no task can be finished.
  const look = waiting(order)
  const left = look ? [] : tasksOf(view, job).filter((t) => !t.done || done.includes(t.id))
  const pick = async (files: FileList | null) => {
    setUnread(false)
    for (const file of files ?? []) {
      try {
        const picture = await shrink(file)
        setPhotos((all) => [...all, { id: newId(), picture, src: URL.createObjectURL(picture) }])
      } catch { setUnread(true) }
    }
  }
  const submit = async () => { if (await save({ do: 'reportVisit', id, job, day, people, report: report.trim(), tasks: look ? [] : done }, ...photos.map((p) => () => addPhoto(id, p.id, p.picture)))) { onClose(); say(tx('Informe guardado', 'Report saved')) } }
  return (
    <Sheet title={tx('Informe de visita', 'Visit report')} onClose={onClose} onSubmit={submit} footer={<Button look="main" type="submit" busy={busy}>{tx('Guardar informe', 'Save report')}</Button>}>
      <p className="text-soft">{titleOf(order)}</p>
      <Field label={look ? tx('Qué viste y qué mediste', 'What you saw and measured') : tx('Qué se hizo y qué falta', 'What was done and what is left')} required missing={look ? tx('Escribe qué viste.', 'Write what you saw.') : tx('Escribe qué se hizo.', 'Write what was done.')} lines={4} maxLength={MAX.report} value={report} onChange={(e) => setReport(e.target.value)} />
      {left.length > 0 && <fieldset><legend className="mb-1.5 text-sm font-medium">{tx('Tareas que quedaron listas', 'Tasks now finished')}</legend>{left.map((t) => <Tick key={t.id} checked={done.includes(t.id)} onChange={(on) => setDone(on ? [...done, t.id] : done.filter((x) => x !== t.id))}>{t.what}</Tick>)}</fieldset>}
      <div>
        <p className="mb-1.5 text-sm font-medium">{tx('Fotos', 'Photos')}</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {photos.map((p, i) => (
            <div key={p.id} className="relative"><img src={p.src} alt={tx(`Foto nueva ${i + 1}`, `New photo ${i + 1}`)} className="aspect-square w-full rounded-md object-cover outline outline-1 -outline-offset-1 outline-black/10" /><button type="button" aria-label={tx(`Quitar foto ${i + 1}`, `Remove photo ${i + 1}`)} className="absolute top-1 right-1 grid size-9 place-items-center rounded-md bg-ink/80 text-white" onClick={() => setPhotos(photos.filter((x) => x !== p))}><Icon name="close" /></button></div>
          ))}
          <label className="grid aspect-square cursor-pointer place-content-center justify-items-center gap-1 rounded-md border border-dashed border-input text-sm font-medium hover:bg-muted has-focus-visible:outline-2 has-focus-visible:outline-brand"><Icon name="camera" className="size-6" />{tx('Añadir', 'Add')}<input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { void pick(e.target.files); e.target.value = '' }} /></label>
        </div>
        {unread && <p role="alert" className="mt-2 font-medium text-bad">{tx('Una foto no se pudo leer. Prueba con otra.', 'One photo could not be read. Try another.')}</p>}
      </div>
      <Field label={tx('Día', 'Day')} type="date" required max={today} value={day} onChange={(e) => setDay(e.target.value)} />
      {!(one && people.length) && <People label={tx('Quién fue', 'Who went')} required missing={tx('Marca al menos a una persona.', 'Check at least one person.')} from={from} value={people} onChange={setPeople} />}
      {trouble}
    </Sheet>
  )
}
