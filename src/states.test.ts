import { describe, expect, it } from 'vitest'
import { act, type Action } from './domain/actions.ts'
import { moneyNow } from './domain/attention.ts'
import { invoiceState, isOwed, paidOf, sum } from './domain/money.ts'
import { seed } from './domain/seed.ts'
import { finishInvoice } from './domain/test-paper.ts'
import type { Invoice, State } from './domain/types.ts'
import { endOf } from './states.ts'

const TODAY = '2026-12-24', NOW = { today: TODAY, at: `${TODAY}T18:00:00.000Z` }
const run = (s: State, ...actions: (Action | ((s: State) => Action))[]) => actions.reduce((all, x) => { const a = typeof x === 'function' ? x(all) : x, r = act(all, all.people[0], a, NOW); if (!r.ok) throw new Error(`${a.do}: ${r.problem}`); return r.state }, s)
const end = (s: State, id: string) => { const i = s.invoices.find((x) => x.id === id)!, [en, es] = [endOf((_, x) => x, i, s, TODAY), endOf((x) => x, i, s, TODAY)]; return en && [en.kept, en.of, en.text, es!.text] }
const pay = (invoice: string, amount: number): Action => ({ do: 'addPayment', id: `p-${invoice}`, payment: { invoice, day: TODAY, amount, how: '' } })
const back = (invoice: string, amount: number): Action => ({ do: 'addRefund', id: `r-${invoice}`, refund: { invoice, day: TODAY, amount, how: '' } })
const bill = (id: string, job: string, amount: number, kind: Invoice['kind'] = 'work') => [{ do: 'saveDraft', id, invoice: { job, what: 'Work', amount, taxRate: null, kind } } as Action, finishInvoice(id, TODAY)]
// The faucet, i1, is paid: $304.95. The ramp, i3, has $1,200.00 of $2,525.20.
const base = seed(TODAY), close: Action = { do: 'closeOrder', id: 'o9', seen: { paid: 1200, owed: 1325.2 } }

describe('an invoice in History', () => {
  it('shows what the company kept, its total when that is another amount, and how it ended', () => {
    expect(end(base, 'i1')).toEqual([304.95, null, 'Paid', 'Pagada'])
    expect(end(run(base, back('i1', 4.95)), 'i1')).toEqual([300, 304.95, 'Paid. You returned $4.95', 'Pagada. Devolviste $4.95'])
    expect(end(run(base, back('i1', 304.95)), 'i1')).toEqual([0, 304.95, 'Paid. You returned all of it', 'Pagada. Devolviste todo'])
    const closed = run(base, close)
    expect(end(closed, 'i3')).toEqual([1200, 2525.2, 'Closed with a part paid', 'Cerrada con una parte pagada'])
    expect(end(run(closed, back('i3', 200)), 'i3')).toEqual([1000, 2525.2, 'Closed with $1,200.00 paid. You returned $200.00', 'Cerrada con $1,200.00 pagados. Devolviste $200.00'])
    expect(end(run(closed, back('i3', 1200)), 'i3')).toEqual([0, 2525.2, 'Closed with $1,200.00 paid. You returned all of it', 'Cerrada con $1,200.00 pagados. Devolviste todo'])
    expect(end(run(base, { do: 'voidInvoice', id: 'i2' }), 'i2')).toEqual([0, 1230.5, 'Voided', 'Anulada'])
  })
  it('counts a deposit once, on its own invoice', () => {
    const s = run(base, ...bill('d', 'o3', 1000, 'deposit'), pay('d', 1000), ...bill('w', 'o3', 400), ...bill('w2', 'o3', 800), pay('w2', 200))
    expect(end(s, 'd')).toEqual([1000, null, 'Paid', 'Pagada'])
    expect(end(s, 'w')).toEqual([0, 400, 'Covered by the deposit', 'Cubierta por el depósito'])
    expect(end(s, 'w2')).toEqual([200, 800, 'Paid, not counting the $600.00 deposit', 'Pagada, sin contar el depósito de $600.00'])
    // All of its own money went back, and not the deposit.
    expect(end(run(s, back('w2', 200)), 'w2')).toEqual([0, 800, 'Paid, not counting the $600.00 deposit. You returned $200.00', 'Pagada, sin contar el depósito de $600.00. Devolviste $200.00'])
  })
  it('names money of a closed invoice, which is no deposit', () => {
    const s = run(base, close, { do: 'settleOrder', id: 'o9', settled: false }, ...bill('n', 'o9', 700), ...bill('n2', 'o9', 900), pay('n2', 400))
    expect(end(s, 'n')).toEqual([0, 700, 'Covered by another invoice', 'Cubierta por otra factura'])
    expect(end(s, 'n2')).toEqual([400, 900, 'Paid, not counting $500.00 on another invoice', 'Pagada, sin contar $500.00 de otra factura'])
  })
  it('has no draft and none that somebody owes', () => {
    expect(['i2', 'i3', 'i4'].map((id) => end(base, id))).toEqual([null, null, null])
  })
  it('adds up, with the parts of the unpaid ones, to what the company collected', () => {
    const s = run(base, back('i1', 4.95), ...bill('d', 'o3', 1000, 'deposit'), pay('d', 1000), ...bill('w', 'o3', 1100), pay('w', 40))
    const kept = s.invoices.map((i) => endOf((_, en) => en, i, s, TODAY)?.kept ?? 0), parts = s.invoices.filter((i) => isOwed(invoiceState(s.payments, i, TODAY))).map((i) => paidOf(s.payments, i.id))
    expect(sum([...kept, ...parts])).toBe(moneyNow(s, TODAY).collected)
  })
})
