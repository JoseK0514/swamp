import { describe, expect, it } from 'vitest'
import { act, type Action, type EstimateDraft } from './actions.ts'
import { clashes, moneyNow, needsOf, nextStep } from './attention.ts'
import { answerLine, balanceOf, billingOf, depositDue, estimateState, invoiceState, moneyOf, restsOf, toBill, toPayOf, totalOf } from './money.ts'
import { answerByLink, linkOf, linkState, paperOf, type LinkAnswer, type PaperView } from './paper.ts'
import { finishEstimate, finishInvoice } from './test-paper.ts'
import { DEFAULTS, type Day, type Order, type Person, type State, type Visit } from './types.ts'
import { viewFor } from './view.ts'
import { overlaps } from './work.ts'

const today = '2026-06-15', at = (day: Day, hour = '16') => ({ today: day, at: `${day}T${hour}:00:00.000Z` })
const elena: Person = { id: 'elena', name: 'Elena Rosado', email: 'elena@example.com', role: 'owner', active: true }
const [dana, marta]: Person[] = [{ ...elena, id: 'dana', name: 'Dana Whitfield', email: 'dana@example.com', role: 'manager' }, { ...elena, id: 'marta', name: 'Marta Kowalski', email: 'marta@example.com', role: 'crew' }]
const job = (id: string, more: Partial<Order> = {}): Order => ({ id, number: id, place: 'p', title: `Job ${id}`, about: '', issued: '2026-01-02', due: null, first: null, crew: ['marta'], quote: false, started: null, begun: null, stage: 'open', closed: null, hold: '', holdWhy: null, holdCheck: null, urgent: false, limit: null, note: '', settled: null, ...more })
const empty: State = {
  settings: [{ id: 'main', ...DEFAULTS, company: 'Example Repair Co.', contact: '1 Example St', zone: 'America/Chicago', phone: '816-555-0100', legal: 'Work is guaranteed for one year.', howToPay: 'Check' }],
  people: [elena, dana, marta], places: [{ id: 'p', name: 'Sample Bakery', town: 'Kansas City', state: 'MO', zip: '64108', address: '14 Example St', contact: 'Rose', phone: '816-555-0114', active: true, email: 'rose@example.com', lang: 'en' }],
  orders: [job('j')], tasks: [], visits: [], photos: [], estimates: [], invoices: [], payments: [], refunds: [], links: [], notes: [], files: [],
}
type Step = Action | ((s: State) => Action)
const go = (s: State, a: Step, day: Day = today, me = elena) => act(s, me, typeof a === 'function' ? a(s) : a, at(day))
const run = (s: State, ...steps: Step[]) => on(s, today, ...steps)
const on = (s: State, day: Day, ...steps: Step[]) => steps.reduce((state, a) => { const r = go(state, a, day); if (!r.ok) throw new Error(r.problem); return r.state }, s)
const problem = (s: State, a: Step, day: Day = today, me = elena) => { const r = go(s, a, day, me); return r.ok ? null : r.problem }

/** Saves and finishes at once, as the form does with a new one. */
const price = (id: string, amount: number, more: Partial<EstimateDraft> = {}, day: Day = today): Step[] => [{ do: 'saveEstimate', id, estimate: { job: 'j', what: 'The work', amount, taxRate: null, ...more } }, finishEstimate(id, day)]
const yes = (id: string, day: Day = today): Action => ({ do: 'answerEstimate', id, answer: 'approved', day, who: 'Rose' })
const bill = (id: string, amount: number, taxRate: number | null = null, kind: 'work' | 'deposit' = 'work', day: Day = today): Step[] => [{ do: 'saveDraft', id, invoice: { job: 'j', kind, what: 'The work', amount, taxRate } }, finishInvoice(id, day)]
const deposit = (id: string, amount: number) => bill(id, amount, null, 'deposit')
const pay = (id: string, invoice: string, amount: number, more: object = {}): Action => ({ do: 'addPayment', id, payment: { invoice, day: today, amount, how: '' }, ...more })
const refund = (id: string, invoice: string, amount: number, more: object = {}): Action => ({ do: 'addRefund', id, refund: { invoice, day: today, amount, how: '', ...more } })
/** Closes the job with what its screen says. */
const end = (s: State): Action => { const { paid, owed } = moneyOf(s, s.orders.find((o) => o.id === 'j')!); return { do: 'closeOrder', id: 'j', seen: { paid, owed } } }
const money = (s: State) => moneyOf(s, s.orders.find((o) => o.id === 'j')!)
const inv = (s: State, id: string) => s.invoices.find((i) => i.id === id)!
const est = (s: State, id: string) => s.estimates.find((e) => e.id === id)!
const state = (s: State, id: string, day: Day = today) => estimateState(s.estimates, est(s, id), day)
/** $1,350 approved and a $400 deposit paid, where most cases begin. */
const paid = (amount = 1350, taxRate: number | null = null) => run(empty, ...price('e', amount, { taxRate, deposit: 400 }), yes('e'), ...deposit('d', 400), pay('pd', 'd', 400))
const close: Action = { do: 'moveOrder', id: 'j', to: 'done', day: today }
const answer = (more: Partial<LinkAnswer> = {}): LinkAnswer => ({ id: 'a1', answer: 'approved', name: 'Rose Example', said: '', total: 1350, ...more })
const byLink = (s: State, id: string, ask: LinkAnswer, day: Day = today) => answerByLink(s, s.links.find((l) => l.estimate === id)!, ask, at(day))

