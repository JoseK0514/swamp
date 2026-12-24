import { describe, expect, it } from 'vitest'
import { act, CREW_ACTIONS, type Action } from './actions.ts'
import { moneyNow, needsOf, unreported } from './attention.ts'
import { approvedOf, balanceOf, billingOf, leftToBill, invoiceState, nextNumber, totalOf } from './money.ts'
import { seed } from './seed.ts'
import { dayOf } from './time.ts'
import type { State } from './types.ts'
import { viewFor } from './view.ts'
import { clockOf, phaseOf } from './work.ts'

const today = '2026-06-15'
const base = seed(today)
const person = (id: string) => base.people.find((p) => p.id === id)!
const [elena, marta, ivan] = ['elena', 'marta', 'ivan'].map(person)
const run = (s: State, who: typeof elena, ...actions: Action[]) => actions.reduce((state, a) => {
  const r = act(state, who, a, today)
  if (!r.ok) throw new Error(r.problem)
  return r.state
}, s)
const problem = (s: State, who: typeof elena, a: Action) => { const r = act(s, who, a, today); return r.ok ? null : r.problem }
const order = (s: State, id: string) => s.orders.find((o) => o.id === id)!

describe('what the crew sees', () => {
  const view = viewFor(base, marta)
  it('has no prices, notes, invoices or payments anywhere in it', () => {
    const marked: State = {
      ...base,
      orders: base.orders.map((o) => ({ ...o, limit: 987654, note: 'SECRETO' })),
      invoices: base.invoices.map((i) => ({ ...i, what: 'SECRETO', amount: 987654 })),
      estimates: base.estimates.map((e) => ({ ...e, what: 'SECRETO', amount: 987654, who: 'SECRETO' })),
      payments: base.payments.map((p) => ({ ...p, how: 'SECRETO', amount: 987654 })),
      settings: [{ ...base.settings[0], taxRate: 987654 }],
    }
    const text = JSON.stringify(viewFor(marked, marta))
    expect(text).not.toMatch(/SECRETO|987654|limit|note|estimate|invoice|payment|taxRate|@example/)
    expect(viewFor(marked, marta).owner).toBeNull()
  })
  it('has only her own jobs and their places', () => {
    expect(view.orders.map((o) => o.id)).toEqual(['o1', 'o3', 'o11', 'o6', 'o8'])
    expect(view.places.map((p) => p.id)).toEqual(['faro', 'norte', 'brisa', 'colmena'])
    expect(view.visits.every((v) => view.orders.some((o) => o.id === v.job))).toBe(true)
  })
  it('gives the owner everything', () => expect(viewFor(base, elena).owner).toBe(base))
})

