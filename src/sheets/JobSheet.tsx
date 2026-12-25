import { CaretRightIcon } from '@phosphor-icons/react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useState } from 'react'
import { MAX, visitsAfter, type Action, type OrderFields } from '../domain/actions'
import type { Order } from '../domain/types'
import { useLabels } from '../labels'
import { useLang } from '../lang'
import { PlaceSheet } from '../screens/Customers'
import { newId, useStore } from '../store'
import { goTo } from '../ui/back'
import { Button, Field, People, Select, Sheet, Tick, useSave } from '../ui/kit'

/** The number after the highest one, with the same letters: A-1056 gives A-1057. The first job is 1001. */
function nextJob(orders: Pick<Order, 'number'>[]) {
  const last = orders.map((o) => o.number.match(/^(.*?)(\d+)$/)).filter((m) => m !== null).sort((a, b) => Number(a[2]) - Number(b[2])).at(-1)
  return last ? `${last[1]}${String(Number(last[2]) + 1).padStart(last[2].length, '0')}` : '1001'
}

export function JobSheet({ order, onClose }: { order?: Order; onClose: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { names, short } = useLabels()
  const { save, busy, trouble } = useSave()
  const owner = view.owner!
  const [id] = useState(() => order?.id ?? newId())
  const [was] = useState<OrderFields>(() => order ?? { number: nextJob(owner.orders), place: '', title: '', about: '', issued: today, days: null, crew: [], urgent: false, limit: null, note: '' })
  const [f, set] = useState(was)
  const [quote, setQuote] = useState(order?.quote ?? false)
  const [tasks, setTasks] = useState('')
  const [ids] = useState(() => new Map<number, string>())
  const [visit, setVisit] = useState(() => ({ id: newId(), day: '', time: '' }))
  const [addingPlace, setAddingPlace] = useState(false)
  const [more, setMore] = useState(!!order)
  const put = (change: Partial<OrderFields>) => set({ ...f, ...change })
  const number = (v: string) => (v === '' ? null : Number(v))
  const lines = tasks.split('\n').map((t) => t.trim()).filter(Boolean)
  // The visits follow the crew. This says how before it is saved.
  const now = owner.orders.find((o) => o.id === order?.id)
  const coming = now && f.crew.join() !== was.crew.join() ? visitsAfter(owner.visits, now, f.crew, today).filter((v) => v.job === now.id && v.report === null && v.day >= today) : []
  const long = lines.findIndex((t) => t.length > MAX.task) + 1
  const submit = async () => {
    const clean = { number: f.number.trim(), place: f.place, title: f.title.trim(), about: f.about.trim(), issued: f.issued, days: f.days, crew: f.crew, urgent: f.urgent, limit: f.limit, note: f.note.trim() }
    // Only what changed travels, so two people can edit different fields at once.
    const against = order ? was : owner.orders.find((o) => o.id === id)
    const changed = Object.fromEntries(Object.entries(clean).filter(([k, v]) => v !== against?.[k as keyof OrderFields]))
    lines.forEach((_, i) => ids.has(i) || ids.set(i, newId()))
    const actions: Action[] = [
      // A new job can be there already, when only its visit was not saved.
      against ? { do: 'editOrder', id, set: changed } : { do: 'addOrder', id, order: { ...clean, quote }, tasks: lines.map((what, i) => ({ id: ids.get(i)!, what })) },
      ...(visit.day ? [{ do: 'planVisit' as const, id: visit.id, visit: { job: id, day: visit.day, time: visit.time || null, people: f.crew, plan: '' } }] : []),
    ]
    if (!await save(...actions)) return
    onClose()
    if (!order) goTo(`job-${id}`)
  }
  return (
    <>
      <Sheet title={order ? tx('Editar trabajo', 'Edit job') : tx('Trabajo nuevo', 'New job')} onClose={onClose} written={f.place !== was.place} onSubmit={submit} footer={<Button look="main" type="submit" busy={busy}>{order ? tx('Guardar', 'Save') : tx('Crear trabajo', 'Create job')}</Button>}>
        <Field label={tx('¿Qué hay que hacer?', 'What needs doing?')} required missing={tx('Escribe qué hay que hacer.', 'Write what needs doing.')} maxLength={MAX.title} placeholder={tx('Reparar la puerta del frente', 'Repair the front door')} value={f.title} onChange={(e) => put({ title: e.target.value })} />
        <Select label={tx('¿Dónde?', 'Where?')} required missing={tx('Escoge un cliente.', 'Choose a customer.')} value={f.place} onChange={(e) => { if (e.target.value !== '+') return put({ place: e.target.value }); /* Nothing is written yet. */ e.stopPropagation(); setAddingPlace(true) }}>
          <option value="" disabled>{tx('Escoge un cliente', 'Choose a customer')}</option>
          {owner.places.filter((p) => p.active || p.id === f.place).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          <option value="+">{tx('Añadir un cliente nuevo', 'Add a new customer')}</option>
        </Select>
        {!order && <fieldset>
          <legend className="mb-1.5 text-sm font-medium">{tx('¿Cómo empieza?', 'How does it start?')}</legend>
          <div className="grid gap-2 sm:grid-cols-2">{([[false, tx('Empezar directo', 'Go straight to work'), tx('Ya hay acuerdo.', 'You already agreed on it.')], [true, tx('Hacer un estimado primero', 'Make an estimate first'), tx('El trabajo espera el sí del cliente.', 'Work waits for the customer’s yes.')]] as const).map(([value, name, about]) => (
            <label key={name} className="flex items-start gap-2.5 rounded-md border border-input px-3 py-2.5 has-checked:border-brand has-checked:bg-brand-wash has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"><input type="radio" name="start" checked={quote === value} onChange={() => setQuote(value)} className="mt-1 accent-brand outline-none" /><span><span className="block text-sm font-medium">{name}</span><span className="block text-xs text-soft">{about}</span></span></label>
          ))}</div>
        </fieldset>}
        <People label={tx('¿Quién está en el equipo?', 'Who’s on the crew?')} from={owner.people.filter((p) => p.active || f.crew.includes(p.id))} value={f.crew} onChange={(crew) => put({ crew })} />
        {coming.length > 0 && <div className="text-sm"><p className="font-medium">{tx('Quién irá a las visitas', 'Who will go to the visits')}</p><ul>{coming.map((v) => <li key={v.id}>{short(v.day)}: {v.people.length ? names(v.people) : tx('nadie', 'no one')}</li>)}</ul></div>}
        {!order && <fieldset>
          <legend className="mb-2.5 text-sm font-medium">{tx('Primera visita', 'First visit')} <span className="font-normal text-soft">{tx('opcional', 'optional')}</span></legend>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-x-5 gap-y-4">
            <Field label={tx('Día', 'Day')} type="date" required={!!visit.time} value={visit.day} onChange={(e) => setVisit({ ...visit, day: e.target.value })} />
            <Field label={tx('Hora', 'Time')} type="time" value={visit.time} onChange={(e) => setVisit({ ...visit, time: e.target.value })} />
          </div>
        </fieldset>}
        <Collapsible open={more} onOpenChange={setMore}>
          <CollapsibleTrigger className="group flex min-h-9 items-center gap-1.5 text-sm font-medium text-brand"><CaretRightIcon aria-hidden="true" className="size-3.5 group-data-[state=open]:rotate-90" />{tx('Más detalles', 'More details')}</CollapsibleTrigger>
          {/* Closed, its fields still count. One with something wrong opens it. */}
          <CollapsibleContent forceMount onInvalidCapture={() => setMore(true)} className="space-y-5 pt-4 data-[state=closed]:hidden">
            <Field label={tx('Detalles para el equipo', 'Details for the crew')} optional lines={3} maxLength={MAX.about} value={f.about} onChange={(e) => put({ about: e.target.value })} />
            {!order && <Field label={tx('Tareas, una por línea', 'Tasks, one per line')} optional lines={3} wrong={long ? tx(`La tarea ${long} pasa de ${MAX.task} letras.`, `Task ${long} is over ${MAX.task} characters.`) : lines.length > MAX.tasks && tx(`Escribe hasta ${MAX.tasks} tareas.`, `Write up to ${MAX.tasks} tasks.`)} value={tasks} onChange={(e) => setTasks(e.target.value)} />}
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={tx('Número', 'Number')} required missing={tx('Escribe un número.', 'Enter a number.')} maxLength={MAX.number} value={f.number} onChange={(e) => put({ number: e.target.value })} hint={tx('Usa el de la orden del cliente si te dieron una.', 'Use the customer’s order number if they gave you one.')} />
              <Field label={tx('Fecha de la orden', 'Order date')} type="date" required value={f.issued} onChange={(e) => put({ issued: e.target.value })} />
              <Field label={tx('Días para terminar', 'Days to finish')} optional type="number" min={1} max={MAX.days} step={1} value={f.days ?? ''} onChange={(e) => put({ days: number(e.target.value) })} hint={quote ? tx('Cuentan desde la aprobación.', 'Counted from the approval.') : undefined} />
              <Field label={tx('Precio sugerido, $', 'Suggested price, $')} optional type="number" min={0} max={MAX.money} step={0.01} value={f.limit ?? ''} onChange={(e) => put({ limit: number(e.target.value) })} hint={tx('Solo los dueños lo ven.', 'Only owners see this.')} />
            </div>
            <Tick checked={f.urgent} onChange={(urgent) => put({ urgent })}>{tx('Es urgente. Va primero en cada lista.', 'Urgent. It goes first in every list.')}</Tick>
            <Field label={tx('Nota privada', 'Private note')} optional lines={2} maxLength={MAX.about} value={f.note} onChange={(e) => put({ note: e.target.value })} hint={tx('Solo los dueños la ven.', 'Only owners see this.')} />
          </CollapsibleContent>
        </Collapsible>
        {trouble}
      </Sheet>
      {addingPlace && <PlaceSheet onClose={() => setAddingPlace(false)} onSaved={(place) => put({ place })} />}
    </>
  )
}