describe('one job from the first price to the last payment', () => {
  it('says the same money everywhere', () => {
    let s: State = { ...empty, orders: [job('j', { quote: true, due: '2026-07-10' })] }
    s = run(s, ...price('e1', 1200, { deposit: 400 }))
    s = run(s, { do: 'markShared', id: 'e1' })
    const first = s.links[0]
    expect(paperOf(s, first, today)).toMatchObject({ state: 'pending', number: 'E2026-001', body: { total: 1200, deposit: 400, until: '2026-07-15' } })
    // The customer asks for a change, and it is news.
    const asked = byLink(s, 'e1', answer({ answer: 'changes', name: '', said: 'Two coats, please', total: 1200 }))
    if (!asked.ok) throw new Error(asked.problem)
    s = asked.state
    expect(needsOf(viewFor(s, elena), today)[0]).toMatchObject({ why: 'reply', answer: 'changes', said: 'Two coats, please' })
    s = run(s, { do: 'seeAnswer', id: 'e1' })
    expect(nextStep(viewFor(s, elena), viewFor(s, elena).orders[0], today)!.step).toEqual({ do: 'reprice', paper: null, last: 'e1' })
    s = run(s, ...price('e2', 1350, { deposit: 400 }))
    expect([est(s, 'e2').number, paperOf(s, first, today)]).toMatchObject(['E2026-002', { state: 'replaced', body: null }])
    expect(byLink(s, 'e1', answer({ id: 'late', total: 1200 }))).toEqual({ ok: false, problem: 'closed' })
    const done = byLink(s, 'e2', answer({ id: 'a2' }))
    if (!done.ok) throw new Error(done.problem)
    s = run(done.state, { do: 'seeAnswer', id: 'e2' })
    expect(s.orders[0].started).toBe(today)
    // The deposit.
    expect(depositDue(s, 'j')?.id).toBe('e2')
    s = run(s, ...deposit('d', 400), pay('pd', 'd', 400))
    expect(money(s)).toMatchObject({ price: 1350, paid: 400, left: 950, toAsk: 950, owed: 0 })
    // The crew works, and sees no money.
    const sent = act(s, marta, { do: 'reportVisit', id: 'v', job: 'j', day: today, people: ['marta'], report: 'Painted', tasks: [], photos: ['f1'], from: null, finished: true }, at(today))
    if (!sent.ok) throw new Error(sent.problem)
    s = sent.state
    expect([s.visits[0].coming, s.orders[0].stage]).toEqual([['f1'], 'review'])
    // A made-up id can have any number in it.
    expect(JSON.stringify(viewFor(s, marta)).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, '')).not.toMatch(/1350|1,350|950|400|E2026|deposit/)
    s = run(s, close)
    expect(needsOf(viewFor(s, elena), today)).toMatchObject([{ why: 'invoice', amount: 950 }])
    expect(restsOf(s, 'j')).toEqual([{ job: 'j', kind: 'work', amount: 1350, taxRate: null }])
    s = run(s, ...bill('i', 1350))
    expect(toPayOf(inv(s, 'i'))).toBe(950)
    expect(paperOf(s, { invoice: 'i' }, today)).toMatchObject({ kind: 'invoice', state: 'sent', body: { total: 1350, credits: [{ number: '2026-001', amount: 400 }], toPay: 950, left: 950 } })
    s = run(s, pay('pi', 'i', 950))
    expect(money(s)).toMatchObject({ paid: 1350, owed: 0, toAsk: 0, left: 0, over: 0 })
    expect([billingOf(s, s.orders[0], today), needsOf(viewFor(s, elena), today)]).toEqual(['paid', []])
    expect(paperOf(s, { invoice: 'i' }, today)).toMatchObject({ state: 'paid', body: { left: 0, paidOn: today } })
  })
})