describe('what the crew can do', () => {
  it('is refused every owner action', () => {
    const names: Action['do'][] = ['addOrder', 'editOrder', 'closeOrder', 'reopenOrder', 'cancelOrder', 'addTask', 'removeTask', 'planVisit', 'removeVisit', 'startOrder', 'holdOrder', 'saveEstimate', 'dropEstimate', 'sendEstimate', 'answerEstimate', 'undoAnswer', 'saveDraft', 'dropDraft', 'sendInvoice', 'voidInvoice', 'addPayment', 'removePayment', 'savePerson', 'savePlace', 'saveSettings']
    expect(names.some((n) => CREW_ACTIONS.includes(n))).toBe(false)
    for (const name of names) expect(problem(base, marta, { do: name } as Action)).toBe('notAllowed')
  })
  it('cannot touch a job of somebody else', () => {
    expect(problem(base, marta, { do: 'setTask', id: 'o2-t1', done: true })).toBe('gone')
    expect(problem(base, marta, { do: 'askReview', id: 'o2' })).toBe('gone')
    expect(problem(base, marta, { do: 'reportVisit', id: 'x', job: 'o2', day: today, people: ['marta'], report: 'x', tasks: [] })).toBe('gone')
  })
  it('cannot take a visit of another job, or rewrite a report of somebody else', () => {
    expect(problem(base, marta, { do: 'reportVisit', id: 'v4', job: 'o1', day: today, people: ['marta'], report: 'x', tasks: [] })).toBe('gone')
    expect(problem(base, ivan, { do: 'reportVisit', id: 'v1', job: 'o1', day: today, people: ['ivan'], report: 'x', tasks: [] })).toBe('notAllowed')
  })
  it('cannot change a closed job', () => expect(problem(base, marta, { do: 'setTask', id: 'o8-t0', done: false })).toBe('locked'))
  it('writes a visit, finishes tasks of that job only and asks for the review', () => {
    const s = run(base, marta, { do: 'reportVisit', id: 'v3', job: 'o1', day: today, people: ['marta', 'ivan'], report: 'Listo', tasks: ['o1-t3', 'o2-t1'] }, { do: 'askReview', id: 'o1' })
    expect(s.visits.find((v) => v.id === 'v3')).toMatchObject({ report: 'Listo', by: 'marta', time: '18:30' })
    expect(s.tasks.find((t) => t.id === 'o1-t3')).toMatchObject({ done: today, doneBy: 'marta' })
    expect(s.tasks.find((t) => t.id === 'o2-t1')!.done).toBeNull()
    expect(phaseOf(s, order(s, 'o1'))).toBe('review')
  })
})

describe('the work', () => {
  it('starts with the first finished task or visit', () => {
    expect(phaseOf(base, order(base, 'o4'))).toBe('todo')
    expect(phaseOf(run(base, ivan, { do: 'setTask', id: 'o4-t0', done: true }), order(base, 'o4'))).toBe('working')
  })
  it('counts days from the issue date and stops when closed', () => {
    expect(clockOf(order(base, 'o1'), today)).toMatchObject({ day: 37, days: 30, late: 7 })
    expect(clockOf(order(base, 'o7'), '2027-01-01')).toMatchObject({ day: 29, late: 0 })
  })
  it('saves a new order once and refuses a repeated number', () => {
    const fields = { number: 'B-1', place: 'faro', title: 'Prueba', about: '', issued: today, days: null, crew: [], limit: null, note: '', quote: false }
    const add: Action = { do: 'addOrder', id: 'n1', order: fields, tasks: [{ id: 't1', what: 'Una' }] }
    const s = run(base, elena, add, add)
    expect(s.orders.length).toBe(base.orders.length + 1)
    expect(s.tasks.length).toBe(base.tasks.length + 1)
    expect(problem(s, elena, { ...add, id: 'n2', order: { ...fields, number: ' b-1 ' } })).toBe('sameNumber')
  })
  it('keeps two edits of different fields', () => {
    const s = run(base, elena, { do: 'editOrder', id: 'o4', set: { title: 'Nuevo' } }, { do: 'editOrder', id: 'o4', set: { crew: ['noel'] } })
    expect(order(s, 'o4')).toMatchObject({ title: 'Nuevo', crew: ['noel'] })
  })
  it('knows the day in Puerto Rico', () => expect(dayOf(Date.parse('2026-06-15T03:30:00Z'))).toBe('2026-06-14'))
})

