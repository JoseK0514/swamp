import { describe, expect, it } from 'vitest'
import { act, estimateDraft, type Action, type EstimateDraft, type InvoiceDraft } from './actions.ts'
import { moneyNow, needsOf, nextStep } from './attention.ts'
import { billingOf, closingOf, depositRoom, gapsOf, moneyOf, pendingOf, toBill } from './money.ts'
import { finishEstimate, finishInvoice } from './test-paper.ts'
import { DEFAULTS, type Order, type Person, type State } from './types.ts'
import { viewFor } from './view.ts'
import { standingOf } from '../sheets/standing.ts'
import { wordsFor } from '../words.ts'

// Two people at the same time, a request that arrives twice, and money that a later invoice already counted.

const today = '2026-06-15', at = { today, at: `${today}T16:00:00.000Z` }
const elena: Person = { id: 'elena', name: 'Elena Rosado', email: 'elena@example.com', role: 'owner', active: true }
const order: Order = { id: 'j', number: '1', place: 'p', title: 'Paint the lobby', about: '', issued: '2026-01-02', due: null, first: null, crew: [], quote: false, started: null, begun: null, stage: 'open', closed: null, hold: '', holdWhy: null, holdCheck: null, urgent: false, limit: null, note: '', settled: null }
const empty: State = {
  settings: [{ id: 'main', ...DEFAULTS, company: 'Example Repair Co.', zone: 'America/Chicago' }], people: [elena],
  places: [{ id: 'p', name: 'Sample Bakery', town: 'Kansas City', state: 'MO', zip: '64108', address: '14 Example St', contact: 'Rose', phone: '816-555-0114', active: true, email: null, lang: 'en' }],
  orders: [order], tasks: [], visits: [], photos: [], estimates: [], invoices: [], payments: [], refunds: [], links: [], notes: [], files: [],
}
type Step = Action | ((s: State) => Action)
const go = (s: State, a: Step) => act(s, elena, typeof a === 'function' ? a(s) : a, at)
const run = (s: State, ...steps: Step[]) => steps.reduce((all, a) => { const r = go(all, a); if (!r.ok) throw new Error(r.problem); return r.state }, s)
const problem = (s: State, a: Step) => { const r = go(s, a); return r.ok ? null : r.problem }
const job = (s: State) => s.orders[0], money = (s: State) => moneyOf(s, job(s)), number = (s: State, id: string) => s.invoices.find((i) => i.id === id)!.number!
const price = (amount: number): Step[] => [{ do: 'saveEstimate', id: 'e', estimate: { job: 'j', what: 'The work', amount, taxRate: null } }, finishEstimate('e', today), { do: 'answerEstimate', id: 'e', answer: 'approved', day: today, who: 'Rose' }]
const bill = (id: string, amount: number, kind: 'work' | 'deposit' = 'work'): Step[] => [{ do: 'saveDraft', id, invoice: { job: 'j', kind, what: 'The work', amount, taxRate: null } }, finishInvoice(id, today)]
const pay = (id: string, invoice: string, amount: number): Action => ({ do: 'addPayment', id, payment: { invoice, day: today, amount, how: '' } })
const back = (id: string, invoice: string, amount: number): Action => ({ do: 'addRefund', id, refund: { invoice, day: today, amount, how: '' } })
const move = (to: 'working' | 'done'): Action => ({ do: 'moveOrder', id: 'j', to, day: today })
/** What the screen that asks shows, whole. */
const end = (s: State): Extract<Action, { do: 'closeOrder' }> => { const { paid, owed, returned } = money(s), { closes, voids } = closingOf(s, 'j'); return { do: 'closeOrder', id: 'j', seen: { paid, owed, returned, stage: job(s).stage, closes: closes.map((i) => i.id), voids: voids.map((i) => i.id), estimate: pendingOf(s, 'j', today)?.id ?? null } } }