describe('the money of a job', () => {
  it('$1,350 without tax and a $400 deposit', () => {
    const asked = run(empty, ...price('e', 1350, { deposit: 400 }), yes('e'), ...deposit('d', 400))
    expect(money(asked)).toMatchObject({ owed: 400, toAsk: 950, left: 1350 })
    let s = run(asked, pay('p', 'd', 400))
    expect(money(s).left).toBe(950)
    s = run(s, ...bill('i', 1350))
    expect(toPayOf(inv(s, 'i'))).toBe(950)
    expect(money(run(s, pay('q', 'i', 950))).left).toBe(0)
  })
  it.each([[8.25, 111.38, 1461.38, 1061.38], [7, 94.5, 1444.5, 1044.5]])('the same with %s%% of tax', (rate, tax, total, left) => {
    const s = paid(1350, rate)
    expect(est(s, 'e').paper!.tax!.amount).toBe(tax)
    expect(money(s)).toMatchObject({ price: total, left })
    expect(toPayOf(inv(run(s, ...bill('i', 1350, rate)), 'i'))).toBe(left)
  })
  it('$60 at 4.225%: half a cent goes up, and a paper from before keeps its own', () => {
    expect(totalOf({ amount: 60, taxRate: 4.225 })).toBe(62.54)
    const old = run(empty, ...price('e', 60, { taxRate: 4.225 })), e = est(old, 'e')
    expect(totalOf({ ...e, paper: { ...e.paper!, tax: { ...e.paper!.tax!, amount: 2.53 }, total: 62.53 } })).toBe(62.53)
  })
  it('$1,500 in place of $1,350, and $200 more, with $400 paid', () => {
    expect(money(run(paid(), ...price('f', 1500, { replaces: ['e'] }), yes('f')))).toMatchObject({ price: 1500, left: 1100 })
    expect(money(run(paid(), ...price('f', 200, { replaces: [] }), yes('f')))).toMatchObject({ price: 1550, left: 1150 })
  })
  it('$300 and then $1,050: the deposit is subtracted in two parts', () => {
    const one = run(paid(), ...bill('i', 300)), two = run(one, ...bill('k', 1050))
    expect([inv(one, 'i').paper!.credits[0].amount, inv(two, 'k').paper!.credits[0].amount]).toEqual([300, 100])
    expect([toPayOf(inv(two, 'i')), toPayOf(inv(two, 'k'))]).toEqual([0, 950])
    expect([paid(), one, two].map((s) => money(s).left)).toEqual([950, 950, 950])
    // Nobody owes it, and nobody paid it.
    expect(invoiceState(two.payments, inv(two, 'i'), '2027-01-01')).toBe('covered')
  })
  it('two rates in one job', () => {
    const s = run(paid(1350, 8.25), ...price('f', 200, { replaces: [] }), yes('f'))
    expect(restsOf(s, 'j').map((r) => r.amount)).toEqual([1350, 200])
    expect(money(s).left).toBe(1261.38)
    const next = run(s, ...bill('i', 1350, 8.25))
    expect([restsOf(next, 'j').map((r) => [r.amount, r.taxRate]), money(next).toAsk]).toEqual([[[200, null]], 200])
    expect(money(run(paid(), ...price('f', 200, { taxRate: 8.25, replaces: [] }), yes('f'))).left).toBe(1166.5)
  })
  it('$300 in place of $1,350 with $400 paid: nothing left, $100 over', () => {
    expect(money(run(paid(), ...price('f', 300, { replaces: ['e'] }), yes('f')))).toMatchObject({ left: 0, over: 100 })
  })
  it('$210 at 8.25% in two halves is one cent under, and nobody chases it', () => {
    const s = run(empty, ...price('e', 210, { taxRate: 8.25 }), yes('e'), ...bill('i', 105, 8.25), ...bill('k', 105, 8.25), close)
    expect([totalOf(inv(s, 'i')), totalOf(inv(s, 'k')), money(s).price]).toEqual([113.66, 113.66, 227.33])
    expect([money(s).toAsk, toBill(s, s.orders[0])]).toEqual([0, false])
  })
})

describe('where an estimate stands', () => {
  it('can be approved on its last day and not on the next, and a newer number replaces it', () => {
    const s = run(empty, ...price('e', 100, { until: '2026-06-20' }))
    expect([state(s, 'e'), state(s, 'e', '2026-06-20'), state(s, 'e', '2026-06-21')]).toEqual(['pending', 'pending', 'expired'])
    expect(byLink(s, 'e', answer({ total: 100 }), '2026-06-20').ok).toBe(true)
    expect(byLink(s, 'e', answer({ total: 100 }), '2026-06-21')).toEqual({ ok: false, problem: 'closed' })
    // They called: an owner may still record it.
    expect(problem(s, yes('e', '2026-06-21'), '2026-06-21')).toBeNull()
    const two = on(s, '2026-06-22', ...price('f', 120, {}, '2026-06-22'))
    expect([state(two, 'e'), state(two, 'f'), paperOf(two, { estimate: 'e' }, today)?.body]).toEqual(['replaced', 'pending', null])
    expect(problem(two, yes('e'), '2026-06-22')).toBe('locked')
    expect(est(two, 'f').until).toBe('2026-07-22')
  })
  it('one from before links has no last day', () => {
    const s = run(empty, ...price('e', 100)), old = { ...s, estimates: s.estimates.map((e) => ({ ...e, until: null })) }
    expect(state(old, 'e', '2030-01-01')).toBe('pending')
  })
  it('knows where its address stands', () => {
    const s = run(empty, ...price('e', 100)), shared = run(s, { do: 'markShared', id: 'e' }), opened = { ...shared, links: shared.links.map((l) => ({ ...l, opened: at(today).at })) }
    expect([s, shared, opened, run(opened, { do: 'stopLink', id: 'e' }), { ...s, links: [] }].map((x) => linkState(x, 'e'))).toEqual(['finished', 'shared', 'opened', 'stopped', 'none'])
    const again = run(opened, { do: 'makeLink', id: 'l2', estimate: 'e' }, { do: 'makeLink', id: 'l2', estimate: 'e' })
    expect([linkOf(again, 'e')!.id, again.links.map((l) => l.off), new Set(again.links.map((l) => l.key)).size]).toEqual(['l2', [true, false], 2])
    expect(again.links[1].key).toMatch(/^[0-9a-f]{32}$/)
    expect(problem(again, { do: 'markShared', id: 'e' })).toBe('gone')
    expect(problem(run(empty, price('x', 5)[0]), { do: 'makeLink', id: 'l', estimate: 'x' })).toBe('gone')
  })
})

