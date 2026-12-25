import { useRef, useState } from 'react'
import { MAX } from '../domain/actions'
import type { Visit } from '../domain/types'
import { tasksOf, waiting } from '../domain/work'
import { useLabels } from '../labels'
import { useLang } from '../lang'
import { newId, useStore } from '../store'
import { useSay } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { Button, Field, People, Sheet, Tick, useSave } from '../ui/kit'
import { shrink } from '../ui/photos'

export function PlanSheet({ job, visit, onClose }: { job: string; visit?: Visit; onClose: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const owner = view.owner!
  const [id] = useState(() => visit?.id ?? newId())
  const [day, setDay] = useState(visit?.day ?? today)
  const [time, setTime] = useState(visit?.time ?? '')
  const [plan, setPlan] = useState(visit?.plan ?? '')
  const crew = owner.orders.find((o) => o.id === job)!.crew
  // Untouched names follow the visit, which somebody else may change meanwhile.
  const [chosen, setPeople] = useState<string[] | null>(null)
  const people = chosen ?? owner.visits.find((v) => v.id === id)?.people ?? crew
  const { names } = useLabels()
  const outside = people.filter((p) => !crew.includes(p) && owner.people.find((x) => x.id === p)?.role !== 'owner')
  return (
    <Sheet title={visit ? tx('Cambiar visita', 'Change visit') : tx('Planear visita', 'Plan a visit')} onClose={onClose} onSubmit={async () => { if (await save({ do: 'planVisit', id, visit: { job, day, time: time || null, people: visit ? chosen : people, plan: plan.trim() } })) onClose() }} footer={<Button look="main" type="submit" busy={busy}>{tx('Guardar visita', 'Save visit')}</Button>}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={tx('Día', 'Day')} type="date" required value={day} onChange={(e) => setDay(e.target.value)} />
        <Field label={tx('Hora', 'Time')} type="time" optional value={time} onChange={(e) => setTime(e.target.value)} />
      </div>
      <People label={tx('Quién va', 'Who goes')} from={owner.people.filter((p) => p.active || people.includes(p.id))} value={people} onChange={setPeople} />
      {outside.length > 0 && <p className="text-sm">{outside.length === 1 ? tx(`${names(outside)} no está en el equipo de este trabajo y no verá la visita.`, `${names(outside)} isn’t on this job’s crew and won’t see the visit.`) : tx(`${names(outside)} no están en el equipo de este trabajo y no verán la visita.`, `${names(outside)} aren’t on this job’s crew and won’t see the visit.`)}</p>}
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
  // It stays here with its words, even if somebody takes this person off the job meanwhile.
  const [first] = useState(() => view.orders.find((o) => o.id === job)!)
  const order = view.orders.find((o) => o.id === job) ?? first
  const planned = visit?.people ?? []
  const from = view.owner ? view.owner.people.filter((p) => p.active || planned.includes(p.id)) : view.people.filter((p) => order.crew.includes(p.id) || planned.includes(p.id))
  const [day, setDay] = useState(visit?.day ?? today)
  const [people, setPeople] = useState(planned.length ? planned : view.owner ? order.crew : [view.me.id])
  const [report, setReport] = useState(visit?.report ?? '')
  const [done, setDone] = useState<string[]>([])
  const [photos, setPhotos] = useState<{ id: string; picture: Blob; src: string }[]>([])
  /** The same list, at once. Several photos can come and go between two drawings. */
  const kept = useRef(photos)
  const keep = (next: typeof photos) => { kept.current = next; setPhotos(next) }
  /** One choice of photos after the other, so each knows how much room is left. */
  const reading = useRef(Promise.resolve())
  const [unread, setUnread] = useState(false)
  const [over, setOver] = useState(false)
  /** Photos that the phone is still making smaller. Saving waits for them. */
  const [coming, setComing] = useState(0)
  const saved = view.photos.filter((p) => p.visit === id && !photos.some((x) => x.id === p.id)).length
  // Before the approval a visit is only to look, so no task can be finished.
  const look = waiting(order)
  const left = look ? [] : tasksOf(view, job).filter((t) => !t.done || done.includes(t.id))
  const pick = (files: File[]) => {
    setUnread(false)
    setOver(false)
    setComing((n) => n + files.length)
    reading.current = reading.current.then(async () => {
      for (const file of files) {
        if (saved + kept.current.length >= MAX.photos) setOver(true)
        else try {
          const picture = await shrink(file)
          keep([...kept.current, { id: newId(), picture, src: URL.createObjectURL(picture) }])
        } catch { setUnread(true) }
        setComing((n) => n - 1)
      }
    })
  }
  const submit = async () => { if (await save({ do: 'reportVisit', id, job, day, people, report: report.trim(), tasks: look ? [] : done }, ...photos.map((p) => () => addPhoto(id, p.id, p.picture)))) { onClose(); say(tx('Informe guardado', 'Report saved')) } }
  return (
    <Sheet title={tx('Informe de visita', 'Visit report')} onClose={onClose} onSubmit={coming ? undefined : submit} footer={<Button look="main" type="submit" busy={busy || coming > 0}>{tx('Guardar informe', 'Save report')}</Button>}>
      <p className="text-soft">{order.number}, {order.title}</p>
      <Field label={look ? tx('Qué viste y qué mediste', 'What you saw and measured') : tx('Qué se hizo y qué falta', 'What was done and what is left')} required missing={look ? tx('Escribe qué viste.', 'Write what you saw.') : tx('Escribe qué se hizo.', 'Write what was done.')} lines={4} maxLength={MAX.report} value={report} onChange={(e) => setReport(e.target.value)} />
      {left.length > 0 && <fieldset><legend className="mb-1.5 text-sm font-medium">{tx('Tareas que quedaron listas', 'Tasks now finished')}</legend>{left.map((t) => <Tick key={t.id} checked={done.includes(t.id)} onChange={(on) => setDone(on ? [...done, t.id] : done.filter((x) => x !== t.id))}>{t.what}</Tick>)}</fieldset>}
      <div>
        <p className="mb-1.5 text-sm font-medium">{tx('Fotos', 'Photos')}</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {photos.map((p, i) => (
            <div key={p.id} className="relative"><img src={p.src} alt={tx(`Foto nueva ${i + 1}`, `New photo ${i + 1}`)} className="aspect-square w-full rounded-md object-cover outline outline-1 -outline-offset-1 outline-black/10" />{!view.photos.some((x) => x.id === p.id) && <button type="button" aria-label={tx(`Quitar foto ${i + 1}`, `Remove photo ${i + 1}`)} className="absolute top-1 right-1 grid size-9 place-items-center rounded-md bg-ink/80 text-white" onClick={() => { setOver(false); keep(kept.current.filter((x) => x !== p)) }}><Icon name="close" /></button>}</div>
          ))}
          <label className="grid aspect-square cursor-pointer place-content-center justify-items-center gap-1 rounded-md border border-dashed border-input text-sm font-medium hover:bg-muted has-focus-visible:outline-2 has-focus-visible:outline-brand"><Icon name="camera" className="size-6" />{tx('Añadir', 'Add')}<input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { /* Emptying the field empties its list too. */ const files = [...(e.target.files ?? [])]; e.target.value = ''; pick(files) }} /></label>
        </div>
        {coming > 0 && <p role="status" className="mt-2 text-sm text-soft">{coming === 1 ? tx('Preparando 1 foto', 'Getting 1 photo ready') : tx(`Preparando ${coming} fotos`, `Getting ${coming} photos ready`)}</p>}
        {unread && <p role="alert" className="mt-2 font-medium text-bad">{tx('Una foto no se pudo leer. Prueba con otra.', 'One photo could not be read. Try another.')}</p>}
        {over && <p role="alert" className="mt-2 font-medium text-bad">{tx(`Caben hasta ${MAX.photos} fotos en una visita.`, `${MAX.photos} photos is the limit for one visit.`)}</p>}
      </div>
      <Field label={tx('Día', 'Day')} type="date" required max={today} value={day} onChange={(e) => setDay(e.target.value)} />
      <People label={tx('Quién fue', 'Who went')} required missing={tx('Marca al menos a una persona.', 'Check at least one person.')} from={from} value={people} onChange={setPeople} />
      {trouble}
    </Sheet>
  )
}