describe('the money', () => {
  const inv = (s: State, id: string) => s.invoices.find((i) => i.id === id)!
  it('adds the tax in cents', () => {
    expect(totalOf({ amount: 1448.38, taxRate: 11.5 })).toBe(1614.94)
    expect(totalOf({ amount: 100, taxRate: null })).toBe(100)
  })
  it('counts a draft as nothing owed and nothing sent', () => {
    expect(balanceOf(base.payments, inv(base, 'i4'))).toBe(0)
    expect(billingOf(base, order(base, 'o6'), today)).toBe('none')
    expect(billingOf(base, order(base, 'o7'), today)).toBe('toBill')
  })
  it('numbers and dates an invoice when it is sent, once', () => {
    const send: Action = { do: 'sendInvoice', id: 'i4', day: today }
    const s = run(base, elena, send, send)
    expect(inv(s, 'i4')).toMatchObject({ number: '2026-014', sent: today, due: '2026-07-15' })
    expect(problem(s, elena, { do: 'saveDraft', id: 'i4', invoice: { job: 'o6', what: '', amount: 1, taxRate: null } })).toBe('locked')
  })
  it('never reuses the number of a voided invoice', () => {
    const s = run(base, elena, { do: 'sendInvoice', id: 'i4', day: today }, { do: 'voidInvoice', id: 'i4' })
    expect(nextNumber(s.invoices, today)).toBe('2026-015')
    expect(nextNumber(s.invoices, '2027-01-02')).toBe('2027-001')
  })
  it('tracks a part payment, a late one and a full one', () => {
    expect(invoiceState(base.payments, inv(base, 'i3'), today)).toBe('partial')
    expect(invoiceState(base.payments, inv(base, 'i2'), today)).toBe('late')
    expect(invoiceState(base.payments, inv(base, 'i1'), today)).toBe('paid')
    const rest = balanceOf(base.payments, inv(base, 'i3'))
    expect(problem(base, elena, { do: 'addPayment', id: 'x', payment: { invoice: 'i3', day: today, amount: rest + 0.01, how: '' } })).toBe('tooMuch')
    const pay: Action = { do: 'addPayment', id: 'x', payment: { invoice: 'i3', day: today, amount: rest, how: '' } }
    expect(billingOf(run(base, elena, pay, pay), order(base, 'o9'), today)).toBe('paid')
  })
  it('will not void a paid invoice, or cancel a job with money pending', () => {
    expect(problem(base, elena, { do: 'voidInvoice', id: 'i3' })).toBe('locked')
    expect(problem(base, elena, { do: 'cancelOrder', id: 'o9' })).toBe('locked')
  })
  it('always keeps one owner who can sign in', () =>
    expect(problem(base, elena, { do: 'savePerson', id: 'elena', person: { ...elena, active: false } })).toBe('lastOwner'))
})

describe('what waits for the owner', () => {
  it('lists each reason, and nothing that is settled', () => {
    const found = needsOf(base, today).map((n) => `${n.why} ${n.job}`)
    expect(found).toEqual(['review o6', 'lateInvoice o8', 'toBill o7', 'estimate o12', 'unassigned o5', 'lateWork o1', 'answer o11'])
  })
  it('adds up what is owed in cents', () => {
    const m = moneyNow(base, today)
    expect(m).toMatchObject({ late: 1282.25, toBill: 1 })
    expect(m.owed).toBe(1282.25 + 1431.4)
  })
  it('finds a visit nobody reported', () => expect(unreported(base, '2026-06-16').map((v) => v.id)).toEqual(['v3', 'v6']))
})