describe('finishing a price', () => {
  it('counts once, and says so when it is not the paper that was on the screen', () => {
    const s = run(empty, ...price('e', 100)), again = finishEstimate('e', today)(run(empty, price('e', 100)[0]))
    expect(go(s, again)).toEqual({ ok: true, state: s })
    expect(problem(s, { ...again, estimate: { ...again.estimate, amount: 120 }, total: 120 })).toBe('total')
    // Another owner saved the draft after this form opened.
    const draft = run(empty, price('e', 100)[0]), form = finishEstimate('e', today)(draft)
    expect(problem(run(draft, price('e', 150)[0]), form)).toBe('total')
    expect(problem(empty, { ...form, from: null })).toBeNull()
    expect(problem(empty, { ...form, from: null, total: 99 })).toBe('total')
  })
  it('puts the last one to be finished in the place of the one that waits, also when its draft is older', () => {
    const s = run(empty, price('a', 100)[0], ...price('b', 200), finishEstimate('a', today))
    expect([est(s, 'a').number, est(s, 'b').number]).toEqual(['E2026-002', 'E2026-001'])
    expect([state(s, 'a'), state(s, 'b'), est(s, 'b').answer]).toEqual(['pending', 'replaced', 'withdrawn'])
    // The one that stops waiting is saved first: the database lets only one of them wait.
    expect(s.estimates.map((e) => e.id)).toEqual(['b', 'a'])
  })
  it('asks what it does with an approved one, and undoes each answer', () => {
    const s = run(empty, ...price('e', 1350), yes('e'))
    expect(problem(run(s, price('f', 200)[0]), finishEstimate('f', today))).toBe('choose')
    expect(problem(run(s, price('f', 200, { replaces: ['x'] })[0]), finishEstimate('f', today))).toBe('choose')
    const more = run(s, ...price('f', 200, { replaces: [] })), other = run(s, ...price('f', 1500, { replaces: ['e'] }))
    expect([est(more, 'f').paper!.before, est(other, 'f').paper!.before]).toEqual([{ replaces: false, numbers: ['E2026-001'] }, { replaces: true, numbers: ['E2026-001'] }])
    // Until the new one is approved, the old one counts.
    expect([money(more).price, money(other).price, state(other, 'e')]).toEqual([1350, 1350, 'approved'])
    const [a, b] = [run(more, yes('f')), run(other, yes('f'))]
    expect([money(a).price, money(b).price, state(a, 'e'), state(b, 'e')]).toEqual([1550, 1500, 'approved', 'replaced'])
    for (const x of [a, b]) {
      expect(problem(x, { do: 'undoAnswer', id: 'e' })).toBe('locked')
      expect([money(run(x, { do: 'undoAnswer', id: 'f' })).price, state(run(x, { do: 'undoAnswer', id: 'f' }), 'e')]).toEqual([1350, 'approved'])
    }
  })
  it('keeps the numbers in the order of the dates, also around New Year', () => {
    const s = on(empty, '2027-01-02', ...price('e', 100, {}, '2027-01-02'))
    expect(problem(on(s, '2027-01-02', price('f', 100)[0]), finishEstimate('f', '2026-12-31'), '2027-01-02')).toBe('badDates')
    expect(problem(on(empty, today, price('f', 100, { until: '2026-06-14' })[0]), finishEstimate('f', today))).toBe('badDates')
    const old = on(empty, '2027-01-02', ...price('e', 100, {}, '2026-12-31'), ...price('f', 120, {}, '2027-01-02'))
    expect([est(old, 'e').number, est(old, 'f').number, state(old, 'e', '2027-01-02')]).toEqual(['E2026-001', 'E2027-001', 'replaced'])
    const i = finishInvoice('i', today)(run(empty, bill('i', 5)[0]))
    expect(problem(run(empty, bill('i', 5)[0]), { ...i, due: '2026-06-14' })).toBe('badDates')
  })
})

