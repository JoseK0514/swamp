import { ArrowClockwiseIcon, CaretRightIcon, CircleNotchIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { MAX } from '../domain/actions'
import { leftIn } from '../domain/attention'
import { LENGTHS, runs, type Visit } from '../domain/types'
import { alone, joining, orAlone, tasksOf, waiting } from '../domain/work'
import { titleOf, useLabels, type Failure } from '../labels'
import { useLang } from '../lang'
import { cn } from '../lib/utils'
import { isSaved, sendPhotos, sendWords, type Report, type Tries } from '../report'
import { newId, useStore } from '../store'
import { Names, useSay } from '../ui/bits'
import { Done, Grow } from '../ui/flow'
import { Icon } from '../ui/Icon'
import { Button, Field, Frame, People, Select, Sheet, Tick, useSave, useSeen } from '../ui/kit'
import { shrink } from '../ui/photos'
import { clashesWith } from './clash'

/** Says who is already somewhere else at that time. It warns and never stops. */
export function Clash({ visit, place }: { visit: Pick<Visit, 'id' | 'job' | 'day' | 'people' | 'minutes'> & { time: string }; place?: string }) {
  const { view, today } = useStore()
  const { alreadyAt } = useLabels()
  const found = clashesWith(view, visit, today, place)
  return <Grow role="status" className="space-y-1 text-sm">{found.length > 0 && found.map((c) => <p key={c.key}>{alreadyAt(c, visit.id)}</p>)}</Grow>
}

/** The day of a visit, its hour and how long it takes. Without an hour it has no length. `inOptional`: all of it can stay empty, so its title says that once. */
export function When({ value: { day, time, minutes }, onChange, required, wrong, inOptional }: { inOptional?: boolean; value: { day: string; time: string; minutes: number | null }; onChange: (v: { day: string; time: string; minutes: number | null }) => void; required: boolean; wrong: string | false }) {
  const { tx } = useLang()
  const grid = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-x-5 gap-y-4 sm:grid-cols-2'
  const long = (n: number) => [n >= 60 && `${Math.floor(n / 60)} h`, n % 60 > 0 && `${n % 60} min`].filter(Boolean).join(' ')
  return (
    <div>
      <div className={grid}>
        <Field label={tx('Día', 'Day')} type="date" required={required} wrong={wrong} value={day} onChange={(e) => onChange({ day: e.target.value, time, minutes })} />
        <Field label={tx('Hora', 'Time')} type="time" optional={!inOptional} value={time} onChange={(e) => onChange({ day, time: e.target.value, minutes: e.target.value ? minutes : null })} />
      </div>
      <Grow className={cn(grid, 'pt-4')}>{time && <Select label={tx('Cuánto dura', 'How long')} value={minutes ?? ''} onChange={(e) => onChange({ day, time, minutes: Number(e.target.value) || null })}>
        <option value="">{tx('Sin decir', 'Not set')}</option>
        {LENGTHS.map((n) => <option key={n} value={n}>{long(n)}</option>)}
      </Select>}</Grow>
    </div>
  )
}

export function PlanSheet({ job, visit, onClose }: { job: string; visit?: Visit; onClose: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const say = useSay()
  const [id] = useState(() => visit?.id ?? newId())
  const [when, setWhen] = useState({ day: visit?.day ?? today, time: visit?.time ?? '', minutes: visit?.minutes ?? null })
  const { day, time, minutes } = when
  const [plan, setPlan] = useState(visit?.plan ?? '')
  const { crew } = view.orders.find((o) => o.id === job)!
  // Untouched names follow the visit, which somebody else may change meanwhile.
  const [chosen, setPeople] = useState<string[] | null>(null)
  const people = orAlone(view, chosen ?? view.visits.find((v) => v.id === id)?.people ?? crew)
  const { words, dayFor, problem } = useLabels()
  const seen = useSeen(visit && { day: visit.day, time: visit.time, minutes: visit.minutes, plan: visit.plan })
  const joins = joining(view, { crew }, people)
  const submit = async () => {
    const next = { day, time: time || null, minutes, plan: plan.trim() }
    const also = clashesWith(view, { id, job, day, time, minutes, people }, today).map((c) => `${words.clashAt(c, id)}.`)
    if (!await save({ do: 'planVisit', id, visit: { ...next, job, people: visit ? chosen : people }, from: seen(next) })) return
    onClose()
    // Off the visit is not off the job, and their tasks are still theirs.
    const kept = (visit?.people ?? []).filter((p) => !people.includes(p)).flatMap((p) => { const n = tasksOf(view, job).filter((t) => t.who === p && !t.done).length; return n ? [tx(`${words.name(p)} todavía tiene ${n} ${n === 1 ? 'tarea' : 'tareas'} aquí.`, `${words.name(p)} still has ${n} ${n === 1 ? 'task' : 'tasks'} here.`)] : [] })
    say([tx('Visita guardada.', 'Visit saved.'), ...also, words.joined(joins), ...kept].filter(Boolean).join(' '), joins.length ? undefined : visit ? { do: 'planVisit', id, visit: { job, day: visit.day, time: visit.time, minutes: visit.minutes, people: chosen && visit.people, plan: visit.plan }, from: [next] } : { do: 'removeVisit', id, from: [next] })
  }
  return (
    <Sheet title={visit ? tx('Cambiar visita', 'Change visit') : tx('Planear visita', 'Plan a visit')} onClose={onClose} onSubmit={submit} footer={<Button look="main" type="submit" busy={busy}>{tx('Guardar visita', 'Save visit')}</Button>}>
      <When value={when} onChange={setWhen} required wrong={!!day && day < today && day !== visit?.day && problem.past} />
      {alone(view) && <Clash visit={{ id, job, ...when, people }} />}
      {!alone(view) && <People label={tx('Quién va', 'Who goes')} from={view.people.filter((p) => p.active || people.includes(p.id))} value={people} onChange={setPeople} about={(p) => { const has = dayFor(p, { id, job, ...when }); return <span className={cn('block text-xs', has?.clash ? 'font-medium' : 'text-soft')}>{has?.text ?? '\u00a0'}</span> }} />}
      <Grow role="status">{joins.length > 0 && <p className="text-sm">{words.willJoin(joins)}</p>}</Grow>
      <Field label={tx('Qué se hará', 'What will be done')} optional lines={3} maxLength={MAX.plan} value={plan} onChange={(e) => setPlan(e.target.value)} />
      {trouble}
    </Sheet>
  )
}

/** What a report brought, for the words of its confirmation. */
interface Sent { about: string; photos: number; tasks: number; ready: boolean }

/** The report of a visit, and in the same place that it is saved. */
export function ReportSheet({ onClose, ...rest }: { job: string; visit?: Visit; onClose: () => void }) {
  const [sent, setSent] = useState<Sent | null>(null)
  return <Frame>{sent ? <Reported {...sent} onClose={onClose} /> : <ReportForm {...rest} onClose={onClose} onSent={setSent} />}</Frame>
}
function Reported({ about, photos, tasks, ready, onClose }: Sent & { onClose: () => void }) {
  const { tx } = useLang()
  const at = useRef<HTMLDivElement>(null), [shown] = useState(Date.now)
  // It took the place of the form, and the button that had the focus is gone.
  useEffect(() => { const next = requestAnimationFrame(() => at.current?.focus()); return () => cancelAnimationFrame(next) }, [])
  const has = [photos > 0 && (photos === 1 ? tx('1 foto', '1 photo') : tx(`${photos} fotos`, `${photos} photos`)), tasks > 0 && (tasks === 1 ? tx('1 tarea terminada', '1 task finished') : tx(`${tasks} tareas terminadas`, `${tasks} tasks finished`))].filter(Boolean).join(', ')
  return (
    // The button is where "Save report" was, and the second press of a double tap must not close this unseen.
    <Sheet title={tx('Informe de visita', 'Visit report')} onClose={onClose} onSubmit={() => { if (Date.now() - shown > 500) onClose() }} footer={<Button look="main" type="submit">{tx('Listo', 'Done')}</Button>}>
      <div ref={at} tabIndex={-1} className="grid justify-items-center gap-1 py-4 text-center outline-none">
        <Done big className="mb-3" />
        <p className="text-title font-semibold">{tx('Informe guardado', 'Report saved')}</p>
        <p className="text-soft">{about}</p>
        {has && <p className="text-soft tabular-nums">{has}</p>}
        {ready && <p className="mt-2">{tx('El trabajo queda por revisar.', 'The job is ready to check.')}</p>}
      </div>
    </Sheet>
  )
}

function ReportForm({ job, visit, onClose, onSent }: { job: string; visit?: Visit; onClose: () => void; onSent: (sent: Sent) => void }) {
  const store = useStore(), { view, today } = store
  const { tx } = useLang()
  const { words, full, openTasks, openVisits } = useLabels()
  const { save, busy, trouble } = useSave()
  const [id, setId] = useState(() => visit?.id ?? newId())
  // It stays here with its words, even if somebody takes this person off the job meanwhile.
  const [first] = useState(() => view.orders.find((o) => o.id === job)!)
  const order = view.orders.find((o) => o.id === job) ?? first
  const [planned] = useState(visit?.people ?? [])
  // An owner or a manager may add anyone. The crew writes for the people on the job.
  const all = runs(view.me), one = alone(view)
  const from = view.people.filter((p) => planned.includes(p.id) || (p.active && (all || order.crew.includes(p.id))))
  const [day, setDay] = useState(visit?.day ?? today)
  const [people, setPeople] = useState(planned.length ? planned : one ? [one] : all ? order.crew : [view.me.id])
  const [report, setReport] = useState(visit?.report ?? '')
  const [done, setDone] = useState<string[]>([])
  const [finished, setFinished] = useState(false)
  const [more, setMore] = useState(!people.length)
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
  /** Nobody had written about this visit when the form opened. */
  const [fresh] = useState(!visit || visit.report === null)
  const tries = useRef<Tries>({ known: fresh ? [] : [visit!.report!], sent: null })
  const going = useRef(false)
  /** The last try failed, and why. */
  const [failed, setFailed] = useState<Failure | null>(null)
  /** How each photo goes on its way up. One that arrived is in `view.photos`. */
  const [way, setWay] = useState<Record<string, 'going' | 'there' | 'failed'>>({})
  /** Who reported this visit first. This one goes beside theirs. */
  const [other, setOther] = useState<{ by: string | null } | null>(null)
  const saved = view.photos.filter((p) => p.visit === id && !photos.some((x) => x.id === p.id)).length
  const unsent = photos.filter((p) => !view.photos.some((x) => x.id === p.id)).length, pictured = photos.length + saved + coming > 0
  // Before the approval a visit is only to look, so no task can be finished.
  const look = waiting(order)
  const left = look ? [] : tasksOf(view, job).filter((t) => !t.done || done.includes(t.id))
  const mayFinish = order.stage === 'open' && !look
  const still = leftIn(view, job, today), openLeft = left.filter((t) => !t.done && !done.includes(t.id)).length, visitsLeft = still.visits.filter((v) => v.id !== id)
  const action: Report = { do: 'reportVisit', id, job, day, people, report: report.trim(), tasks: look ? [] : done, finished: finished && !look, photos: photos.map((p) => p.id) }
  // Its answer got lost, or only a photo is missing.
  const there = failed !== null && isSaved(view, action)
  /** Somebody else reported it first, and this one waits to be saved beside theirs. */
  const beside = !!other && failed === 'changed'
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
  useEffect(() => () => { for (const p of kept.current) URL.revokeObjectURL(p.src) }, [])
  /** `only`: one photo again, when the rest is saved. */
  const submit = async (only?: (typeof photos)[number]) => {
    // Two taps can come before the button changes.
    if (going.current) return
    going.current = true
    const last = { why: 'offline' as Failure | null }
    const up = async () => {
      if (!only) setWay({})
      last.why = await sendPhotos(store, id, only ? [only] : photos, (photo, how) => setWay((all) => ({ ...all, [photo]: how })))
      // After two failures in a row, the others were not even tried.
      if (last.why) setWay((all) => ({ ...Object.fromEntries(photos.map((p) => [p.id, 'failed' as const])), ...all }))
      return last.why
    }
    const ok = await (only ? save(up) : save(async () => (last.why = await sendWords(store, action, fresh, tries.current)), up))
    going.current = false
    const arrived = store.latest().photos
    if (ok && (!only || (isSaved(store.latest(), action) && photos.every((p) => arrived.some((x) => x.id === p.id))))) return onSent({ about: titleOf(order), photos: photos.length, tasks: action.tasks.length, ready: finished && mayFinish })
    // One photo arrived, and something else still waits.
    if (ok) return setFailed((why) => why ?? 'photo')
    setFailed(last.why)
    // Both reports matter. The next try saves this one as its own visit.
    const theirs = last.why === 'changed' && fresh ? store.latest().visits.find((v) => v.id === id) : undefined
    if (theirs && theirs.report !== null && theirs.by !== view.me.id) { setOther({ by: theirs.by }); setId(newId()); tries.current = { known: [], sent: null } }
  }
  return (
    <Sheet title={tx('Informe de visita', 'Visit report')} onClose={onClose} onSubmit={coming ? undefined : () => submit()} footer={<Button look="main" type="submit" busy={busy || coming > 0}>{there && unsent ? tx('Enviar otra vez', 'Send again') : other ? tx('Guardar aparte', 'Save separately') : tx('Guardar informe', 'Save report')}</Button>}>
      <p className="text-soft">{titleOf(order)}</p>
      <Grow>
        <p className="mb-1.5 text-sm font-medium">{tx('Fotos', 'Photos')}</p>
        <div className="grid grid-cols-3 gap-2 max-[19rem]:grid-cols-2 sm:grid-cols-4">
          {photos.map((p, i) => {
            const arrived = view.photos.some((x) => x.id === p.id), how = arrived ? 'there' : way[p.id], says = 'absolute inset-0 grid place-content-center justify-items-center gap-1 rounded-md bg-ink/65 p-1 text-center text-xs font-medium text-white arrive'
            return (
              <div key={p.id} className="arrive relative">
                <img src={p.src} alt={tx(`Foto nueva ${i + 1}`, `New photo ${i + 1}`)} className="aspect-square w-full rounded-md object-cover outline outline-1 -outline-offset-1 outline-black/10" />
                {how === 'going' ? <span className={says}><CircleNotchIcon aria-hidden="true" className="size-6 animate-spin" /><span className="sr-only">{tx(`Enviando foto ${i + 1}`, `Sending photo ${i + 1}`)}</span></span>
                  : how === 'there' ? <span className="arrive absolute right-1 bottom-1 rounded-full bg-white"><Done /><span className="sr-only">{tx(`Foto ${i + 1} enviada`, `Photo ${i + 1} sent`)}</span></span>
                  : how === 'failed' && (there && failed !== 'noRoom' ? <button type="button" aria-label={tx(`No llegó la foto ${i + 1}. Intentar otra vez`, `Photo ${i + 1} wasn’t sent. Try again`)} className={cn(says, 'pt-9 -outline-offset-4 focus-visible:outline-white')} onClick={() => void submit(p)}><ArrowClockwiseIcon aria-hidden="true" weight="bold" className="size-5 max-[24rem]:hidden" />{tx('Intentar otra vez', 'Try again')}</button> : <span className={says}>{tx('No llegó', 'Not sent')}</span>)}
                {!arrived && how !== 'going' && !busy && <button type="button" aria-label={tx(`Quitar foto ${i + 1}`, `Remove photo ${i + 1}`)} className="absolute top-1 right-1 grid size-8 place-items-center rounded-md bg-ink/80 text-white after:absolute after:-inset-1.5" onClick={() => { if (going.current) return; setOver(false); keep(kept.current.filter((x) => x !== p)); URL.revokeObjectURL(p.src) }}><Icon name="close" /></button>}
              </div>
            )
          })}
          {/* The phone is still making them smaller. */}
          {Array.from({ length: Math.min(coming, Math.max(0, MAX.photos - saved - photos.length)) }, (_, i) => <span key={i} aria-hidden="true" className="grid aspect-square place-items-center rounded-md bg-muted"><CircleNotchIcon className="size-6 animate-spin text-soft" /></span>)}
          <label className="grid aspect-square cursor-pointer place-content-center justify-items-center gap-1 rounded-md border border-dashed border-input text-sm font-medium hover:bg-muted has-focus-visible:outline-2 has-focus-visible:outline-brand"><Icon name="camera" className="size-6" />{tx('Añadir', 'Add')}<input type="file" accept="image/*" multiple className="sr-only" aria-label={tx('Añadir fotos', 'Add photos')} onChange={(e) => { /* Emptying the field empties its list too. */ const files = [...(e.target.files ?? [])]; e.target.value = ''; pick(files) }} /></label>
        </div>
        <p role="status" className="sr-only">{coming > 0 && (coming === 1 ? tx('Preparando 1 foto', 'Getting 1 photo ready') : tx(`Preparando ${coming} fotos`, `Getting ${coming} photos ready`))}</p>
        {unread && <p role="alert" className="mt-2 text-sm font-medium text-bad">{tx('Una foto no se pudo leer. Prueba con otra.', 'One photo could not be read. Try another.')}</p>}
        {over && <p role="alert" className="mt-2 text-sm font-medium text-bad">{tx(`Caben hasta ${MAX.photos} fotos en una visita.`, `${MAX.photos} photos is the limit for one visit.`)}</p>}
      </Grow>
      <Field label={look ? tx('Qué viste y qué mediste', 'What you saw and measured') : tx('Qué se hizo y qué falta', 'What was done and what is left')} required optional={pictured} missing={look ? tx('Escribe qué viste o añade una foto.', 'Write what you saw or add a photo.') : tx('Escribe qué se hizo o añade una foto.', 'Write what was done or add a photo.')} lines={4} maxLength={MAX.report} value={report} onChange={(e) => setReport(e.target.value)} />
      {left.length > 0 && <fieldset><legend className="mb-1.5 text-sm font-medium">{tx('Tareas que quedaron listas', 'Tasks now finished')}</legend>{left.map((t) => <Tick key={t.id} checked={done.includes(t.id)} disabled={!!t.done} onChange={(on) => setDone(on ? [...done, t.id] : done.filter((x) => x !== t.id))}>{t.what}</Tick>)}</fieldset>}
      {mayFinish && <div>
        <Tick checked={finished} onChange={setFinished}>{tx('El trabajo está terminado', 'The job is finished')}</Tick>
        <Grow role="status" className="space-y-1 text-sm">{finished && openLeft + visitsLeft.length > 0 && <>{openLeft > 0 && <p>{openTasks(openLeft)}</p>}{visitsLeft.length > 0 && <p>{openVisits(visitsLeft, false)}</p>}</>}</Grow>
      </div>}
      <Collapsible open={more} onOpenChange={setMore}>
        <CollapsibleTrigger className="group flex min-h-9 w-full flex-wrap items-center gap-x-3 py-1 text-left text-sm pointer-coarse:min-h-11"><span className="flex items-center gap-1.5 font-medium text-brand"><CaretRightIcon aria-hidden="true" className="size-3.5 transition-transform group-data-[state=open]:rotate-90" />{tx('Más detalles', 'More details')}</span><span aria-hidden={more || undefined} className={cn('text-soft transition-opacity first-letter:uppercase', more && 'opacity-0')}>{day === today ? tx('Hoy', 'Today') : day && full(day)}{!one && people.length > 0 && <>. <Names ids={people} /></>}</span></CollapsibleTrigger>
        {/* Closed, its fields still count. One with something wrong opens it. */}
        <CollapsibleContent forceMount onInvalidCapture={() => setMore(true)} className="space-y-5 pt-4">
          <Field label={tx('Día', 'Day')} type="date" required max={today} value={day} onChange={(e) => setDay(e.target.value)} />
          {!(one && people.length) && <People label={tx('Quién fue', 'Who went')} required missing={tx('Marca al menos a una persona.', 'Check at least one person.')} from={from} value={people} onChange={setPeople} />}
        </CollapsibleContent>
      </Collapsible>
      <Grow show role="status" className="text-sm">{there && <p>{tx('El informe ya se guardó.', 'The report is saved.')}{unsent > 0 && (unsent === 1 ? tx(' Falta enviar 1 foto.', ' 1 photo still has to be sent.') : tx(` Falta enviar ${unsent} fotos.`, ` ${unsent} photos still have to be sent.`))}</p>}</Grow>
      <Grow show role="alert" className="text-sm">{beside && <p className={cn('transition-opacity duration-quick', busy && 'opacity-0')}>{tx(`${words.name(other!.by)} ya escribió el informe de esta visita. El tuyo no se guardó todavía. Puedes guardarlo aparte, como otra visita.`, `${words.name(other!.by)} already wrote the report of this visit. Yours isn’t saved yet. You can save it separately, as another visit.`)}</p>}</Grow>
      {!beside && !(there && failed === 'offline') && trouble}
    </Sheet>
  )
}
