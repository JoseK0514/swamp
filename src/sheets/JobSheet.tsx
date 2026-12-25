import { CaretRightIcon } from '@phosphor-icons/react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useState } from 'react'
import { MAX, visitsAfter, type Action, type OrderFields } from '../domain/actions'
import type { CrewOrder, Order } from '../domain/types'
import { alone } from '../domain/work'
import { useLabels } from '../labels'
import { useLang } from '../lang'
import { PlaceSheet } from '../screens/Customers'
import { newId, useStore } from '../store'
import { goTo } from '../ui/back'
import { Button, Choices, Field, People, Select, Sheet, Tick, useSave } from '../ui/kit'
import { Clash } from './VisitSheets'

/** The number after the highest one, with the same letters: A-1056 gives A-1057. The first job is 1001. */
function nextJob(orders: Pick<Order, 'number'>[]) {
  const last = orders.map((o) => o.number.match(/^(.*?)(\d+)$/)).filter((m) => m !== null).sort((a, b) => Number(a[2]) - Number(b[2])).at(-1)
  return last ? `${last[1]}${String(Number(last[2]) + 1).padStart(last[2].length, '0')}` : '1001'
}

/** The visits follow the crew. This says how before it is saved. `was` is the crew that this person saw. */
function WhoGoes({ job, was, crew }: { job: string; was: string[]; crew: string[] }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { names, short } = useLabels()
  const now = view.orders.find((o) => o.id === job)
  const coming = now && crew.join() !== was.join() ? visitsAfter(view.visits, now, crew, today).filter((v) => v.job === job && v.report === null && v.day >= today) : []
  return coming.length ? <div className="text-sm"><p className="font-medium">{tx('Quién irá a las visitas', 'Who will go to the visits')}</p><ul>{coming.map((v) => <li key={v.id}>{short(v.day)}: {v.people.length ? names(v.people) : tx('nadie', 'no one')}</li>)}</ul></div> : null
}

/** Only who works on it: what "Assign someone" opens. */
export function CrewSheet({ job, onClose }: { job: CrewOrder; onClose: () => void }) {
  const { view } = useStore()
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const [was] = useState(job.crew)
  const [crew, setCrew] = useState(was)
  return (
    <Sheet title={tx('Asignar a alguien', 'Assign someone')} onClose={onClose} onSubmit={async () => { if (await save({ do: 'editOrder', id: job.id, set: { crew } })) onClose() }} footer={<Button look="main" type="submit" busy={busy}>{tx('Guardar', 'Save')}</Button>}>
      <People label={tx('¿Quién está en el equipo?', 'Who’s on the crew?')} required missing={tx('Marca al menos a una persona.', 'Check at least one person.')} from={view.people.filter((p) => p.active || crew.includes(p.id))} value={crew} onChange={setCrew} />
      <WhoGoes job={job.id} was={was} crew={crew} />
      {trouble}
    </Sheet>
  )
}