describe('a deposit', () => {
  const ready = run(empty, ...price('e', 1350, { deposit: 400 }), yes('e'))
  it('is never over the price, and has no tax', () => {
    expect(problem(empty, price('e', 100, { deposit: 101 })[0])).toBe('highDeposit')
    expect(problem(run(ready, deposit('d', 1351)[0]), finishInvoice('d', today))).toBe('highDeposit')
    const s = run(ready, ...bill('d', 400, 8.25, 'deposit'))
    expect([inv(s, 'd').taxRate, totalOf(inv(s, 'd'))]).toEqual([null, 400])
  })
  it('is asked for once when two owners finish at the same time', () => {
    const both = run(ready, deposit('d1', 400)[0], deposit('d2', 400)[0]), [one, two] = ['d1', 'd2'].map((id) => finishInvoice(id, today)(both))
    expect(problem(run(both, one), two)).toBe('total')
    expect(depositDue(run(both, one), 'j')).toBeNull()
  })
  it('that an invoice subtracts is not voided, and one that nobody billed is not forgotten', () => {
    const asked = run(ready, ...deposit('d', 400))
    expect(problem(asked, { do: 'undoAnswer', id: 'e' })).toBe('locked')
    expect(problem(run(asked, ...bill('i', 1350)), { do: 'voidInvoice', id: 'd' })).toBe('credited')
    const s = run(asked, pay('p', 'd', 400), close)
    expect([billingOf(s, s.orders[0], today), problem(s, { do: 'settleOrder', id: 'j', settled: true })]).toEqual(['toBill', 'depositOpen'])
    // Voiding the invoice gives the deposit back to the next one.
    const again = run(s, ...bill('i', 1350), { do: 'voidInvoice', id: 'i' }, ...bill('k', 1350))
    expect(toPayOf(inv(again, 'k'))).toBe(950)
  })
  it('that covers a whole invoice leaves it covered, never paid', () => {
    const s = run(paid(400), ...bill('i', 400))
    expect(paperOf(s, { invoice: 'i' }, today)).toMatchObject({ state: 'covered', body: { toPay: 0, left: 0, paidOn: null } })
    expect(balanceOf(s.payments, inv(s, 'i'))).toBe(0)
  })
})

describe('an answer by link', () => {
  const waits = run({ ...empty, orders: [job('j', { quote: true })] }, ...price('e', 1350))
  it('and one that an owner records at the same time are one decision and one start', () => {
    const link = byLink(waits, 'e', answer())
    if (!link.ok) throw new Error(link.problem)
    // The customer first, and then the owner: nothing more happens.
    expect(run(link.state, yes('e'))).toEqual(link.state)
    expect(est(link.state, 'e')).toMatchObject({ answer: 'approved', who: 'Rose Example', linkAt: at(today).at, unseen: true })
    // The owner first, and then the customer: they read that it has an answer.
    const hand = run(waits, yes('e'))
    expect(byLink(hand, 'e', answer())).toEqual({ ok: false, problem: 'closed' })
    for (const s of [link.state, hand]) {
      expect(s.orders[0].started).toBe(today)
      expect(s.notes.filter((n) => n.data?.code === 'moved')).toHaveLength(1)
    }
    expect(problem(link.state, { do: 'answerEstimate', id: 'e', answer: 'declined', day: today, who: '' })).toBe('locked')
  })
  it('that is newer stays when the undo of an older one arrives again', () => {
    const first = byLink(waits, 'e', answer())
    if (!first.ok) throw new Error(first.problem)
    const undo = { do: 'undoAnswer', id: 'e', line: answerLine(first.state, est(first.state, 'e')) } as const
    const second = byLink(run(first.state, undo), 'e', answer({ id: 'a2' }), '2026-06-16')
    if (!second.ok) throw new Error(second.problem)
    expect(undo.line).toBe('a1')
    const back = run(first.state, undo)
    expect(run(back, undo)).toEqual(back)
    expect(problem(second.state, undo)).toBe('changed')
  })
  it('that arrives again after an owner took it back does not come back', () => {
    const link = byLink(waits, 'e', answer())
    if (!link.ok) throw new Error(link.problem)
    const back = run(link.state, { do: 'undoAnswer', id: 'e' })
    expect(est(back, 'e')).toMatchObject({ answer: null, who: '', said: '', linkAt: null, unseen: false })
    expect(byLink(back, 'e', answer())).toEqual({ ok: true, state: back })
    expect(byLink(back, 'e', answer({ id: 'a2' })).ok).toBe(true)
  })
  it('needs a name to approve, words to ask for a change, and the total of the paper', () => {
    expect([answer({ name: ' R ' }), answer({ name: '\u200b\u200b' }), answer({ answer: 'changes' }), answer({ total: 1200 })].map((a) => { const r = byLink(waits, 'e', a); return r.ok ? null : r.problem })).toEqual(['missing', 'missing', 'missing', 'changed'])
    expect(byLink(waits, 'e', answer({ answer: 'declined', name: '' })).ok).toBe(true)
  })
})

