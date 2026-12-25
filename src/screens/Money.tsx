import { CaretDownIcon } from '@phosphor-icons/react'
import { useRef, useState } from 'react'
import { moneyNow } from '../domain/attention'
import { balanceOf, draftToPay, gapsOf, invoiceState, moneyOf, sum, toBill } from '../domain/money'
import type { Day, State } from '../domain/types'
import { useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { cn } from '../lib/utils'
import { InvoiceSheet } from '../sheets/InvoiceSheet'
import { current } from '../older'
import { newId, useStore } from '../store'
import { Bar, Quiet, useSay } from '../ui/bits'
import { Grow, Places, useSettle } from '../ui/flow'
import { Button, Tabs } from '../ui/kit'
import { TryAgain, useOlder } from '../ui/Older'
import { useKept } from '../ui/place'
import { WaitRows } from '../ui/Waiting'

// The table starts from Orders Table by PrequelUI (MIT), 21st.dev/@infiniterraetincelle/components/orders-table.

type Tab = 'toBill' | 'owed' | 'paid'
interface Line { id: string; job: string; number: string | null; customer: string; what: string; state: string; /** The same with its day, for a phone. */ line: string; bad: boolean; day: Day | null; amount: number | null; /** The total of one in History, when the company kept another amount. */ of?: number | null; invoice: boolean }
type Key = 'customer' | 'day' | 'amount'

/** One paper, or a job that has none yet. With large text the amount goes under the name. */
function Paper({ line: l, busy, onOpen }: { line: Line; busy: boolean; onOpen: () => void }) {
  const { tx } = useLang()
  const { short } = useLabels()
  const at = useSettle<HTMLTableRowElement>([l.number, l.line, l.amount, l.of].join())
  return (
    <tr ref={at} role="row" aria-busy={busy || undefined} className="relative transition-opacity aria-busy:opacity-70 hover:bg-muted/60 max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-3 max-md:px-4 max-md:py-3 max-[19rem]:grid-cols-1">
      <td role="cell" className="md:w-[32%] md:px-4 md:py-3"><button type="button" onClick={onOpen} className="text-left font-medium wrap-anywhere outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-brand">{l.customer}</button><span className="line-clamp-1 wrap-anywhere text-soft max-[19rem]:line-clamp-none">{l.what}</span></td>
      <td role="cell" className="text-soft tabular-nums max-md:hidden md:px-4 md:py-3 md:whitespace-nowrap">{l.number ?? (l.invoice ? tx('Sin número', 'No number yet') : tx('Sin hacer', 'Not made yet'))}</td>
      <td role="cell" className={cn('max-md:order-3 max-md:col-span-full md:px-4 md:py-3', l.bad ? 'font-medium text-bad' : 'text-soft')}><span className="max-md:hidden">{l.state}</span><span className="md:hidden">{l.line}</span></td>
      <td role="cell" className={cn('tabular-nums max-md:hidden md:px-4 md:py-3 md:whitespace-nowrap', l.bad ? 'font-medium text-bad' : 'text-soft')}>{l.day && short(l.day)}</td>
      <td role="cell" className="text-right font-medium tabular-nums max-[19rem]:text-left md:px-4 md:py-3 md:whitespace-nowrap">{l.amount === null ? <span className="font-normal text-soft">{tx('Sin precio', 'No price yet')}</span> : usd(l.amount)}{l.of != null && <span className="block text-xs font-normal text-soft">{tx(`de ${usd(l.of)}`, `of ${usd(l.of)}`)}</span>}</td>
    </tr>
  )
}

export function Money() {
  const { view, today, need } = useStore()
  const { tx } = useLang()
  const { invoice: words, invoiceEnd, invoiceLine, short } = useLabels()
  const owner = view.owner!
  const money = moneyNow(owner, today)
  const [tab, setTab] = useKept<Tab>('tab', 'owed')
  const [sort, setSort] = useKept<{ key: Key; up: boolean }>('sort', { key: 'day', up: true })
  const [open, setOpen] = useState<{ id: string; job: string } | null>(null)
  // The ones of older jobs in History come when somebody asks for them. The count and the total have them from the start.
  const [past, setPast] = useKept('past', false), older = useOlder(past && tab === 'paid' ? { paid: true } : null)
  const say = useSay(), [coming, setComing] = useState<string | null>(null)
  const customer = (job: string, s = owner) => s.places.find((p) => p.id === s.orders.find((o) => o.id === job)?.place)?.name ?? ''
  const papers = (s: State) => s.invoices.map((i) => ({ i, state: invoiceState(s.payments, i, today) }))
  // A job that this page has open can be an older one.
  const now = new Set(current(view, owner.orders).map((o) => o.id)), all = papers(owner).filter((r) => now.has(r.i.job))
  /** Nothing is left to pay on it, so it is in History. */
  const over = (state: string) => state === 'paid' || state === 'covered' || state === 'closed' || state === 'void'
  /** With its tax and without its deposits, the same amount that the job says. Without an approved price nobody knows it. */
  const toAsk = (o: (typeof owner.orders)[number]) => { const m = moneyOf(owner, o); return m.price === null && !m.toAsk ? null : m.toAsk }
  const line = ({ i, state }: (typeof all)[number], s = owner): Line => {
    const same = { id: i.id, job: i.job, number: i.number, customer: customer(i.job, s), what: i.what, bad: state === 'late', invoice: true }, end = invoiceEnd(i, s)
    // A total next to "Voided" or "returned" reads as money that came in, so the first amount is what the company kept.
    return end ? { ...same, state: end.text, line: end.text, day: i.sent, amount: end.kept, of: end.of } : { ...same, state: words[state], line: invoiceLine(i, s).text, day: i.due, amount: state === 'draft' ? draftToPay(s, i) : balanceOf(s.payments, i) }
  }
  // A job that closed is not billed again, unless somebody opens it.
  const drafts = all.filter((r) => { const o = owner.orders.find((x) => x.id === r.i.job)!; return r.state === 'draft' && o.stage !== 'cancelled' && !o.settled })
  const drafted = (job: string) => drafts.some((d) => d.i.job === job && d.i.kind === 'work')
  const lines: Record<Tab, Line[]> = {
    toBill: [...owner.orders.filter((o) => toBill(owner, o) && (!drafted(o.id) || gapsOf(owner, o.id).length)).map((o): Line => ({ id: o.id, job: o.id, number: null, customer: customer(o.id), what: o.title, state: tx('Terminado', 'Done'), line: `${tx('Terminado el', 'Done')} ${o.closed ? short(o.closed) : ''}`, bad: false, day: o.closed, amount: drafted(o.id) ? sum(gapsOf(owner, o.id).map((g) => g.amount)) : toAsk(o), invoice: false })), ...drafts.map((r) => line(r))],
    owed: all.filter((r) => r.state === 'sent' || r.state === 'partial' || r.state === 'late').map((r) => line(r)),
    paid: all.filter((r) => over(r.state)).map((r) => line(r)),
  }
  const paid = lines.paid.length + (owner.rest?.bills ?? 0), from = older.list?.view.owner
  if (from) lines.paid.push(...papers(from).filter((r) => over(r.state) && !now.has(r.i.job)).map((r) => line(r, from)))
  const hidden = tab === 'paid' ? Math.max(0, paid - lines.paid.length) : 0
  const show = async (l: Line) => {
    if (l.invoice && !owner.invoices.some((i) => i.id === l.id)) {
      if (coming) return
      setComing(l.id)
      const failure = await need(l.job)
      setComing(null)
      if (failure) return say.fail(failure)
    }
    // Money that is missing from a closed invoice is written there again. A new invoice would bill the same work twice.
    setOpen({ id: l.invoice ? l.id : gapsOf(owner, l.job)[0]?.invoice ?? newId(), job: l.job })
  }
  const shown = [...lines[tab]].sort((a, b) => (sort.key === 'amount' ? (a.amount ?? 0) - (b.amount ?? 0) : (a[sort.key] ?? '').localeCompare(b[sort.key] ?? '')) * (sort.up ? 1 : -1))
  const heads: [Key | null, string][] = [['customer', tx('Cliente', 'Customer')], [null, tx('Factura', 'Invoice')], [null, tx('Estado', 'Status')], ['day', tab === 'owed' ? tx('Vence', 'Due') : tx('Fecha', 'Date')], ['amount', tab === 'owed' ? tx('Falta', 'Balance') : tab === 'toBill' ? tx('Monto', 'Amount') : tx('Cobrado', 'Collected')]]
  const nothing = { toBill: tx('No queda nada por facturar.', 'Nothing left to bill.'), owed: tx('Nadie te debe.', 'No one owes you money.'), paid: tx('Las facturas pagadas, cerradas o anuladas aparecen aquí.', 'Paid, closed and voided invoices show up here.') }
  const rows = useRef<HTMLTableSectionElement>(null)
  return (
    <>
      <Bar title={<h1>{tx('Dinero', 'Money')}</h1>} below={<div className="px-4 md:px-6"><Tabs label={tx('Dinero', 'Money')} value={tab} onChange={setTab} items={[{ value: 'toBill', label: tx('Por facturar', 'To bill'), count: lines.toBill.length }, { value: 'owed', label: tx('Por cobrar', 'Unpaid'), count: lines.owed.length }, { value: 'paid', label: tx('Historial', 'History'), count: paid }]} /></div>} />
      <div key={tab} className="arrive px-4 py-6 md:px-6">
        <p className="mb-5 flex flex-wrap items-baseline gap-x-6 gap-y-1">
          {tab === 'paid' ? <span><span className="text-title font-semibold tabular-nums">{usd(money.collected)}</span> <span className="text-soft">{money.returned > 0 ? tx(`cobrado este año, sin los ${usd(money.returned)} que devolviste`, `collected this year, without the ${usd(money.returned)} you returned`) : tx('cobrado este año', 'collected this year')}</span></span> : tab === 'owed' ? <><span><span className="text-title font-semibold tabular-nums">{usd(money.owed)}</span> <span className="text-soft">{tx('por cobrar', 'owed to you')}</span></span>{money.late > 0 && <span className="font-medium text-bad tabular-nums">{usd(money.late)} {tx('vencido', 'overdue')}</span>}</> : <span className="text-soft">{tx('Lo que falta por facturar de los trabajos terminados, y las facturas sin terminar.', 'What’s left to bill on done jobs, and invoices you haven’t finished.')}</span>}
        </p>
        {/* The heads of the table sort on a wide screen. A phone has no heads. */}
        <div className="md:hidden"><Grow className="pb-3">{shown.length > 1 && <label className="flex items-center gap-2 text-sm max-[19rem]:flex-wrap max-[19rem]:gap-y-0"><span className="shrink-0 text-soft">{tx('Ordenar por', 'Sort by')}</span><span className="relative min-w-0"><select value={`${sort.key} ${sort.up}`} onChange={(e) => { const [key, up] = e.target.value.split(' '); setSort({ key: key as Key, up: up === 'true' }) }} className="h-11 w-full appearance-none bg-transparent pr-6 text-base font-medium">
          <option value="day true">{tab === 'owed' ? tx('Vence primero', 'Due first') : tx('Más antigua', 'Oldest')}</option><option value="day false">{tab === 'owed' ? tx('Vence después', 'Due last') : tx('Más reciente', 'Newest')}</option><option value="amount false">{tab === 'paid' ? tx('Más cobrado', 'Most collected') : tx('Monto mayor', 'Largest amount')}</option><option value="amount true">{tab === 'paid' ? tx('Menos cobrado', 'Least collected') : tx('Monto menor', 'Smallest amount')}</option><option value="customer true">{tx('Cliente, A a Z', 'Customer, A to Z')}</option><option value="customer false">{tx('Cliente, Z a A', 'Customer, Z to A')}</option>
        </select><CaretDownIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 right-0 size-4 -translate-y-1/2 text-soft" /></span></label>}</Grow></div>
        {!shown.length && !hidden ? <div className="arrive"><Quiet>{nothing[tab]}</Quiet></div> : shown.length > 0 && (
          <div className="overflow-clip rounded-lg border border-transparent bg-white shadow-card"><Grow>
            {/* On a phone a row is a grid, and some browsers forget then that it is a table. The number and the day are in its other words, so their heads go too. */}
            <table role="table" className="w-full text-sm">
              <thead role="rowgroup" className="max-md:sr-only"><tr role="row" className="border-b border-line text-left text-xs text-soft">{heads.map(([key, name], i) => (
                <th key={name} role="columnheader" scope="col" aria-sort={key && sort.key === key ? (sort.up ? 'ascending' : 'descending') : undefined} className={cn('px-4 py-2 font-medium whitespace-nowrap', i === 4 && 'text-right', (i === 1 || i === 3) && 'max-md:hidden')}>{key ? <><span className="md:hidden">{name}</span><button type="button" onClick={() => setSort({ key, up: sort.key === key ? !sort.up : true })} className={cn('inline-flex min-h-6 items-center gap-1 hover:text-ink max-md:hidden', i === 4 && 'flex-row-reverse')}>{name}{/* It keeps its room, so no column moves. */}<CaretDownIcon aria-hidden="true" className={cn('size-3 transition-[rotate,opacity]', sort.key !== key && 'opacity-0', sort.up && 'rotate-180')} /></button></> : name}</th>
              ))}</tr></thead>
              <tbody ref={rows} role="rowgroup" className="divide-y divide-line"><Places of={rows} order={shown.map((l) => l.id).join()}>{shown.map((l) => <Paper key={l.id} line={l} busy={coming === l.id} onOpen={() => void show(l)} />)}</Places></tbody>
            </table>
          </Grow></div>
        )}
        {hidden > 0 && (older.waits ? <div className="pt-3"><WaitRows says={tx('Buscando los anteriores', 'Looking for older jobs')} count={4} /></div> : older.failure ? <div className="pt-4"><TryAgain failure={older.failure} more={older.more} /></div> : <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-4"><Button onClick={past ? older.more : () => setPast(true)}>{past ? tx('Ver más', 'Show more') : tx('Ver las de trabajos anteriores', 'Show the ones from older jobs')}</Button><span className="text-sm text-soft tabular-nums">{tx(`${lines.paid.length} de ${paid} facturas`, `${lines.paid.length} of ${paid} invoices`)}</span></div>)}
      </div>
      {open && <InvoiceSheet key={open.id} {...open} onClose={() => setOpen(null)} />}
    </>
  )
}
