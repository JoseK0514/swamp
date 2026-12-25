import { describe, expect, it } from 'vitest'
import { act, type Action } from '../domain/actions.ts'
import { answerByLink } from '../domain/paper.ts'
import { seed } from '../domain/seed.ts'
import { finishEstimate, finishInvoice } from '../domain/test-paper.ts'
import { addDays } from '../domain/time.ts'
import type { Day, Lang, State } from '../domain/types.ts'
import { viewFor } from '../domain/view.ts'
import { wordsFor } from '../words.ts'
import { depositFrom, equalPayment, standingOf } from './standing.ts'

const TODAY = '2026-12-24'
const now = (today: Day) => ({ today, at: `${today}T18:00:00.000Z` })
const run = (s: State, today: Day, ...actions: (Action | ((s: State) => Action))[]) => actions.reduce((s, a) => {
  const r = act(s, s.people[0], typeof a === 'function' ? a(s) : a, now(today))
  if (!r.ok) throw new Error(r.problem)
  return r.state
}, s)
const say = (s: State, today: Day = TODAY, lang: Lang = 'en') => {
  const w = standingOf({ lang, owner: s, today, short: wordsFor({ lang, view: viewFor(s, s.people[0]), today }).short })
  const job = (id: string) => s.orders.find((o) => o.id === id)!
  return { ...w, e: (id: string, brief?: boolean) => w.estimate(s.estimates.find((e) => e.id === id)!, brief), i: (id: string) => w.invoice(s.invoices.find((i) => i.id === id)!), price: (id: string) => w.price(job(id)), paid: (id: string) => w.paidLine(job(id)) }
}
// "Repair patio roof" of the café has no estimate yet.
const draft = (id: string, amount: number, more = {}): Action => ({ do: 'saveEstimate', id, estimate: { job: 'o12', what: 'Roof', amount, taxRate: null, until: null, deposit: null, replaces: null, ...more } })
const first = run(seed(TODAY), TODAY, draft('a', 1200, { deposit: 400 }), finishEstimate('a', TODAY))
const link = (s: State, id: string) => s.links.find((l) => !l.off && (l.estimate === id || l.invoice === id))!
const answer = (s: State, id: string, answer: 'approved' | 'changes' | 'declined', said = '') => {
  const r = answerByLink(s, link(s, id), { id: `ans-${id}`, answer, name: 'Anna Lee', said, total: s.estimates.find((e) => e.id === id)!.paper!.total }, now(TODAY))
  if (!r.ok) throw new Error(r.problem)
  return r.state
}
const deposit = (s: State) => run(s, TODAY, { do: 'saveDraft', id: 'd', invoice: { job: 'o12', what: 'Deposit', amount: 400, taxRate: null, kind: 'deposit' } }, finishInvoice('d', TODAY))
const work = (s: State, amount = 1200) => run(s, TODAY, { do: 'saveDraft', id: 'w', invoice: { job: 'o12', what: 'Roof', amount, taxRate: null } }, finishInvoice('w', TODAY))
const pay = (id: string, invoice: string, amount: number): Action => ({ do: 'addPayment', id, payment: { invoice, day: TODAY, amount, how: '' } })

