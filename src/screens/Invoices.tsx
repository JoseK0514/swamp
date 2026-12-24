import { useState } from 'react'
import { moneyNow } from '../domain/attention'
import { balanceOf, billingOf, invoiceState, totalOf } from '../domain/money'
import { useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { InvoiceSheet } from '../sheets/InvoiceSheet'
import { newId, useStore } from '../store'
import { Button, Empty, Head, Tabs } from '../ui/kit'

type Filter = 'toBill' | 'draft' | 'owed' | 'paid' | 'void'
export function Invoices() {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { invoice: words, short } = useLabels()
  const [filter, setFilter] = useState<Filter>('owed')
  const [open, setOpen] = useState<{ id: string; job: string } | null>(null)
  const owner = view.owner!
  const money = moneyNow(owner, today)
  const toBill = owner.orders.filter((o) => billingOf(owner, o, today) === 'toBill')
  const kind = (s: string): Filter => (s === 'draft' || s === 'paid' || s === 'void' ? s : 'owed')
  const rows = owner.invoices.map((i) => ({ i, state: invoiceState(owner.payments, i, today), order: owner.orders.find((o) => o.id === i.job)! })).sort((a, b) => (b.i.sent ?? '').localeCompare(a.i.sent ?? ''))
  const at = (f: Filter) => rows.filter((r) => kind(r.state) === f)
  return (
    <>
      <Head title={tx('Facturas', 'Invoices')} />
      <dl className="boxes mb-7 sm:grid-cols-3">
        {([[tx('Por cobrar', 'Owed to you'), money.owed], [tx('De eso, vencido', 'Of that, overdue'), money.late], [tx('Cobrado este año', 'Collected this year'), money.collected]] as const).map(([name, n], i) => <div key={name} className="cell"><dt>{name}</dt><dd className={`text-figure ${i === 1 && n ? 'text-bad' : ''}`}>{usd(n)}</dd></div>)}
      </dl>
      <Tabs label={tx('Facturas', 'Invoices')} value={filter} onChange={setFilter} items={[
        { value: 'owed', label: tx('Por cobrar', 'Owed'), count: at('owed').length },
        { value: 'toBill', label: tx('Sin facturar', 'Not billed'), count: toBill.length },
        { value: 'draft', label: tx('Borradores', 'Drafts'), count: at('draft').length },
        { value: 'paid', label: tx('Pagadas', 'Paid'), count: at('paid').length },
        { value: 'void', label: tx('Anuladas', 'Voided'), count: at('void').length },
      ]} />
      <div className="rows">
        {filter === 'toBill' ? toBill.map((o) => (
          <div key={o.id} className="row grid-cols-[minmax(0,1fr)_auto] items-center">
            <a href={`#orden-${o.id}`} className="hover:underline"><span className="block font-semibold">{o.title}</span><span className="block text-small text-soft">{o.number} · {tx('terminado', 'finished')} {short(o.closed!)}</span></a>
            <Button onClick={() => setOpen({ id: newId(), job: o.id })}>{tx('Hacer factura', 'Make invoice')}</Button>
          </div>
        )) : at(filter).map(({ i, state, order }) => (
          <button key={i.id} type="button" className="row w-full grid-cols-[minmax(0,1fr)_auto] text-left" onClick={() => setOpen({ id: i.id, job: i.job })}>
            <span><span className="block font-semibold">{i.number ?? tx('Borrador', 'Draft')} · {view.places.find((p) => p.id === order.place)?.name}</span><span className="line-clamp-2 text-small text-soft">{order.number}, {i.what}</span></span>
            <span className="text-right"><span className="block font-semibold">{usd(kind(state) === 'owed' ? balanceOf(owner.payments, i) : totalOf(i))}</span><span className={`block text-small ${state === 'late' ? 'font-semibold text-bad' : 'text-soft'}`}>{words[state]}{i.due && kind(state) === 'owed' && ` · ${state === 'late' ? tx('venció', 'was due') : tx('vence', 'due')} ${short(i.due)}`}</span></span>
          </button>
        ))}
      </div>
      {!(filter === 'toBill' ? toBill : at(filter)).length && <Empty>{tx('No hay nada aquí.', 'Nothing here.')}</Empty>}
      {open && <InvoiceSheet key={open.id} {...open} onClose={() => setOpen(null)} />}
    </>
  )
}