describe('a draft of an estimate that two owners have open', () => {
  const mine: EstimateDraft = { job: 'j', what: 'Two coats', amount: 1000, taxRate: null, until: null, deposit: null, replaces: null }
  const s = run(empty, { do: 'saveEstimate', id: 'e', estimate: mine, was: [null] })
  const send = (estimate: EstimateDraft, was: (EstimateDraft | null)[] | undefined): Action => ({ do: 'sendEstimate', id: 'e', estimate: { ...estimate, until: '2026-07-15' }, day: today, total: estimate.amount * (1 + (estimate.taxRate ?? 0) / 100), from: 1000, was })
  it.each([['description', { what: 'Three coats' }], ['deposit', { deposit: 500 }], ['last day', { until: '2026-09-01' }], ['choice', { replaces: [] }], ['same total with tax', { amount: 800, taxRate: 25 }]] as [string, Partial<EstimateDraft>][])('sees another %s, also with the same total', (_, more) => {
    const theirs = { ...mine, ...more }, now = run(s, { do: 'saveEstimate', id: 'e', estimate: theirs, was: [mine] })
    const last: Action[] = [send(mine, [mine]), { do: 'saveEstimate', id: 'e', estimate: { ...mine, what: 'Mine' }, was: [mine] }, { do: 'dropEstimate', id: 'e', was: [mine] }]
    expect(last.map((a) => problem(now, a))).toEqual(['changed', 'changed', 'changed'])
    // Once this owner has seen it, theirs counts as known.
    expect([send(mine, [mine, theirs]), last[1] && { ...last[1], was: [mine, theirs] }, { do: 'dropEstimate', id: 'e', was: [mine, theirs] }].map((a) => problem(now, a as Action))).toEqual([null, null, null])
  })
  it('counts what it sent itself, because an answer can get lost', () => {
    const next = { ...mine, what: 'Mine' }, saved = run(s, { do: 'saveEstimate', id: 'e', estimate: next, was: [mine] })
    // The same request twice: what is saved is already what came.
    expect(run(saved, { do: 'saveEstimate', id: 'e', estimate: next, was: [mine] })).toEqual(saved)
    expect(problem(saved, { do: 'saveEstimate', id: 'e', estimate: { ...next, amount: 7 }, was: [mine] })).toBe('changed')
    expect([problem(saved, { do: 'saveEstimate', id: 'e', estimate: next, was: [mine, next] }), problem(saved, send(next, [mine, next]))]).toEqual([null, null])
  })
  it('does not bring back one that somebody deleted, or write over one that appeared', () => {
    expect([problem(empty, send(mine, [mine])), problem(empty, { do: 'saveEstimate', id: 'e', estimate: mine, was: [mine] }), problem(s, { do: 'saveEstimate', id: 'e', estimate: { ...mine, what: 'x' }, was: [null] })]).toEqual(['changed', 'changed', 'changed'])
  })
  it('finishes once: the same request again is fine, and another one with the same total is not', () => {
    const a = send(mine, [mine]), done = run(s, a)
    expect([run(done, a), problem(done, send({ ...mine, what: 'Other words' }, [mine])), problem(done, send({ ...mine, deposit: 10 }, undefined))]).toEqual([done, 'changed', 'changed'])
    expect(run(run(empty), { ...a, estimate: { ...mine }, from: null, was: [null] } as Action, { ...a, estimate: { ...mine }, from: null, was: [null] } as Action).estimates).toHaveLength(1)
  })
  it('still answers a page from before, which compares the total', () => {
    expect([problem(s, send(mine, undefined)), problem(run(s, { do: 'saveEstimate', id: 'e', estimate: { ...mine, amount: 900 } }), send(mine, undefined)), problem(s, { do: 'dropEstimate', id: 'e' })]).toEqual([null, 'total', null])
  })
  it('does not mind the order of what it replaces', () => expect(estimateDraft({ ...mine, replaces: ['b', 'a'] })).toEqual(estimateDraft({ ...mine, replaces: ['a', 'b'] })))
})

describe('a draft of an invoice that two owners have open', () => {
  const mine: InvoiceDraft = { job: 'j', kind: 'work', what: 'Two coats', amount: 1000, taxRate: null }, theirs = { ...mine, what: 'Three coats' }
  const s = run(empty, { do: 'saveDraft', id: 'i', invoice: mine, was: [null] }), now = run(s, { do: 'saveDraft', id: 'i', invoice: theirs, was: [mine] })
  const send = (invoice: InvoiceDraft, was?: (InvoiceDraft | null)[]): Action => ({ do: 'sendInvoice', id: 'i', invoice, day: today, due: today, total: 1000, from: 1000, seen: { asked: 0, toAsk: 0 }, was })
  it('sees other words with the same total', () => {
    expect([send(mine, [mine]), { do: 'saveDraft', id: 'i', invoice: mine, was: [mine] } as Action, { do: 'dropDraft', id: 'i', was: [mine] } as Action].map((a) => problem(now, a))).toEqual(['changed', 'changed', 'changed'])
    expect([problem(now, send(mine, [mine, theirs])), problem(now, { do: 'dropDraft', id: 'i', was: [theirs] })]).toEqual([null, null])
  })
  it('never says that it saved what somebody else finished with other words', () => {
    const done = run(now, send(theirs, [theirs]))
    expect([problem(done, send(theirs, [theirs])), problem(done, send(mine, [mine])), done.invoices[0].paper!.lines[0].what]).toEqual([null, 'changed', 'Three coats'])
  })
})