describe('where an estimate stands', () => {
  it('says only what happened with its link', () => {
    expect(say(first).e('a')).toEqual({ text: 'Finished. You haven’t shared it yet.', bad: false, said: [] })
    expect(say(first, TODAY, 'es').e('a').text).toBe('Terminado. Todavía no lo has compartido.')
    const shared = run(first, TODAY, { do: 'markShared', id: 'a' })
    expect(say(shared).e('a').text).toBe('Shared Dec 24. Valid until Jan 23.')
    expect(say(shared, TODAY, 'es').e('a').text).toBe('Compartido el 24 dic. Válido hasta el 23 ene.')
    expect(say(shared).e('a', true).text).toBe('Shared Dec 24.')
    const opened = { ...shared, links: shared.links.map((l) => (l.id === 'a' ? { ...l, opened: `${TODAY}T20:00:00.000Z` } : l)) }
    expect(say(opened).e('a').text).toBe('Opened Dec 24. Valid until Jan 23.')
    const stopped = run(shared, TODAY, { do: 'stopLink', id: 'a' })
    expect(say(stopped).e('a').text).toBe('You stopped sharing it. Valid until Jan 23.')
    // The customer had the first one, so this one never says that nothing was shared.
    expect(say(run(stopped, TODAY, { do: 'makeLink', id: 'a2', estimate: 'a' })).e('a').text).toBe('Finished Dec 24. You haven’t shared this link yet.')
    expect(say({ ...first, links: [] }).e('a').text).toBe('Finished Dec 24. Valid until Jan 23.')
  })
  it('says the answer, and who gave it by link', () => {
    expect(say(answer(first, 'a', 'approved')).e('a').text).toBe('Approved by Anna Lee on Dec 24, by link.')
    expect(say(answer(first, 'a', 'approved'), TODAY, 'es').e('a').text).toBe('Aprobado por Anna Lee el 24 dic, por el enlace.')
    expect(say(run(first, TODAY, { do: 'answerEstimate', id: 'a', answer: 'approved', day: TODAY, who: 'Anna' })).e('a').text).toBe('Approved Dec 24.')
    const changes = answer(first, 'a', 'changes', 'Add the gutter.')
    expect(say(changes).e('a').text).toBe('Changes requested Dec 24: “Add the gutter.”')
    expect(say(changes).e('a', true).text).toBe('Changes requested Dec 24.')
    expect(say(answer(first, 'a', 'declined')).e('a').text).toBe('Declined Dec 24.')
    expect(say(answer(first, 'a', 'declined', 'Too much.'), TODAY, 'es').e('a').text).toBe('No aprobado el 24 dic. “Too much.”')
  })
  it('expires after its last day, and names the one that replaced it', () => {
    expect(say(first, addDays(TODAY, 30)).e('a').text).toMatch(/^Finished Dec 24/)
    expect(say(first, addDays(TODAY, 31)).e('a').text).toBe('Expired Jan 23.')
    const second = run(first, TODAY, draft('b', 1350), finishEstimate('b', TODAY))
    const by = `Replaced by ${second.estimates.at(-1)!.number}.`
    expect(say(second).e('a').text).toBe(by)
    // A third one does not change what took the place of the first.
    expect(say(run(second, TODAY, draft('c', 1400), finishEstimate('c', TODAY))).e('a').text).toBe(by)
  })
  it('gives the days that the sentence does not have', () => {
    const w = say(run(first, TODAY, { do: 'markShared', id: 'a' })), e = first.estimates.at(-1)!
    expect(w.days(e, w.e('a').said)).toEqual([{ name: 'Finished', value: 'Dec 24' }])
    expect(w.days(e, [])).toContainEqual({ name: 'Valid until', value: 'Jan 23' })
  })
})

describe('where an invoice stands', () => {
  const yes = answer(first, 'a', 'approved')
  it('says its link, its day and its payment', () => {
    const asked = deposit(yes)
    expect(say(asked).i('d').text).toBe('Finished. You haven’t shared it yet.')
    expect(say(run(asked, TODAY, { do: 'markShared', id: 'd' }), TODAY, 'es').i('d').text).toBe('Compartida el 24 dic. Vence el 23 ene.')
    expect(say(asked, addDays(TODAY, 31)).i('d')).toEqual({ text: 'Was due Jan 23.', bad: true, said: ['due'] })
    expect(say(run(asked, TODAY, pay('p', 'd', 400))).i('d').text).toBe('Paid Dec 24.')
    expect(say(run(asked, TODAY, { do: 'voidInvoice', id: 'd' })).i('d').text).toBe('Voided.')
  })
  it('says that it closed, and what went back', () => {
    const back = (invoice: string, amount: number): Action => ({ do: 'addRefund', id: `r-${invoice}`, refund: { invoice, day: TODAY, amount, how: '' } })
    const s = run(seed(TODAY), TODAY, { do: 'closeOrder', id: 'o9', seen: { paid: 1200, owed: 1325.2 } })
    expect([say(s).i('i3').text, say(s, TODAY, 'es').i('i3').text]).toEqual(['Closed Dec 24 with what was paid.', 'Cerrada el 24 dic con lo pagado.'])
    expect(say(s).price('o9')).toMatchObject({ amount: '$2,525.20', under: '$1,200.00 paid. Nothing more is asked for.', opens: { invoice: 'i3' }, late: null })
    const less = run(s, TODAY, back('i3', 200), back('i1', 4.95))
    expect([say(less).i('i3').text, say(less).paid('o9'), say(less, TODAY, 'es').i('i1').text]).toEqual(['Closed Dec 24 with what was paid. You returned $200.00.', '$1,200.00 paid. $200.00 returned. Nothing more is asked for.', 'Pagada el 24 nov. Devolviste $4.95.'])
  })
  it('names the deposit that covers it', () => {
    const s = run(deposit(yes), TODAY, pay('p', 'd', 400)), part = work(s, 300)
    expect(say(part).i('w').text).toBe(`Deposit ${part.invoices.find((i) => i.id === 'd')!.number} covers this invoice.`)
  })
})