describe('a finished paper', () => {
  it('says the same after everything around it changes', () => {
    const s = run(paid(), ...bill('i', 1350)), papers = (x: State) => [...x.estimates, ...x.invoices].map((p) => p.paper)
    const next = run(s, { do: 'saveSettings', ...DEFAULTS, company: 'Other Co.', phone: '816-555-0199', legal: 'New', howToPay: 'Cash' }, { do: 'savePlace', id: 'p', place: { ...s.places[0], name: 'Other', address: '99 Other St', lang: 'es' } }, { do: 'editOrder', id: 'j', set: { title: 'Other title', number: 'Z-9' } })
    expect(papers(next)).toEqual(papers(s))
    const view = paperOf(next, { invoice: 'i' }, today)!
    expect(view).toMatchObject({ company: 'Example Repair Co.', lang: 'en', body: { customer: 'Sample Bakery', address: '14 Example St\nKansas City, MO 64108', job: { number: 'j', title: 'Job j' }, legal: 'Work is guaranteed for one year.' } })
    // Outside the paper, the phone of today: that is who they call.
    expect([view.phone, view.body!.phone, view.howToPay]).toEqual(['816-555-0199', '816-555-0100', 'Check'])
  })
  const KEYS = ['kind', 'state', 'number', 'lang', 'company', 'zone', 'phone', 'howToPay', 'body']
  const BODY = ['date', 'contact', 'phone', 'legal', 'howToPay', 'customer', 'address', 'job', 'lines', 'subtotal', 'tax', 'total', 'before', 'until', 'deposit', 'answer', 'due', 'credits', 'toPay', 'payments', 'dropped', 'left', 'paidOn', 'returned']
  it('gives its customer exactly these fields, and nothing private', () => {
    const base = run(paid(1350, 7), ...bill('i', 1350, 7), pay('x', 'i', 10), refund('r', 'd', 5))
    const marked: State = {
      ...base, orders: base.orders.map((o) => ({ ...o, note: 'SECRET', limit: 987654, about: 'SECRET', hold: 'SECRET' })), people: base.people.map((p) => ({ ...p, name: 'SECRET', email: 'SECRET' })),
      places: base.places.map((p) => ({ ...p, contact: 'SECRET', phone: 'SECRET', email: 'SECRET' })), payments: base.payments.map((p) => ({ ...p, how: 'SECRET' })), refunds: base.refunds.map((p) => ({ ...p, how: 'SECRET' })), estimates: base.estimates.map((e) => ({ ...e, who: 'SECRET' })),
      links: base.links.map((l) => ({ ...l, key: 'SECRET' })), notes: base.notes.map((n) => ({ ...n, text: 'SECRET' })),
    }
    const views = [{ estimate: 'e' }, { invoice: 'i' }, { invoice: 'd' }].map((of) => paperOf(marked, of, today)!)
    for (const v of views) {
      expect(Object.keys(v).sort()).toEqual([...KEYS].sort())
      expect(Object.keys(v.body!).sort()).toEqual([...BODY].sort())
      expect(JSON.stringify(v)).not.toMatch(/SECRET|987654|"id"|"invoice":/)
    }
    expect(Object.keys((views[1] as PaperView).body!.credits[0]).sort()).toEqual(['amount', 'number', 'paid'])
    expect(Object.keys((views[1] as PaperView).body!.payments[0]).sort()).toEqual(['amount', 'day'])
    expect(views[2].body!.returned).toEqual([{ day: today, amount: 5 }])
    expect(paperOf(run(empty, price('e', 5)[0]), { estimate: 'e' }, today)).toBeNull()
  })
})

describe('a payment', () => {
  const owed = run(empty, ...bill('i', 1350))
  it('asks about an equal one of the same day, once', () => {
    const s = run(owed, pay('a', 'i', 100, { again: false }))
    expect([problem(s, pay('b', 'i', 100, { again: false })), problem(s, pay('b', 'i', 100, { again: true })), problem(s, pay('b', 'i', 100)), problem(s, pay('b', 'i', 101, { again: false }))]).toEqual(['again', null, null, null])
  })
  it('that arrives again late does not undo a correction or a removal', () => {
    const s = run(owed, pay('a', 'i', 100)), off = run(s, { do: 'removePayment', id: 'a' })
    expect(run(off, pay('a', 'i', 100))).toEqual(off)
    const fixed = run(off, pay('b', 'i', 120))
    expect([run(fixed, pay('a', 'i', 100)).payments.map((p) => p.amount), problem(fixed, pay('b', 'i', 100))]).toEqual([[120], 'changed'])
  })
})

describe('two visits at once', () => {
  const v = (id: string, of: string, time: string | null, minutes: number | null): Visit => ({ id, job: of, day: today, time, minutes, people: ['marta'], plan: '', report: null, by: null, was: {}, coming: [] })
  it('overlap by one minute, and not when one ends as the other starts', () => {
    const nine = v('a', 'j', '09:00', 60)
    expect(['09:00', '09:59', '10:00', '08:00', '08:01'].map((t) => overlaps(nine, v('b', 'k', t, 60)))).toEqual([true, true, false, false, true])
    // Past midnight, against the next day.
    const late = v('a', 'j', '23:00', 180), next = (t: string) => ({ ...v('b', 'k', t, 60), day: '2026-12-25' })
    expect([overlaps({ ...late, day: '2026-12-24' }, next('01:00')), overlaps(next('01:59'), { ...late, day: '2026-12-24' }), overlaps({ ...late, day: '2026-12-24' }, next('02:00')), overlaps({ ...late, day: '2026-12-24' }, next('23:00'))]).toEqual([true, true, false, false])
    // Without a length, only the same hour.
    expect([overlaps(nine, v('b', 'k', '09:30', null)), overlaps(nine, v('b', 'k', '09:00', null)), overlaps(nine, v('b', 'k', null, null))]).toEqual([false, true, false])
  })
  it('are saved, and only warn', () => {
    const s = { ...empty, places: [...empty.places, { ...empty.places[0], id: 'q', name: 'Example Pharmacy' }], orders: [job('j'), job('k', { place: 'q' })], visits: [v('a', 'j', '09:00', 120)] }
    const plan: Action = { do: 'planVisit', id: 'b', visit: { job: 'k', day: today, time: '10:00', minutes: 60, people: ['marta'], plan: '' } }
    const next = run(s, plan)
    expect(next.visits[1]).toMatchObject({ time: '10:00', minutes: 60 })
    expect(clashes(next, today)).toMatchObject([{ people: ['marta'], times: ['09:00', '10:00'], minutes: [120, 60] }])
    // Without its hour a visit has no length either, and a new length alone is not news.
    expect(run(next, { ...plan, visit: { ...plan.visit, time: null } } as Action).visits[1]).toMatchObject({ time: null, minutes: null })
    expect(run(next, { ...plan, visit: { ...plan.visit, minutes: 90 } } as Action).visits[1]).toMatchObject({ minutes: 90, was: {} })
  })
})