describe('an estimate before the work', () => {
  const start = (s: State, id: string) => order(s, id).started
  const approve: Action = { do: 'answerEstimate', id: 'e2', answer: 'approved', day: today, who: 'Luis' }
  const draft = (id: string, job: string, amount = 100): Action => ({ do: 'saveEstimate', id, estimate: { job, what: 'Prueba', amount, taxRate: 11.5 } })
  const send = (id: string): Action => ({ do: 'sendEstimate', id, day: today })

  it('holds the job until the client approves', () => {
    expect(phaseOf(base, order(base, 'o11'))).toBe('quote')
    expect(clockOf(order(base, 'o11'), today)).toBeNull()
    expect(problem(base, marta, { do: 'setTask', id: 'o11-t0', done: true })).toBe('waiting')
    expect(problem(base, marta, { do: 'askReview', id: 'o11' })).toBe('waiting')
    expect(problem(base, elena, { do: 'closeOrder', id: 'o11', day: today })).toBe('waiting')
  })
  it('lets the crew visit to look, without finishing tasks', () => {
    const visit = { do: 'reportVisit' as const, id: 'x', job: 'o11', day: today, people: ['marta'], report: 'Medidas' }
    expect(problem(base, marta, { ...visit, tasks: ['o11-t0'] })).toBe('waiting')
    expect(phaseOf(run(base, marta, { ...visit, tasks: [] }), order(base, 'o11'))).toBe('quote')
  })
  it('starts the job and its clock on the day of the approval', () => {
    const s = run(base, elena, approve, approve)
    expect(start(s, 'o11')).toBe(today)
    expect(phaseOf(s, order(s, 'o11'))).toBe('todo')
    expect(clockOf(order(s, 'o11'), today)).toMatchObject({ start: today, day: 0, days: 20, late: 0 })
    expect(approvedOf(s, 'o11')).toBe(2480)
  })
  it('keeps waiting after a no, and takes another estimate', () => {
    const s = run(base, elena, { ...approve, answer: 'declined' })
    expect(needsOf(s, today)).toContainEqual({ why: 'declined', job: 'o11' })
    const again = run(s, elena, draft('n1', 'o11'), send('n1'))
    expect(again.estimates.at(-1)).toMatchObject({ number: 'E2026-003', sent: today, answer: null })
  })
  it('never has two estimates waiting for one job, and never changes one that was sent', () => {
    expect(problem(run(base, elena, draft('n1', 'o11')), elena, send('n1'))).toBe('pending')
    expect(problem(base, elena, draft('e2', 'o11', 1))).toBe('locked')
    expect(problem(base, elena, { do: 'dropEstimate', id: 'e2' })).toBe('locked')
    expect(problem(run(base, elena, approve), elena, { ...approve, answer: 'declined' })).toBe('locked')
  })
  it('refuses an answer from before the estimate, or from tomorrow', () => {
    expect(problem(base, elena, { ...approve, day: '2026-06-01' })).toBe('early')
    expect(problem(base, elena, { ...approve, day: '2026-06-16' })).toBe('future')
  })
  it('takes an answer back until somebody works', () => {
    const undo: Action = { do: 'undoAnswer', id: 'e2' }
    const yes = run(base, elena, approve)
    expect(start(run(yes, elena, undo), 'o11')).toBeNull()
    expect(problem(run(yes, marta, { do: 'setTask', id: 'o11-t0', done: true }), elena, undo)).toBe('locked')
  })
  it('can begin without an estimate, and can be held before anybody works', () => {
    expect(phaseOf(base, order(run(base, elena, { do: 'startOrder', id: 'o12', day: today }), 'o12'))).toBe('todo')
    expect(phaseOf(base, order(run(base, elena, { do: 'holdOrder', id: 'o4' }), 'o4'))).toBe('quote')
    expect(problem(base, elena, { do: 'holdOrder', id: 'o1' })).toBe('locked')
  })
  it('withdraws the open estimate when the job is cancelled, and waits again when it comes back', () => {
    const s = run(base, elena, { do: 'cancelOrder', id: 'o11' })
    expect(s.estimates.find((e) => e.id === 'e2')).toMatchObject({ answer: 'withdrawn', answered: today })
    const back = run(s, elena, { do: 'reopenOrder', id: 'o11' })
    expect(phaseOf(back, order(back, 'o11'))).toBe('quote')
  })
  it('knows what is left to bill of the approved price', () => {
    expect(leftToBill(base, 'o3')).toBe(3150)
    const s = run(base, elena, { do: 'saveDraft', id: 'd', invoice: { job: 'o3', what: 'Depósito', amount: 1000.1, taxRate: null } })
    expect(leftToBill(s, 'o3')).toBe(3150)
    expect(leftToBill(run(s, elena, { do: 'sendInvoice', id: 'd', day: today }), 'o3')).toBe(2149.9)
    expect(leftToBill(base, 'o1')).toBeNull()
  })
})