describe('the price of a job', () => {
  it('has no row before a price stands', () => {
    expect(say(seed(TODAY)).price('o12')).toBeNull()
    expect(say(first).price('o12')).toEqual({ amount: '$1,200.00', waits: true, under: null, late: null, opens: { estimate: 'a' } })
    expect(say(answer(first, 'a', 'changes', 'More')).price('o12')).toBeNull()
  })
  it('counts the deposit once, and is not paid with only a deposit', () => {
    const yes = answer(first, 'a', 'approved')
    expect(say(yes).price('o12')).toMatchObject({ amount: '$1,200.00', under: '$1,200.00 left', opens: { estimate: 'a' } })
    const paid = run(deposit(yes), TODAY, pay('p', 'd', 400))
    expect(say(paid).price('o12')).toMatchObject({ amount: '$1,200.00', under: '$400.00 paid. $800.00 left' })
    expect(say(paid, TODAY, 'es').paid('o12')).toBe('Pagado $400.00. Faltan $800.00')
    const billed = work(paid)
    expect(say(billed).price('o12')).toMatchObject({ under: '$400.00 paid. $800.00 left', opens: { invoice: 'w' }, late: null })
    expect(say(billed, addDays(TODAY, 40)).price('o12')!.late).toBe(addDays(TODAY, 30))
    expect(say(run(billed, TODAY, pay('rest', 'w', 800))).price('o12')).toMatchObject({ amount: '$1,200.00', under: 'Paid' })
    const all = run(first, TODAY, { do: 'answerEstimate', id: 'a', answer: 'approved', day: TODAY, who: '' }, { do: 'saveDraft', id: 'd', invoice: { job: 'o12', what: 'Deposit', amount: 1200, taxRate: null, kind: 'deposit' } }, finishInvoice('d', TODAY), pay('p', 'd', 1200))
    expect(say(all).paid('o12')).toBe('$1,200.00 paid')
  })
  it('says when they paid too much, and shows an invoice without an estimate', () => {
    const paid = run(deposit(answer(first, 'a', 'approved')), TODAY, pay('p', 'd', 400), draft('b', 300, { replaces: ['a'] }), finishEstimate('b', TODAY), { do: 'answerEstimate', id: 'b', answer: 'approved', day: TODAY, who: '' })
    expect(say(paid).price('o12')).toMatchObject({ amount: '$300.00', under: 'They paid $100.00 too much.' })
    expect(say(paid).e('a').text).toMatch(/^Replaced by E/)
    // From the example: a paid faucet, and a ramp with an invoice that is partly paid.
    expect(say(seed(TODAY)).price('o10')).toMatchObject({ amount: '$304.95', under: 'Paid', opens: { invoice: 'i1' } })
    expect(say(seed(TODAY)).price('o9')).toMatchObject({ amount: '$2,525.20', under: '$1,200.00 paid. $1,325.20 left' })
  })
})

describe('the forms of money', () => {
  const yes = answer(first, 'a', 'approved')
  it('asks about an equal payment of that day on the same job only', () => {
    const paid = run(deposit(yes), TODAY, pay('p', 'd', 400))
    expect(equalPayment(paid, 'o12', TODAY, 400, 'new')).toBe(true)
    expect([equalPayment(paid, 'o12', TODAY, 401, 'new'), equalPayment(paid, 'o12', '2026-12-23', 400, 'new'), equalPayment(paid, 'o3', TODAY, 400, 'new')]).toEqual([false, false, false])
    // After a lost answer the one in the form is there already. It is not another one, unless a second one is equal too.
    expect(equalPayment(paid, 'o12', TODAY, 400, 'p')).toBe(false)
    expect(equalPayment({ ...paid, payments: [...paid.payments, { ...paid.payments.find((p) => p.id === 'p')!, id: 'q' }] }, 'o12', TODAY, 400, 'p')).toBe(true)
    // The form asks when the rules would refuse.
    expect(act(work(paid), paid.people[0], { ...pay('other', 'w', 400), again: false } as Action, now(TODAY))).toMatchObject({ ok: false, problem: 'again' })
  })
  it('finds the estimate of a deposit', () => {
    expect(depositFrom(first, 'o12')).toBeNull()
    expect(depositFrom(yes, 'o12')?.id).toBe('a')
    const more = run(yes, TODAY, draft('b', 300, { replaces: [] }), finishEstimate('b', TODAY), { do: 'answerEstimate', id: 'b', answer: 'approved', day: TODAY, who: '' })
    expect(depositFrom(deposit(more), 'o12')?.id).toBe('a')
  })
  it('names who answered when the sentence does not', () => {
    const names = (s: State) => { const w = say(s), e = s.estimates.find((x) => x.id === 'a')!; return w.days(e, w.e('a').said).filter((d) => d.name === 'Answered by').map((d) => d.value) }
    expect(names(yes)).toEqual([])
    expect(names(answer(first, 'a', 'declined'))).toEqual(['Anna Lee'])
    expect(names(run(first, TODAY, { do: 'answerEstimate', id: 'a', answer: 'approved', day: TODAY, who: 'Anna' }))).toEqual(['Anna'])
  })
})