describe('a job that closes with what was paid', () => {
  const stands = (s: State) => s.invoices.map((i) => [i.id, invoiceState(s.payments, i, today)]), order = (s: State) => s.orders[0]
  const part = run(empty, ...price('e', 1000), yes('e'), ...bill('i', 1000), pay('a', 'i', 400))
  it('keeps the payment, asks for nothing more and cancels the job', () => {
    expect(problem(part, { do: 'cancelOrder', id: 'j' })).toBe('locked')
    const s = run(part, end)
    expect([order(s).stage, stands(s), s.payments, s.invoices[0]]).toMatchObject(['cancelled', [['i', 'closed']], part.payments, { void: true, closed: today, paper: part.invoices[0].paper }])
    expect(money(s)).toEqual({ price: 1000, paid: 400, returned: 0, owed: 0, asked: 0, toAsk: 0, left: 0, over: 0 })
    expect(moneyNow(s, '2027-01-01')).toEqual({ owed: 0, late: 0, collected: 0, returned: 0, toBill: 0 })
    expect([moneyNow(s, today).collected, billingOf(s, order(s), today)]).toEqual([400, 'part'])
    expect(paperOf(s, { invoice: 'i' }, today)).toMatchObject({ state: 'closed', body: { total: 1000, toPay: 1000, payments: [{ amount: 400 }], dropped: 600, left: 0, paidOn: null, returned: [] } })
    expect(s.notes.map((n) => [n.data, n.private]).slice(-2)).toEqual([[{ code: 'closed', number: '2026-001', paid: 400, left: 600 }, true], [{ code: 'moved', from: 'todo', to: 'cancelled' }, false]])
    // A lost answer, and the same request again.
    expect(run(s, end(part))).toEqual(s)
  })
  it('does nothing when the money is not what the screen says', () => {
    const late = end(part), s = run(part, pay('b', 'i', 100))
    expect([problem(s, late), problem(s, end)]).toEqual(['total', null])
  })
  it('voids what nobody paid, keeps a paid deposit and takes back the estimate that waits', () => {
    const s = run(paid(), ...bill('i', 1350), ...price('e2', 200, { replaces: [] }), end)
    expect([stands(s), est(s, 'e2').answer, order(s).stage, money(s)]).toMatchObject([[['d', 'paid'], ['i', 'void']], 'withdrawn', 'cancelled', { paid: 400, owed: 0, left: 0, over: 0 }])
    expect([s.invoices[1].closed, paperOf(s, { invoice: 'i' }, today)!.body]).toEqual([null, null])
    // Only the deposit, already paid: nothing closes but the job.
    expect(stands(run(paid(), end))).toEqual([['d', 'paid']])
  })
  it('never says that a deposit nobody paid covers an invoice', () => {
    const s = run(empty, ...price('e', 500), yes('e'), ...deposit('d', 500), ...bill('i', 500))
    expect([stands(s), stands(run(s, end))]).toEqual([[['d', 'sent'], ['i', 'covered']], [['d', 'void'], ['i', 'void']]])
    const half = run(s, pay('a', 'd', 200), end)
    expect([stands(half), money(half)]).toMatchObject([[['d', 'closed'], ['i', 'void']], { paid: 200, owed: 0, left: 0, over: 0 }])
  })
  it('leaves a finished job finished, with nothing to bill until an owner says so', () => {
    const s = run(part, close, end)
    expect([order(s).stage, order(s).settled, toBill(s, order(s)), billingOf(s, order(s), today), money(s).left]).toEqual(['done', today, false, 'part', 0])
    const more = run(s, { do: 'settleOrder', id: 'j', settled: false })
    expect([toBill(more, order(more)), money(more).toAsk, problem(more, { do: 'settleOrder', id: 'j', settled: true })]).toEqual([true, 600, null])
  })
  it('that opens again asks only for the rest, and the next invoice subtracts what stayed', () => {
    let s = run(part, end, refund('r', 'i', 100), { do: 'moveOrder', id: 'j', to: 'working', day: today })
    expect([stands(s), money(s), depositDue(s, 'j')]).toMatchObject([[['i', 'closed']], { paid: 400, returned: 100, owed: 0, toAsk: 700, left: 700, over: 0 }, null])
    s = run(s, ...bill('n', 1000))
    expect(s.invoices[1].paper!.credits).toEqual([{ invoice: 'i', number: '2026-001', amount: 300, paid: true }])
    expect([toPayOf(s.invoices[1]), money(s)]).toMatchObject([700, { owed: 700, left: 700, toAsk: 0, over: 0 }])
    s = run(s, pay('b', 'n', 700), close)
    expect([money(s), billingOf(s, order(s), today)]).toMatchObject([{ paid: 1100, returned: 100, left: 0, over: 0 }, 'paid'])
  })
  it('after a check that bounced, the closed invoice is like a voided one, and the payment can be written again', () => {
    const s = run(part, end, { do: 'removePayment', id: 'a' })
    expect([stands(s), money(s).paid, paperOf(s, { invoice: 'i' }, today)!.body]).toEqual([[['i', 'void']], 0, null])
    const again = run(s, pay('b', 'i', 450))
    expect([stands(again), money(again).owed, problem(s, pay('c', 'i', 1001)), problem(run(empty, ...bill('v', 10), { do: 'voidInvoice', id: 'v' }), pay('c', 'v', 1))]).toEqual([[['i', 'closed']], 0, 'tooMuch', 'gone'])
  })
  it('gives a new link of a closed invoice, and none of a voided one', () => {
    const s = run(part, end), link: Action = { do: 'makeLink', id: 'l2', invoice: 'i' }
    expect([problem(s, link), problem(run(s, { do: 'removePayment', id: 'a' }), link)]).toEqual([null, 'locked'])
  })
  it('is only for an owner, and so is a refund', () => {
    const s = run(part, end)
    for (const who of [dana, marta]) for (const a of [end(part), refund('r', 'i', 1), { do: 'removeRefund', id: 'r' }] as Action[]) expect(problem(s, a, today, who)).toBe('notAllowed')
  })
  it('counts the same for the version from before, which only knows that it is void', () => {
    const s = run(part, end), before = s.invoices.filter((i) => i.sent && !i.void)
    expect([before, s.invoices.every((i) => !i.closed || i.void)]).toEqual([[], true])
  })
})