/** An owner's copy of a job has its price limit and its private note. A manager never receives them and never sends them. */
export function JobSheet({ order, place = '', onClose }: { order?: CrewOrder & Partial<Pick<Order, 'limit' | 'note'>>; /** The customer of a new one, already chosen. */ place?: string; onClose: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { problem } = useLabels()
  const { save, busy, trouble } = useSave()
  const { owner } = view, one = alone(view)
  const [id] = useState(() => order?.id ?? newId())
  const [was] = useState<OrderFields>(() => ({ limit: null, note: '', ...(order ?? { number: nextJob(view.orders), place, title: '', about: '', issued: today, crew: [], urgent: false }) }))
  const [f, set] = useState(was)
  const [due, setDue] = useState('')
  const [quote, setQuote] = useState(order?.quote ?? false)
  const [tasks, setTasks] = useState('')
  const [ids] = useState(() => new Map<number, string>())
  const [visit, setVisit] = useState(() => ({ id: newId(), day: '', time: '' }))
  const [addingPlace, setAddingPlace] = useState(false)
  const [more, setMore] = useState(!!order)
  const put = (change: Partial<OrderFields>) => set({ ...f, ...change })
  const number = (v: string) => (v === '' ? null : Number(v))
  const lines = tasks.split('\n').map((t) => t.trim()).filter(Boolean)
  const long = lines.findIndex((t) => t.length > MAX.task) + 1
  const submit = async () => {
    const clean = { number: f.number.trim(), place: f.place, title: f.title.trim(), about: f.about.trim(), issued: f.issued, crew: f.crew, urgent: f.urgent, ...(owner && { limit: f.limit, note: f.note.trim() }) }
    // Only what changed travels, so two people can edit different fields at once.
    const changed = Object.fromEntries(Object.entries(clean).filter(([k, v]) => v !== was[k as keyof OrderFields]))
    lines.forEach((_, i) => ids.has(i) || ids.set(i, newId()))
    const actions: Action[] = [
      // A new job can be there already, when its answer was lost. The rule takes the last words.
      order ? { do: 'editOrder', id, set: changed } : { do: 'addOrder', id, order: { limit: null, note: '', ...clean, quote, due: due || null }, tasks: lines.map((what, i) => ({ id: ids.get(i)!, what })) },
      ...(visit.day ? [{ do: 'planVisit' as const, id: visit.id, visit: { job: id, day: visit.day, time: visit.time || null, people: f.crew, plan: '' } }] : []),
    ]
    if (!await save(...actions)) return
    onClose()
    if (!order) goTo(`job-${id}`)
  }
  return (
    <>
      <Sheet title={order ? tx('Editar trabajo', 'Edit job') : tx('Trabajo nuevo', 'New job')} onClose={onClose} written={f.place !== was.place} onSubmit={submit} footer={<Button look="main" type="submit" busy={busy}>{order ? tx('Guardar', 'Save') : tx('Crear trabajo', 'Create job')}</Button>}>
        <Field label={tx('¿Qué hay que hacer?', 'What needs doing?')} required missing={tx('Escribe qué hay que hacer.', 'Write what needs doing.')} maxLength={MAX.title} hint={order ? undefined : tx('Por ejemplo: reparar la puerta del frente.', 'For example: repair the front door.')} value={f.title} onChange={(e) => put({ title: e.target.value })} />
        <Select label={tx('¿Dónde?', 'Where?')} required missing={tx('Escoge un cliente.', 'Choose a customer.')} value={f.place} onChange={(e) => { if (e.target.value !== '+') return put({ place: e.target.value }); /* Nothing is written yet. */ e.stopPropagation(); setAddingPlace(true) }}>
          <option value="" disabled>{tx('Escoge un cliente', 'Choose a customer')}</option>
          {view.places.filter((p) => p.active || p.id === f.place).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          <option value="+">{tx('Añadir un cliente nuevo', 'Add a new customer')}</option>
        </Select>
        {!order && <Choices label={tx('¿Cómo empieza?', 'How does it start?')} className="sm:grid-cols-2" value={quote ? 'quote' : 'work'} onChange={(v) => setQuote(v === 'quote')} items={[
          { id: 'work', name: tx('Empezar directo', 'Go straight to work'), about: tx('Ya hay acuerdo.', 'You already agreed on it.') },
          { id: 'quote', name: tx('Hacer un estimado primero', 'Make an estimate first'), about: owner ? tx('El trabajo espera el sí del cliente.', 'Work waits for the customer’s yes.') : tx('Lo hace un dueño, y el trabajo espera el sí del cliente.', 'An owner makes it, and work waits for the customer’s yes.') },
        ]} />}
        {!order && <Field label={tx('Fecha límite', 'Due date')} type="date" optional min={f.issued} value={due} onChange={(e) => setDue(e.target.value)} />}
        {!one && <People label={tx('¿Quién está en el equipo?', 'Who’s on the crew?')} from={view.people.filter((p) => p.active || f.crew.includes(p.id))} value={f.crew} onChange={(crew) => put({ crew })} />}
        {order && <WhoGoes job={id} was={was.crew} crew={f.crew} />}
        {!order && <fieldset>
          <legend className="mb-2.5 text-sm font-medium">{tx('Primera visita', 'First visit')} <span className="font-normal text-soft">{tx('opcional', 'optional')}</span></legend>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-x-5 gap-y-4">
            <Field label={tx('Día', 'Day')} type="date" required={!!visit.time} wrong={!!visit.day && visit.day < today && problem.past} value={visit.day} onChange={(e) => setVisit({ ...visit, day: e.target.value })} />
            <Field label={tx('Hora', 'Time')} type="time" value={visit.time} onChange={(e) => setVisit({ ...visit, time: e.target.value })} />
          </div>
        </fieldset>}
        {!order && <Clash visit={{ ...visit, job: id, people: f.crew }} place={f.place} />}
        <Collapsible open={more} onOpenChange={setMore}>
          <CollapsibleTrigger className="group flex min-h-9 items-center gap-1.5 text-sm font-medium text-brand"><CaretRightIcon aria-hidden="true" className="size-3.5 group-data-[state=open]:rotate-90" />{tx('Más detalles', 'More details')}</CollapsibleTrigger>
          {/* Closed, its fields still count. One with something wrong opens it. */}
          <CollapsibleContent forceMount onInvalidCapture={() => setMore(true)} className="space-y-5 pt-4 data-[state=closed]:hidden">
            <Field label={tx('Detalles para el equipo', 'Details for the crew')} optional lines={3} maxLength={MAX.about} value={f.about} onChange={(e) => put({ about: e.target.value })} />
            {!order && <Field label={tx('Tareas, una por línea', 'Tasks, one per line')} optional lines={3} wrong={long ? tx(`La tarea ${long} pasa de ${MAX.task} letras.`, `Task ${long} is over ${MAX.task} characters.`) : lines.length > MAX.tasks && tx(`Escribe hasta ${MAX.tasks} tareas.`, `Write up to ${MAX.tasks} tasks.`)} value={tasks} onChange={(e) => setTasks(e.target.value)} />}
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={tx('Número', 'Number')} optional maxLength={MAX.number} value={f.number} onChange={(e) => put({ number: e.target.value })} hint={tx('Usa el de la orden del cliente si te dieron una.', 'Use the customer’s order number if they gave you one.')} />
              <Field label={tx('Fecha de la orden', 'Order date')} type="date" required value={f.issued} onChange={(e) => put({ issued: e.target.value })} />
              {owner && <Field label={tx('Precio sugerido, $', 'Suggested price, $')} optional type="number" min={0} max={MAX.money} step={0.01} value={f.limit ?? ''} onChange={(e) => put({ limit: number(e.target.value) })} hint={tx('Solo los dueños lo ven.', 'Only owners see this.')} />}
            </div>
            <Tick checked={f.urgent} onChange={(urgent) => put({ urgent })}>{tx('Es urgente. Sale marcado y va primero en Trabajos.', 'Urgent. It is marked and goes first in Jobs.')}</Tick>
            {owner && <Field label={tx('Nota privada', 'Private note')} optional lines={2} maxLength={MAX.about} value={f.note} onChange={(e) => put({ note: e.target.value })} hint={tx('Solo los dueños la ven.', 'Only owners see this.')} />}
          </CollapsibleContent>
        </Collapsible>
        {trouble}
      </Sheet>
      {addingPlace && <PlaceSheet onClose={() => setAddingPlace(false)} onSaved={(place) => put({ place })} />}
    </>
  )
}