describe('a payment that a later invoice already subtracted', () => {
  /** $1,000, $400 paid, closed and open again, and a new invoice of $1,000 that subtracts the $400. */
  const again = run(empty, ...price(1000), ...bill('i', 1000), pay('a', 'i', 400), end, move('working'), ...bill('n', 1000))
  it('does not go away while that invoice can still be voided', () => {
    expect([money(again).left, problem(again, { do: 'removePayment', id: 'a' })]).toEqual([600, 'credited'])
    const s = run(again, { do: 'voidInvoice', id: 'n' }, { do: 'removePayment', id: 'a' })
    expect(money(s)).toMatchObject({ paid: 0, owed: 0, toAsk: 1000, left: 1000 })
    expect(run(s, ...bill('m', 1000)).invoices.at(-1)!.paper!.credits).toEqual([])
  })
  it('goes back to what is left to bill when that invoice has payments, until they pay again', () => {
    const paid = run(again, pay('b', 'n', 600), move('done'))
    expect([money(paid).left, billingOf(paid, job(paid), today)]).toEqual([0, 'paid'])
    const s = run(paid, { do: 'removePayment', id: 'a' })
    expect(money(s)).toEqual({ price: 1000, paid: 600, returned: 0, owed: 0, asked: 600, toAsk: 400, left: 400, over: 0 })
    expect([gapsOf(s, 'j'), toBill(s, job(s)), billingOf(s, job(s), today), moneyNow(s, today)]).toMatchObject([[{ invoice: 'i', amount: 400 }], true, 'toBill', { toBill: 1, collected: 600 }])
    // The papers do not change.
    expect(s.invoices.map((i) => i.paper)).toEqual(paid.invoices.map((i) => i.paper))
    // The way out is to write the new payment on the closed one, and never another invoice for the same work.
    const v = viewFor(s, elena)
    expect(nextStep(v, v.orders[0], today)!.step).toEqual({ do: 'payment', paper: 'i' })
    const [need] = needsOf(v, today)
    expect((['en', 'es'] as const).map((lang) => wordsFor({ lang, view: v, today }).needLine(need).fact)).toEqual(['$400.00 missing from a payment you removed', 'Faltan $400.00 de un pago que quitaste'])
    expect(problem(s, { do: 'sendInvoice', id: 'x', invoice: { job: 'j', kind: 'deposit', what: 'x', amount: 400, taxRate: null }, day: today, due: today, total: 400, from: null, seen: { asked: 600, toAsk: 400 } })).toBe('highDeposit')
    const half = run(s, pay('c', 'i', 150)), whole = run(half, pay('d', 'i', 250))
    expect([money(half).left, money(whole), billingOf(whole, job(whole), today)]).toMatchObject([250, { paid: 1000, left: 0, toAsk: 0, over: 0 }, 'paid'])
  })
  it('comes back to the owner on a job that they had settled, and they can let it go', () => {
    const s = run(again, pay('b', 'n', 600), move('done'), { do: 'settleOrder', id: 'j', settled: true }, { do: 'removePayment', id: 'a' })
    expect([job(s).settled, toBill(s, job(s))]).toEqual([null, true])
    const off = run(s, { do: 'settleOrder', id: 'j', settled: true })
    // Nobody asks for it, and still nobody paid it.
    expect([toBill(off, job(off)), money(off).left, billingOf(off, job(off), today)]).toEqual([false, 0, 'part'])
  })
  it('says it while the job is still open, and its Price row opens the invoice that takes the new payment', () => {
    const s = run(again, pay('b', 'n', 600), { do: 'removePayment', id: 'a' }), standing = standingOf({ lang: 'en', owner: viewFor(s, elena).owner!, today, short: (d) => d })
    expect([job(s).stage, billingOf(s, job(s), today), standing.price(job(s))!.opens]).toEqual(['open', 'toBill', { invoice: 'i' }])
    // Not the last one that closed, when the money is missing from another.
    const two = run(empty, ...price(1000), ...bill('i', 1000), pay('a', 'i', 400), end, move('working'), ...bill('k', 1000), pay('c', 'k', 100), end, move('working'), ...bill('n', 1000), pay('b', 'n', 500), { do: 'removePayment', id: 'a' })
    expect([gapsOf(two, 'j'), standingOf({ lang: 'en', owner: viewFor(two, elena).owner!, today, short: (d) => d }).price(job(two))!.opens]).toEqual([[{ invoice: 'i', number: number(two, 'i'), amount: 400 }], { invoice: 'i' }])
  })
  it('stays while one of several later invoices can still be voided, and counts what all of them subtract', () => {
    // $400 kept, and two invoices: one takes $300 of it and the other the last $100.
    const s = run(empty, ...price(1000), ...bill('i', 1000), pay('a', 'i', 400), end, move('working'), ...bill('m', 300), ...bill('n', 700), pay('b', 'n', 600))
    expect(s.invoices.map((i) => i.paper!.credits.map((c) => c.amount))).toEqual([[], [300], [100]])
    expect(problem(s, { do: 'removePayment', id: 'a' })).toBe('credited')
    const gone = run(s, { do: 'voidInvoice', id: 'm' }, { do: 'removePayment', id: 'a' })
    expect(gapsOf(gone, 'j')).toMatchObject([{ amount: 100 }])
    expect(money(gone)).toMatchObject({ paid: 600, left: 400 })
  })
  it('stays under a refund of that invoice', () => {
    const s = run(empty, ...price(1000), ...bill('i', 1000), pay('a', 'i', 300), pay('c', 'i', 100), end, move('working'), ...bill('n', 1000), pay('b', 'n', 600), back('r', 'i', 100))
    expect(problem(s, { do: 'removePayment', id: 'a' })).toBe('refunded')
  })
  it('leaves no room for a deposit', () => {
    const s = run(again, pay('b', 'n', 600), { do: 'removePayment', id: 'a' })
    expect([money(s).toAsk, depositRoom(s, job(s))]).toEqual([400, 0])
  })
  it('looks only at the part that the later invoice subtracts', () => {
    // $400 paid in two parts, and an invoice of $300 that they cover.
    const s = run(empty, ...price(1000), ...bill('i', 1000), pay('a', 'i', 100), pay('b', 'i', 300), end, move('working'), ...bill('n', 300))
    expect([problem(s, { do: 'removePayment', id: 'a' }), problem(s, { do: 'removePayment', id: 'b' })]).toEqual([null, 'credited'])
    expect(gapsOf(run(s, { do: 'removePayment', id: 'a' }), 'j')).toEqual([])
  })
  it('asks for its own money again when it was a deposit', () => {
    const s = run(empty, ...price(1000), ...bill('d', 400, 'deposit'), pay('p', 'd', 400), ...bill('n', 1000), { do: 'removePayment', id: 'p' })
    expect(money(s)).toMatchObject({ paid: 0, owed: 1000, toAsk: 0, left: 1000 })
  })
})