describe('money given back', () => {
  const s = run(empty, ...price('e', 1000), yes('e'), ...bill('i', 1000), pay('a', 'i', 600), pay('b', 'i', 400))
  it('never passes what came in, and never makes the customer owe again', () => {
    expect([problem(s, refund('r', 'i', 1000.01)), problem(s, refund('r', 'i', 10, { day: '2026-06-16' })), problem(s, refund('r', 'no', 10))]).toEqual(['overRefund', 'future', 'gone'])
    const back = run(s, refund('r', 'i', 250))
    expect(problem(back, refund('r2', 'i', 750.01))).toBe('overRefund')
    expect([money(back), moneyNow(back, today), invoiceState(back.payments, back.invoices[0], today)]).toMatchObject([{ paid: 1000, returned: 250, owed: 0, toAsk: 0, left: 0, over: 0 }, { owed: 0, collected: 750, returned: 250 }, 'paid'])
    expect(paperOf(back, { invoice: 'i' }, today)).toMatchObject({ state: 'paid', body: { left: 0, dropped: 0, returned: [{ day: today, amount: 250 }] } })
  })
  it('waits until the invoice asks for nothing more', () => {
    const owes = run(s, { do: 'removePayment', id: 'b' })
    expect([problem(owes, refund('r', 'i', 10)), problem(run(owes, end), refund('r', 'i', 10))]).toEqual(['stillOwed', null])
  })
  it('is saved once, can be taken back, and does not come back late', () => {
    const one = run(s, refund('r', 'i', 250)), off = run(one, { do: 'removeRefund', id: 'r' })
    expect([run(one, refund('r', 'i', 250)), problem(one, refund('r', 'i', 251)), off.refunds, run(off, refund('r', 'i', 250)), run(off, { do: 'removeRefund', id: 'r' })]).toEqual([one, 'changed', [], off, off])
    expect(one.notes.at(-1)).toMatchObject({ private: true, data: { code: 'refund', number: '2026-001', amount: 250, removed: false, refund: 'r' } })
  })
  it('stops the payment that it came from going away first', () => {
    const all = run(s, refund('r', 'i', 500))
    expect([problem(all, { do: 'removePayment', id: 'a' }), problem(all, { do: 'removePayment', id: 'b' }), problem(run(all, { do: 'removeRefund', id: 'r' }), { do: 'removePayment', id: 'a' })]).toEqual(['refunded', null, null])
  })
  it('of a deposit is not subtracted by the next invoice', () => {
    const some = run(paid(), refund('r', 'd', 150)), all = run(paid(), end, refund('r', 'd', 400))
    expect([money(some).toAsk, run(some, ...bill('i', 1350)).invoices[1].paper!.credits[0].amount]).toEqual([1100, 250])
    expect([money(all), moneyNow(all, today).collected]).toMatchObject([{ paid: 400, returned: 400, left: 0, over: 0 }, 0])
    const open = run(all, { do: 'moveOrder', id: 'j', to: 'working', day: today })
    expect([money(open).toAsk, run(open, ...bill('i', 1350)).invoices[1].paper!.credits]).toEqual([1350, []])
  })
})
