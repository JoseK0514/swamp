import { useState } from 'react'
import { billingOf } from '../domain/money'
import type { CrewOrder } from '../domain/types'
import { clockOf, isOpen, phaseOf, PHASES, tasksOf, type Phase } from '../domain/work'
import { useLabels } from '../labels'
import { useLang } from '../lang'
import { OrderSheet } from '../sheets/OrderSheet'
import { useStore } from '../store'
import { Icon } from '../ui/Icon'
import { Button, Empty, Head, Squares, Tabs } from '../ui/kit'

/** Where the money of a job stands, in words. Nothing for the crew, who never receive it. */
export function Billing({ id }: { id: string }) {
  const { view: { owner }, today } = useStore()
  const { billing } = useLabels()
  const order = owner?.orders.find((o) => o.id === id)
  if (!owner || !order) return null
  const state = billingOf(owner, order, today)
  return state === 'none' ? null : <span className={state === 'late' ? 'font-semibold text-bad' : state === 'paid' ? 'text-soft' : 'font-semibold'}>{billing[state]}</span>
}
export function Clock({ order }: { order: CrewOrder }) {
  const { today } = useStore()
  const { clock, short } = useLabels()
  const { tx } = useLang()
  if (order.closed) return <span className="text-soft">{order.stage === 'done' ? tx('Terminado', 'Finished') : tx('Cancelado', 'Cancelled')} {short(order.closed)}</span>
  const c = clockOf(order, today)
  return c && <span className={c.late ? 'font-semibold text-bad' : 'text-soft'}>{clock(c)}</span>
}
const useNames = () => { const { view } = useStore(); return (ids: string[]) => ids.map((id) => view.people.find((p) => p.id === id)?.name.split(' ')[0]).filter(Boolean).join(', ') }

export function OrderRow({ order }: { order: CrewOrder }) {
  const { view } = useStore()
  const { tx } = useLang()
  const { phase } = useLabels()
  const names = useNames()
  const tasks = tasksOf(view, order.id)
  const place = view.places.find((p) => p.id === order.place)
  return (
    <a href={`#orden-${order.id}`} className="row lg:grid-cols-[minmax(0,5fr)_minmax(0,2fr)_minmax(0,2fr)_minmax(0,2fr)] lg:items-center">
      <span className="min-w-0"><span className="block font-semibold">{order.title}</span><span className="block text-small text-soft">{order.number} · {place?.name}</span></span>
      <span className="flex flex-wrap gap-x-4 text-small lg:block"><span className="lg:block">{phase[phaseOf(view, order)]}</span><Squares done={tasks.filter((t) => t.done).length} total={tasks.length} /></span>
      <span className="flex flex-wrap gap-x-4 text-small lg:contents">
        <span>{names(order.crew) || (isOpen(order) ? <span className="font-semibold">{tx('Sin asignar', 'Unassigned')}</span> : '')}</span>
        <span className="flex flex-wrap gap-x-4 lg:block *:lg:block"><Clock order={order} /><Billing id={order.id} /></span>
      </span>
    </a>
  )
}

function Card({ order }: { order: CrewOrder }) {
  const { view } = useStore()
  const { tx } = useLang()
  const names = useNames()
  const tasks = tasksOf(view, order.id)
  return (
    <a href={`#orden-${order.id}`} className="card block space-y-2 border border-edge bg-white p-3">
      <span className="block text-small text-soft">{order.number} · {view.places.find((p) => p.id === order.place)?.name}</span>
      <span className="block font-semibold leading-snug">{order.title}</span>
      <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-small"><Squares done={tasks.filter((t) => t.done).length} total={tasks.length} /><Clock order={order} /></span>
      <span className="flex flex-wrap justify-between gap-x-3 text-small"><span className="text-soft">{names(order.crew) || tx('Sin asignar', 'Unassigned')}</span><Billing id={order.id} /></span>
    </a>
  )
}

type Filter = 'open' | Phase
export function Orders() {
  const { view } = useStore()
  const { tx } = useLang()
  const { phase } = useLabels()
  const [filter, setFilter] = useState<Filter>('open')
  const [words, setWords] = useState('')
  const [board, setBoard] = useState(false)
  const [adding, setAdding] = useState(false)
  const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const matches = view.orders.filter((o) => plain([o.number, o.title, view.places.find((p) => p.id === o.place)?.name, ...o.crew.map((c) => view.people.find((p) => p.id === c)?.name)].join(' ')).includes(plain(words.trim())))
  const at = (f: Filter) => matches.filter((o) => (f === 'open' ? isOpen(o) : phaseOf(view, o) === f)).sort((a, b) => b.issued.localeCompare(a.issued))
  const shown = at(filter)
  return (
    <>
      <Head title={view.owner ? tx('Órdenes', 'Orders') : tx('Mis trabajos', 'My jobs')}>{view.owner && <Button look="main" icon="plus" onClick={() => setAdding(true)}>{tx('Nueva orden', 'New order')}</Button>}</Head>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="relative min-w-0 grow sm:max-w-md"><span className="sr-only">{tx('Buscar', 'Search')}</span><Icon name="search" className="absolute top-3 left-3 size-5 text-soft" /><input type="search" className="field pl-10!" placeholder={tx('Trabajo, lugar o persona', 'Job, place or person')} value={words} onChange={(e) => setWords(e.target.value)} /></label>
        {view.owner && <Button className="hidden lg:inline-flex" onClick={() => setBoard(!board)}>{board ? tx('Ver como lista', 'Show as a list') : tx('Ver como tablero', 'Show as a board')}</Button>}
      </div>
      {board && <div className="hidden grid-cols-5 grid-rows-[auto_1fr] gap-x-4 gap-y-3 lg:grid">
        {PHASES.slice(0, 5).map((p) => { const cards = at(p); return (
          <section key={p} className="row-span-2 grid grid-rows-subgrid"><h2 className="flex items-end justify-between gap-2 border-b border-ink pb-2">{phase[p]}<span className="font-normal text-soft">{cards.length}</span></h2><div className="space-y-2.5">{cards.map((o) => <Card key={o.id} order={o} />)}</div></section>
        ) })}
      </div>}
      <div className={board ? 'lg:hidden' : ''}>
        <Tabs label={tx('Estado', 'Status')} value={filter} onChange={setFilter} items={[{ value: 'open' as Filter, label: tx('Abiertas', 'Open') }, ...PHASES.filter((p) => p !== 'cancelled' || view.owner).map((p) => ({ value: p as Filter, label: phase[p] }))].map((i) => ({ ...i, count: at(i.value).length }))} />
        <div className="rows">{shown.map((o) => <OrderRow key={o.id} order={o} />)}</div>
        {!shown.length && <Empty>{words ? tx('Nada coincide con esa búsqueda.', 'Nothing matches that search.') : tx('No hay órdenes aquí.', 'No orders here.')}</Empty>}
      </div>
      {adding && <OrderSheet onClose={() => setAdding(false)} />}
    </>
  )
}