describe('a refund of money that a later invoice already subtracted', () => {
  const deposit = run(empty, ...price(1000), ...bill('d', 400, 'deposit'), pay('p', 'd', 400), ...bill('n', 1000))
  it('waits until they paid that one, and then it never makes them owe again', () => {
    expect(problem(deposit, back('r', 'd', 400))).toBe('usedOwed')
    const paid = run(deposit, pay('b', 'n', 600)), s = run(paid, back('r', 'd', 400), back('r2', 'n', 600))
    expect([money(s), gapsOf(s, 'j')]).toMatchObject([{ paid: 1000, returned: 1000, left: 0, over: 0 }, []])
  })
  it('is taken back before the payment that made it free goes away', () => {
    const paid = run(deposit, pay('b', 'n', 600), back('r', 'd', 400))
    expect(problem(paid, { do: 'removePayment', id: 'b' })).toBe('creditBack')
    const s = run(paid, { do: 'removeRefund', id: 'r' }, { do: 'removePayment', id: 'b' })
    expect(money(s)).toMatchObject({ paid: 400, returned: 0, left: 600 })
    // Without a refund, or with one of money that nothing subtracts, a payment comes off as always.
    expect(problem(run(empty, ...price(1000), ...bill('i', 1000), pay('a', 'i', 400), end, move('working'), ...bill('n', 1000), pay('c', 'i', 50), back('r', 'i', 50), pay('b', 'n', 600)), { do: 'removePayment', id: 'b' })).toBeNull()
  })
  it('counts what every later invoice subtracts', () => {
    const s = run(empty, ...price(1000), ...bill('i', 1000), pay('a', 'i', 400), end, move('working'), ...bill('m', 300), ...bill('n', 700))
    expect(problem(s, back('r', 'i', 100))).toBe('usedOwed')
  })
  it('is free for the part that nothing subtracts', () => {
    const s = run(empty, ...price(1000), ...bill('i', 1000), pay('a', 'i', 400), end, move('working'), ...bill('n', 1000), pay('b', 'i', 100))
    expect([problem(s, back('r', 'i', 100)), problem(s, back('r', 'i', 100.01))]).toEqual([null, 'usedOwed'])
  })
  it('of a closed invoice waits too, and never comes after its payment went away', () => {
    const s = run(empty, ...price(1000), ...bill('i', 1000), pay('a', 'i', 400), end, move('working'), ...bill('n', 1000))
    expect(problem(s, back('r', 'i', 0.01))).toBe('usedOwed')
    const paid = run(s, pay('b', 'n', 600))
    expect(money(run(paid, back('r', 'i', 400)))).toMatchObject({ returned: 400, left: 0 })
    expect(problem(run(paid, { do: 'removePayment', id: 'a' }, pay('c', 'i', 100)), back('r', 'i', 50))).toBe('overRefund')
    expect(problem(run(paid, back('r', 'i', 400)), { do: 'removePayment', id: 'a' })).toBe('refunded')
  })
})

