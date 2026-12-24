import { useState } from 'react'
import type { OrderFields } from '../domain/actions'
import type { Order } from '../domain/types'
import { useLang } from '../lang'
import { PlaceSheet } from '../screens/Settings'
import { newId, useStore } from '../store'
import { Button, Field, People, Select, Sheet, Tick, useSave } from '../ui/kit'

export function OrderSheet({ order, onClose }: { order?: Order; onClose: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const owner = view.owner!
  const [id] = useState(() => order?.id ?? newId())
  const [was] = useState<OrderFields>(() => order ?? { number: '', place: '', title: '', about: '', issued: today, days: null, crew: [], limit: null, note: '' })
  const [f, set] = useState(was)
  const [quote, setQuote] = useState(order?.quote ?? false)
  const [tasks, setTasks] = useState('')
  const [ids] = useState(() => new Map<number, string>())
  const [addingPlace, setAddingPlace] = useState(false)
  const put = (change: Partial<OrderFields>) => set({ ...f, ...change })
  const number = (v: string) => (v === '' ? null : Number(v))
  const submit = async () => {
    const clean = { number: f.number.trim(), place: f.place, title: f.title.trim(), about: f.about.trim(), issued: f.issued, days: f.days, crew: f.crew, limit: f.limit, note: f.note.trim() }
    // Only what changed travels, so two people can edit different fields at once.
    const changed = Object.fromEntries(Object.entries(clean).filter(([k, v]) => v !== was[k as keyof OrderFields]))
    const lines = tasks.split('\n').map((t) => t.trim()).filter(Boolean)
    lines.forEach((_, i) => ids.has(i) || ids.set(i, newId()))
    if (await save(order ? { do: 'editOrder', id, set: changed } : { do: 'addOrder', id, order: { ...clean, quote }, tasks: lines.map((what, i) => ({ id: ids.get(i)!, what })) })) {
      onClose()
      if (!order) location.hash = `orden-${id}`
    }
  }
  return (
    <>
      <Sheet title={order ? tx('Editar orden', 'Edit order') : tx('Nueva orden', 'New order')} onClose={onClose} onSubmit={submit} footer={<Button look="main" type="submit" busy={busy}>{order ? tx('Guardar', 'Save') : tx('Crear orden', 'Create order')}</Button>}>
        <Field label={tx('Trabajo', 'Job')} required maxLength={120} value={f.title} onChange={(e) => put({ title: e.target.value })} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={tx('Número de orden', 'Order number')} required maxLength={40} value={f.number} onChange={(e) => put({ number: e.target.value })} />
          <Select label={tx('Lugar', 'Place')} required value={f.place} onChange={(e) => (e.target.value === '+' ? setAddingPlace(true) : put({ place: e.target.value }))}>
            <option value="" disabled>{tx('Escoge uno', 'Choose one')}</option>
            {owner.places.filter((p) => p.active || p.id === f.place).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            <option value="+">{tx('Añadir un lugar nuevo', 'Add a new place')}</option>
          </Select>
          <Field label={tx('Fecha de emisión', 'Issue date')} type="date" required value={f.issued} onChange={(e) => put({ issued: e.target.value })} />
          <Field label={tx('Días para terminar', 'Days to finish')} optional type="number" min={1} max={730} step={1} value={f.days ?? ''} onChange={(e) => put({ days: number(e.target.value) })} hint={quote ? tx('Cuentan desde la aprobación.', 'Counted from the approval.') : undefined} />
        </div>
        {!order && <Tick checked={quote} onChange={setQuote}>{tx('El cliente tiene que aprobar un estimado antes de empezar', 'The client has to approve an estimate before work starts')}</Tick>}
        <Field label={tx('Qué hay que hacer', 'What to do')} optional lines={3} maxLength={4000} value={f.about} onChange={(e) => put({ about: e.target.value })} />
        {!order && <Field label={tx('Tareas, una por línea', 'Tasks, one per line')} optional lines={3} value={tasks} onChange={(e) => setTasks(e.target.value)} />}
        <People label={tx('Quién trabaja en esto', 'Who works on this')} from={owner.people.filter((p) => p.active || f.crew.includes(p.id))} value={f.crew} onChange={(crew) => put({ crew })} />
        <section className="space-y-5 border-t border-ink pt-4">
          <h3 className="font-semibold">{tx('Solo para ti', 'Only for you')}</h3>
          <Field label={tx('Precio sugerido, $', 'Suggested price, $')} optional type="number" min={0} max={9999999} step={0.01} value={f.limit ?? ''} onChange={(e) => put({ limit: number(e.target.value) })} />
          <Field label={tx('Nota privada', 'Private note')} optional lines={2} maxLength={4000} value={f.note} onChange={(e) => put({ note: e.target.value })} />
        </section>
        {trouble}
      </Sheet>
      {addingPlace && <PlaceSheet onClose={() => setAddingPlace(false)} onSaved={(place) => put({ place })} />}
    </>
  )
}
