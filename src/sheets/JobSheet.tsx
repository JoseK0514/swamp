import { CaretRightIcon } from '@phosphor-icons/react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useState } from 'react'
import type { OrderFields } from '../domain/actions'
import type { Order } from '../domain/types'
import { useLang } from '../lang'
import { PlaceSheet } from '../screens/Settings'
import { newId, useStore } from '../store'
import { Button, Field, People, Select, Sheet, Tick, useSave } from '../ui/kit'

/** The number after the highest one, with the same letters: A-1056 gives A-1057. The first job is 1001. */
export function nextJob(orders: Pick<Order, 'number'>[]) {
  const last = orders.map((o) => o.number.match(/^(.*?)(\d+)$/)).filter((m) => m !== null).sort((a, b) => Number(a[2]) - Number(b[2])).at(-1)
  return last ? `${last[1]}${String(Number(last[2]) + 1).padStart(last[2].length, '0')}` : '1001'
}

export function JobSheet({ order, onClose }: { order?: Order; onClose: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const owner = view.owner!
  const [id] = useState(() => order?.id ?? newId())
  const [was] = useState<OrderFields>(() => order ?? { number: nextJob(owner.orders), place: '', title: '', about: '', issued: today, days: null, crew: [], urgent: false, limit: null, note: '' })
  const [f, set] = useState(was)
  const [quote, setQuote] = useState(order?.quote ?? false)
  const [tasks, setTasks] = useState('')
  const [ids] = useState(() => new Map<number, string>())
  const [addingPlace, setAddingPlace] = useState(false)
  const put = (change: Partial<OrderFields>) => set({ ...f, ...change })
  const number = (v: string) => (v === '' ? null : Number(v))
  const submit = async () => {
    const clean = { number: f.number.trim(), place: f.place, title: f.title.trim(), about: f.about.trim(), issued: f.issued, days: f.days, crew: f.crew, urgent: f.urgent, limit: f.limit, note: f.note.trim() }
    // Only what changed travels, so two people can edit different fields at once.
    const changed = Object.fromEntries(Object.entries(clean).filter(([k, v]) => v !== was[k as keyof OrderFields]))
    const lines = tasks.split('\n').map((t) => t.trim()).filter(Boolean)
    lines.forEach((_, i) => ids.has(i) || ids.set(i, newId()))
    if (await save(order ? { do: 'editOrder', id, set: changed } : { do: 'addOrder', id, order: { ...clean, quote }, tasks: lines.map((what, i) => ({ id: ids.get(i)!, what })) })) {
      onClose()
      if (!order) location.hash = `job-${id}`
    }
  }
  return (
    <>
      <Sheet title={order ? tx('Editar trabajo', 'Edit job') : tx('Trabajo nuevo', 'New job')} onClose={onClose} onSubmit={submit} footer={<Button look="main" type="submit" busy={busy}>{order ? tx('Guardar', 'Save') : tx('Crear trabajo', 'Create job')}</Button>}>
        <Field label={tx('¿Qué hay que hacer?', 'What needs doing?')} required maxLength={120} placeholder={tx('Reparar la puerta del frente', 'Repair the front door')} value={f.title} onChange={(e) => put({ title: e.target.value })} />
        <Select label={tx('¿Dónde?', 'Where?')} required value={f.place} onChange={(e) => (e.target.value === '+' ? setAddingPlace(true) : put({ place: e.target.value }))}>
          <option value="" disabled>{tx('Escoge un cliente', 'Choose a customer')}</option>
          {owner.places.filter((p) => p.active || p.id === f.place).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          <option value="+">{tx('Añadir un cliente nuevo', 'Add a new customer')}</option>
        </Select>
        {!order && <fieldset>
          <legend className="mb-1.5 text-sm font-medium">{tx('¿Cómo empieza?', 'How does it start?')}</legend>
          <div className="grid gap-2 sm:grid-cols-2">{([[false, tx('Empezar directo', 'Go straight to work'), tx('Ya hay acuerdo.', 'You already agreed on it.')], [true, tx('Enviar un estimado', 'Send an estimate first'), tx('El trabajo espera la aprobación.', 'Work waits for the customer’s yes.')]] as const).map(([value, name, about]) => (
            <label key={name} className="flex items-start gap-2.5 rounded-md border border-input px-3 py-2.5 has-checked:border-brand has-checked:bg-brand-wash has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"><input type="radio" name="start" checked={quote === value} onChange={() => setQuote(value)} className="mt-1 accent-brand outline-none" /><span><span className="block text-sm font-medium">{name}</span><span className="block text-xs text-soft">{about}</span></span></label>
          ))}</div>
        </fieldset>}
        <People label={tx('¿Quién va?', 'Who’s on it?')} from={owner.people.filter((p) => p.active || f.crew.includes(p.id))} value={f.crew} onChange={(crew) => put({ crew })} />
        <Collapsible defaultOpen={!!order}>
          <CollapsibleTrigger className="group flex min-h-9 items-center gap-1.5 text-sm font-medium text-brand"><CaretRightIcon aria-hidden="true" className="size-3.5 group-data-[state=open]:rotate-90" />{tx('Más detalles', 'More details')}</CollapsibleTrigger>
          <CollapsibleContent className="space-y-5 pt-4">
            <Field label={tx('Detalles para el equipo', 'Details for the crew')} optional lines={3} maxLength={4000} value={f.about} onChange={(e) => put({ about: e.target.value })} />
            {!order && <Field label={tx('Tareas, una por línea', 'Tasks, one per line')} optional lines={3} value={tasks} onChange={(e) => setTasks(e.target.value)} />}
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={tx('Número', 'Number')} optional={!!order} required maxLength={40} value={f.number} onChange={(e) => put({ number: e.target.value })} hint={tx('Usa el de la orden del cliente si te dieron una.', 'Use the customer’s order number if they gave you one.')} />
              <Field label={tx('Fecha de la orden', 'Order date')} type="date" required value={f.issued} onChange={(e) => put({ issued: e.target.value })} />
              <Field label={tx('Días para terminar', 'Days to finish')} optional type="number" min={1} max={730} step={1} value={f.days ?? ''} onChange={(e) => put({ days: number(e.target.value) })} hint={quote ? tx('Cuentan desde la aprobación.', 'Counted from the approval.') : undefined} />
              <Field label={tx('Precio sugerido, $', 'Suggested price, $')} optional type="number" min={0} max={9999999} step={0.01} value={f.limit ?? ''} onChange={(e) => put({ limit: number(e.target.value) })} hint={tx('Solo tú lo ves.', 'Only you see this.')} />
            </div>
            <Tick checked={f.urgent} onChange={(urgent) => put({ urgent })}>{tx('Es urgente. Va primero en cada lista.', 'Urgent. It goes first in every list.')}</Tick>
            <Field label={tx('Nota privada', 'Private note')} optional lines={2} maxLength={4000} value={f.note} onChange={(e) => put({ note: e.target.value })} hint={tx('Solo tú la ves.', 'Only you see this.')} />
          </CollapsibleContent>
        </Collapsible>
        {trouble}
      </Sheet>
      {addingPlace && <PlaceSheet onClose={() => setAddingPlace(false)} onSaved={(place) => put({ place })} />}
    </>
  )
}