describe('closing a job', () => {
  const s = run(empty, ...price(500), ...bill('d', 500, 'deposit'), ...bill('n', 500))
  it('does exactly what the screen lists, with the invoice that asks for nothing', () => {
    const cases = [s, run(s, pay('a', 'd', 100)), run(empty, ...bill('x', 100), ...bill('y', 200), ...bill('z', 300), pay('a', 'y', 50), pay('b', 'z', 300)), run(empty, ...price(1000), ...bill('d', 400, 'deposit'), pay('p', 'd', 400), ...bill('n', 1000))]
    for (const before of cases) {
      const { closes, voids } = closingOf(before, 'j'), after = run(before, end), changed = after.invoices.filter((i) => i.void && !before.invoices.find((x) => x.id === i.id)!.void)
      expect([changed.filter((i) => i.closed).map((i) => i.id).sort(), changed.filter((i) => !i.closed).map((i) => i.id).sort()]).toEqual([closes.map((i) => i.id).sort(), voids.map((i) => i.id).sort()])
    }
    expect(closingOf(s, 'j').voids.map((i) => i.number)).toEqual([number(s, 'd'), number(s, 'n')])
  })
  const part = run(empty, ...price(500), ...bill('i', 500), pay('a', 'i', 100))
  it('asks again when somebody else finished the job, and then says what it does', () => {
    const asked = end(part), done = run(part, move('done'))
    expect(problem(done, asked)).toBe('changed')
    const s = run(done, end)
    expect([job(s).stage, job(s).settled, run(s, end(done))]).toEqual(['done', today, s])
    // To check or to do, it is the same thing.
    expect(problem(run(part, { do: 'moveOrder', id: 'j', to: 'review', day: today }), asked)).toBeNull()
  })
  it('asks again when the invoices or the estimate are others, also with the same amounts', () => {
    const two = run(empty, ...bill('x', 300), ...bill('y', 200)), asked = end(two), other = run(two, { do: 'voidInvoice', id: 'y' }, ...bill('z', 200))
    expect([money(other).owed, problem(other, asked)]).toEqual([money(two).owed, 'changed'])
    const extra = run(part, { do: 'sendEstimate', id: 'e2', estimate: { job: 'j', what: 'More', amount: 50, taxRate: null, until: null, deposit: null, replaces: [] }, day: today, total: 50, from: null })
    expect([problem(extra, end(part)), problem(extra, end)]).toEqual(['changed', null])
  })
  it('asks again when an invoice would close and not be voided, or when money went back', () => {
    const two = run(empty, ...bill('x', 300), ...bill('y', 300), pay('a', 'x', 100), pay('b', 'y', 100)), asked = end(two)
    // The same two amounts, on other invoices.
    const other = run(two, { do: 'removePayment', id: 'b' }, pay('c', 'x', 100)), sheet = end(other)
    expect([money(other), problem(other, asked)]).toEqual([money(two), 'changed'])
    expect(problem(other, { ...sheet, seen: { ...sheet.seen, closes: ['y'] } })).toBe('changed')
    const kept = run(empty, ...bill('x', 100), pay('a', 'x', 100), ...bill('y', 300)), returned = run(kept, back('r', 'x', 100))
    expect([problem(returned, end(kept)), problem(returned, end)]).toEqual(['total', null])
  })
  it('is saved once, and a page from before still works', () => {
    const asked = end(part), s = run(part, asked)
    expect([run(s, asked), problem(part, { do: 'closeOrder', id: 'j', seen: { paid: 100, owed: 400 } }), problem(part, { do: 'closeOrder', id: 'j', seen: { paid: 100, owed: 401 } })]).toEqual([s, null, 'total'])
  })
})
