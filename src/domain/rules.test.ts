import { describe, expect, it } from 'vitest'
import { act, changes, crewChange, CREW_ACTIONS, type Action, type CrewChange } from './actions.ts'
import { jobsOf, moneyNow, needsOf, unreported, visitsNow } from './attention.ts'
import { ALLOWED, finishFile, guessFolder, MAX_COMPANY, MAX_FILE, mayAdd, maySee, privateByDefault, startFile, startsPrivate, typeOf } from './files.ts'
import { approvedOf, balanceOf, billingOf, leftToBill, invoiceState, nextNumber, toBill, totalOf } from './money.ts'
import { forOwner, notesOf } from './notes.ts'
import { examples, seed } from './seed.ts'
import { finishEstimate, finishInvoice } from './test-paper.ts'
import { dayOf, nowFor } from './time.ts'
import { DEFAULTS, FOLDERS, ZONES, type Event, type File, type State } from './types.ts'
import { viewFor } from './view.ts'
import { byNeed, daysPast, lateBy, phaseOf, tasksFor } from './work.ts'

const today = '2026-06-15'
const now = { today, at: '2026-06-15T16:00:00.000Z' }
const base = seed(today)
const person = (id: string) => base.people.find((p) => p.id === id)!
const [elena, marta, ivan] = ['elena', 'marta', 'ivan'].map(person)
/** An action, or one that reads what is there now, as a form does when it opens. */
type Step = Action | ((s: State) => Action)
const run = (s: State, who: typeof elena, ...actions: Step[]) => actions.reduce((state, a) => {
  const r = act(state, who, typeof a === 'function' ? a(state) : a, now)
  if (!r.ok) throw new Error(r.problem)
  return r.state
}, s)
const problem = (s: State, who: typeof elena, a: Step) => { const r = act(s, who, typeof a === 'function' ? a(s) : a, now); return r.ok ? null : r.problem }
const order = (s: State, id: string) => s.orders.find((o) => o.id === id)!
/** Finish a saved draft with what it shows. */
const bill = (id: string) => finishInvoice(id, today), send = (id: string) => finishEstimate(id, today)

describe('what the crew sees', () => {
  const view = viewFor(base, marta)
  it('has no prices, notes, invoices or payments anywhere in it', () => {
    const marked: State = {
      ...base,
      orders: base.orders.map((o) => ({ ...o, limit: 987654, note: 'SECRETO', settled: '1987-06-05' })),
      invoices: base.invoices.map((i) => ({ ...i, what: 'SECRETO', amount: 987654 })),
      estimates: base.estimates.map((e) => ({ ...e, what: 'SECRETO', amount: 987654, who: 'SECRETO' })),
      payments: base.payments.map((p) => ({ ...p, how: 'SECRETO', amount: 987654 })),
      settings: [{ ...base.settings[0], contact: 'SECRETO', state: 'SECRETO', taxName: 'SECRETO', taxRate: 987654 }],
      notes: base.notes.map((n) => (n.private ? { ...n, text: 'SECRETO' } : n)),
      files: base.files.map((f) => (f.private || !f.job ? { ...f, name: 'SECRETO' } : f)),
    }
    const text = JSON.stringify(viewFor(marked, marta))
    expect(text).not.toMatch(/SECRETO|987654|1987-06-05|settled|limit|note\b|estimate|invoice|payment|taxRate|taxName|@example/)
    expect(viewFor(marked, marta).owner).toBeNull()
  })
  it('has only her own jobs and their places', () => {
    expect(view.orders.map((o) => o.id)).toEqual(['o1', 'o3', 'o11', 'o6', 'o8'])
    expect(view.places.map((p) => p.id)).toEqual(['faro', 'norte', 'brisa', 'colmena'])
    expect(view.visits.every((v) => view.orders.some((o) => o.id === v.job))).toBe(true)
  })
  it('has the whole address of a place, and the zone for its hours', () => {
    expect(view.places[1]).toEqual({ id: 'norte', name: 'Example Pharmacy', town: 'Overland Park', state: 'KS', zip: '66210', address: '220 Sample Ave', contact: 'Luis', phone: '913-555-0126', active: true })
    expect(view.zone).toBe('America/Chicago')
  })
  it('gives the owner everything', () => {
    const alone = { ...base, tasks: base.tasks.filter((t) => t.job) }
    expect(viewFor(alone, elena).owner).toBe(alone)
    expect(viewFor(base, elena).owner).toBe(base)
  })
})

describe('what the crew can do', () => {
  it('is refused every owner action', () => {
    const names: Action['do'][] = ['addOrder', 'editOrder', 'setDue', 'saveTodo', 'cancelOrder', 'settleOrder', 'addTask', 'editTask', 'removeTask', 'editFile', 'planVisit', 'removeVisit', 'startOrder', 'holdOrder', 'saveEstimate', 'dropEstimate', 'sendEstimate', 'answerEstimate', 'undoAnswer', 'saveDraft', 'dropDraft', 'sendInvoice', 'voidInvoice', 'addPayment', 'removePayment', 'savePerson', 'savePlace', 'saveSettings']
    expect(names.some((n) => CREW_ACTIONS.includes(n))).toBe(false)
    for (const name of names) expect(problem(base, marta, { do: name } as Action)).toBe('notAllowed')
  })
  it('cannot touch a job of somebody else', () => {
    expect(problem(base, marta, { do: 'setTask', id: 'o2-t1', done: true })).toBe('gone')
    expect(problem(base, marta, { do: 'moveOrder', id: 'o2', to: 'review', day: today })).toBe('gone')
    expect(problem(base, marta, { do: 'reportVisit', id: 'x', job: 'o2', day: today, people: ['marta'], report: 'x', tasks: [] })).toBe('gone')
  })
  it('cannot take a visit of another job, or rewrite a report of somebody else', () => {
    expect(problem(base, marta, { do: 'reportVisit', id: 'v4', job: 'o1', day: today, people: ['marta'], report: 'x', tasks: [] })).toBe('gone')
    expect(problem(base, ivan, { do: 'reportVisit', id: 'v1', job: 'o1', day: today, people: ['ivan'], report: 'x', tasks: [] })).toBe('notAllowed')
  })
  it('can name a colleague who went and was taken off the crew before the report was saved', () => {
    const s = run(base, elena, { do: 'editOrder', id: 'o1', set: { crew: ['marta', 'ivan'] } }, { do: 'planVisit', id: 'pv', visit: { job: 'o1', day: today, time: null, people: null, plan: '' } }, { do: 'editOrder', id: 'o1', set: { crew: ['marta', 'noel'] } })
    const went = run(s, marta, { do: 'reportVisit', id: 'pv', job: 'o1', day: today, people: ['marta', 'ivan'], report: 'x', tasks: [] })
    expect(went.visits.find((v) => v.id === 'pv')!.people).toEqual(['marta', 'ivan'])
    expect(problem(s, marta, { do: 'reportVisit', id: 'pv', job: 'o1', day: today, people: ['nobody'], report: 'x', tasks: [] })).toBe('missing')
  })
  it('cannot change a closed job', () => expect(problem(base, marta, { do: 'setTask', id: 'o8-t0', done: false })).toBe('locked'))
  it('writes a visit, finishes tasks of that job only and asks for the review', () => {
    const s = run(base, marta, { do: 'reportVisit', id: 'v3', job: 'o1', day: today, people: ['marta', 'ivan'], report: 'Listo', tasks: ['o1-t3', 'o2-t1'] }, { do: 'moveOrder', id: 'o1', to: 'review', day: today })
    expect(s.visits.find((v) => v.id === 'v3')).toMatchObject({ report: 'Listo', by: 'marta', time: '18:30' })
    expect(s.tasks.find((t) => t.id === 'o1-t3')).toMatchObject({ done: today, doneBy: 'marta' })
    expect(s.tasks.find((t) => t.id === 'o2-t1')!.done).toBeNull()
    expect(phaseOf(order(s, 'o1'))).toBe('review')
  })
})

describe('the work', () => {
  it('starts with the first finished task or visit', () => {
    expect(phaseOf(order(base, 'o4'))).toBe('todo')
    const s = run(base, ivan, { do: 'setTask', id: 'o4-t0', done: true })
    expect(phaseOf(order(s, 'o4'))).toBe('working')
  })
  it('counts the days after the due date, and stops when closed', () => {
    const late = (o: Partial<State['orders'][number]>, day = today) => daysPast({ ...order(base, 'o4'), ...o }, day)
    expect(lateBy(base, order(base, 'o1'), today)).toBe(7)
    expect([late({ due: today }), late({ due: '2026-06-14' }), late({ due: null })]).toEqual([0, 1, 0])
    expect(lateBy(base, order(base, 'o7'), '2027-01-01')).toBe(0)
    expect(late({ stage: 'done', due: '2026-06-01', closed: '2026-06-03' }, '2027-01-01')).toBe(2)
    // The days when clocks change have 23 and 25 hours.
    expect([late({ due: '2026-03-07' }, '2026-03-09'), late({ due: '2026-10-31' }, '2026-11-02')]).toEqual([2, 2])
  })
  it('saves a new order once and refuses a repeated number', () => {
    const fields = { number: 'B-1', place: 'faro', title: 'Prueba', about: '', issued: today, due: null, crew: [], urgent: false, limit: null, note: '', quote: false }
    const add: Action = { do: 'addOrder', id: 'n1', order: fields, tasks: [{ id: 't1', what: 'Una' }] }
    const s = run(base, elena, add, add)
    expect(s.orders.length).toBe(base.orders.length + 1)
    expect(s.tasks.length).toBe(base.tasks.length + 1)
    expect(problem(s, elena, { ...add, id: 'n2', order: { ...fields, number: ' b-1 ' } })).toBe('sameNumber')
    // Two customers may use the same number, and a job may have none.
    const other = run(s, elena, { ...add, id: 'n2', tasks: [], order: { ...fields, place: 'norte' } })
    expect(problem(other, elena, { do: 'editOrder', id: 'n2', set: { place: 'faro' } })).toBe('sameNumber')
    expect(run(s, elena, ...['n3', 'n4'].map((id): Action => ({ ...add, id, tasks: [], order: { ...fields, number: '' } }))).orders.length).toBe(s.orders.length + 2)
  })
  it('keeps two edits of different fields', () => {
    const s = run(base, elena, { do: 'editOrder', id: 'o4', set: { title: 'Nuevo' } }, { do: 'editOrder', id: 'o4', set: { crew: ['noel'] } })
    expect(order(s, 'o4')).toMatchObject({ title: 'Nuevo', crew: ['noel'] })
  })
})

describe('two people with the same form open', () => {
  const at = <T extends { id: string }>(rows: T[], id: string) => rows.find((r) => r.id === id)!
  const faro = at(base.places, 'faro'), dana = person('dana')
  it('sends only what changed, and again what it sent before', () => {
    const opened = { a: 1, b: 2, c: 3 }, sent: Partial<typeof opened>[] = []
    expect(changes(opened, sent, { ...opened })).toBeNull()
    expect(changes(opened, sent, { ...opened, b: 5 })).toEqual({ set: { b: 5 }, from: [{ b: 2 }, { b: 5 }] })
    // The first answer got lost. Typed back, the field still travels, because the other value can be saved now.
    expect(changes(opened, sent, { ...opened, c: 9 })).toEqual({ set: { b: 2, c: 9 }, from: [{ b: 2, c: 3 }, { b: 5 }, { b: 2, c: 9 }] })
    expect(changes(undefined, [], opened)).toEqual({ set: opened, from: [opened] })
  })
  it('keeps the new phone of a customer when somebody else saves the contact', () => {
    const s = run(base, elena, { do: 'savePlace', id: 'faro', place: { phone: '816-555-0199' }, from: [{ phone: faro.phone }] })
    expect(at(run(s, dana, { do: 'savePlace', id: 'faro', place: { contact: 'Zoe' }, from: [{ contact: faro.contact }] }).places, 'faro')).toEqual({ ...faro, phone: '816-555-0199', contact: 'Zoe' })
    // The same field is a question for a person.
    const late: Action = { do: 'savePlace', id: 'faro', place: { phone: '816-555-0111', contact: 'Zoe' }, from: [{ phone: faro.phone, contact: faro.contact }] }
    expect(problem(s, dana, late)).toBe('changed')
    expect(at(run(s, dana, { ...late, from: [...late.from!, { phone: '816-555-0199' }] } as Action).places, 'faro')).toMatchObject({ phone: '816-555-0111', contact: 'Zoe' })
    // Sent twice it is still one change, and a page from before this sends everything.
    expect(run(run(base, dana, late), dana, late).places).toEqual(run(base, dana, late).places)
    const { id: _, ...whole } = faro
    expect(at(run(s, dana, { do: 'savePlace', id: 'faro', place: whole }).places, 'faro')).toEqual(faro)
    expect(problem(base, elena, { do: 'savePlace', id: 'new', place: { phone: '1' }, from: [] })).toBe('missing')
  })
  it('keeps the new email and role of a person when somebody else saves the name, with every rule', () => {
    const marta = person('marta'), zoe = { ...elena, id: 'zoe', name: 'Zoe', email: 'zoe@example.com' }, two = { ...base, people: [...base.people, zoe] }
    const s = run(two, elena, { do: 'savePerson', id: 'marta', person: { email: 'new@example.com', role: 'manager' }, from: [{ email: marta.email, role: 'crew' }] })
    const next = run(s, zoe, { do: 'savePerson', id: 'marta', person: { name: 'Marta R.' }, from: [{ name: marta.name }] })
    expect(at(next.people, 'marta')).toEqual({ ...marta, name: 'Marta R.', email: 'new@example.com', role: 'manager' })
    expect(problem(s, zoe, { do: 'savePerson', id: 'marta', person: { role: 'owner' }, from: [{ role: 'crew' }] })).toBe('changed')
    expect(problem(base, elena, { do: 'savePerson', id: 'marta', person: { email: elena.email }, from: [{ email: marta.email }] })).toBe('sameEmail')
    expect(problem(two, elena, { do: 'savePerson', id: 'elena', person: { role: 'crew' }, from: [{ role: 'owner' }] })).toBe('ownAccess')
    const last = { ...base, people: base.people.map((p) => (p.id === 'marta' ? { ...p, role: 'owner' as const, email: null } : p)) }
    expect(problem(last, { ...marta, role: 'owner' }, { do: 'savePerson', id: 'elena', person: { active: false }, from: [{ active: true }] })).toBe('lastOwner')
    expect(problem(base, dana, { do: 'savePerson', id: 'marta', person: { name: 'x' }, from: [] })).toBe('notAllowed')
    expect(problem(base, elena, { do: 'savePerson', id: 'new', person: { name: 'x' }, from: [] })).toBe('missing')
  })
  it('keeps the new tax and phone of the business when somebody else saves its name', () => {
    const old = base.settings[0], s = run(base, elena, { do: 'saveSettings', taxRate: 9.5, phone: '816-555-0199', from: [{ taxRate: old.taxRate, phone: old.phone }] })
    expect(run(s, elena, { do: 'saveSettings', company: 'Other', from: [{ company: old.company }] }).settings).toEqual([{ ...old, taxRate: 9.5, phone: '816-555-0199', company: 'Other' }])
    expect(problem(s, elena, { do: 'saveSettings', taxRate: 5, from: [{ taxRate: old.taxRate }] })).toBe('changed')
  })
  it('keeps whoever somebody else added to a crew, and takes off only who was taken off', () => {
    const was = order(base, 'o2').crew, s = run(base, elena, { do: 'editOrder', id: 'o2', set: {}, crew: { add: ['noel'], remove: [] } })
    expect(order(run(s, dana, { do: 'editOrder', id: 'o2', set: {}, crew: { add: ['marta'], remove: was } }), 'o2').crew).toEqual(['noel', 'marta'])
    expect(problem(base, dana, { do: 'editOrder', id: 'o2', set: {}, crew: { add: ['nobody'], remove: [] } })).toBe('missing')
    // After a lost answer the form can take back what it sent.
    const sent: CrewChange[] = []
    expect([crewChange(['a'], ['a', 'b'], sent), crewChange(['a'], ['a'], sent), crewChange(['a'], ['a'])]).toEqual([{ add: ['b'], remove: [] }, { add: [], remove: ['b'] }, null])
  })
  it('refuses the same words of a job that somebody else changed, and never tells a manager about the price', () => {
    const { title, about } = order(base, 'o4'), s = run(base, elena, { do: 'editOrder', id: 'o4', set: { title: 'Nuevo' }, from: [{ title }] })
    expect(problem(s, dana, { do: 'editOrder', id: 'o4', set: { title: 'Otro' }, from: [{ title }] })).toBe('changed')
    expect(order(run(s, dana, { do: 'editOrder', id: 'o4', set: { about: 'x' }, from: [{ title, about }] }), 'o4')).toMatchObject({ title: 'Nuevo', about: 'x' })
    for (const limit of [1, order(base, 'o4').limit]) expect(problem(base, dana, { do: 'editOrder', id: 'o4', set: { limit }, from: [{ limit: 1 }] })).toBe('notAllowed')
  })
  it('does not put a job on hold again that somebody else resumed', () => {
    const hold = { why: 'material', note: 'Door', check: '2026-06-18' } as const, s = run(base, elena, { do: 'setHold', id: 'o4', hold })
    const edit: Action = { do: 'setHold', id: 'o4', hold: { ...hold, note: 'Door closer' }, from: [hold] }
    expect(problem(run(s, elena, { do: 'setHold', id: 'o4', hold: null }), dana, edit)).toBe('changed')
    expect(order(run(s, dana, edit, edit), 'o4').hold).toBe('Door closer')
    expect(problem(s, dana, { do: 'setHold', id: 'o4', hold: { ...hold, why: 'permit' }, from: [null] })).toBe('changed')
  })
})

describe('an undo', () => {
  it('moves a job back only from where the move left it', () => {
    const done = run(base, elena, { do: 'moveOrder', id: 'o6', to: 'done', day: today }), undo: Action = { do: 'moveOrder', id: 'o6', to: 'review', day: today, from: 'done' }
    expect(phaseOf(order(run(done, elena, undo), 'o6'))).toBe('review')
    const moved = run(done, person('dana'), { do: 'moveOrder', id: 'o6', to: 'todo', day: today })
    expect(problem(moved, elena, undo)).toBe('changed')
    // Also when somebody else already moved it to that same place, so what comes after it does not run.
    expect(problem(run(done, person('dana'), { do: 'moveOrder', id: 'o6', to: 'review', day: today }), elena, undo)).toBe('changed')
  })
  it('removes a new visit or to-do only while it is as this person made it', () => {
    const at = { day: '2026-06-20', time: '09:00', plan: '', minutes: null }, plan = (visit: object): Action => ({ do: 'planVisit', id: 'n', visit: { job: 'o4', people: null, ...at, ...visit } })
    const made = run(base, elena, plan({})), undo: Action = { do: 'removeVisit', id: 'n', from: [at] }
    expect(run(made, elena, undo).visits).toEqual(base.visits)
    expect(problem(run(made, elena, plan({ time: '11:00' })), elena, undo)).toBe('changed')
    expect(problem(run(run(base, elena, plan({ day: today })), ivan, { do: 'reportVisit', id: 'n', job: 'o4', day: today, people: ['ivan'], report: 'x', tasks: [] }), elena, { ...undo, from: [{ ...at, day: today }] } as Action)).toBe('changed')
    const todo = { what: 'Call', who: 'dana', due: null }, asked = run(base, elena, { do: 'saveTodo', id: 't', todo }), back: Action = { do: 'removeTask', id: 't', from: [todo] }
    expect(run(asked, elena, back).tasks).toEqual(base.tasks)
    expect(problem(run(asked, elena, { do: 'saveTodo', id: 't', todo: { ...todo, what: 'Call Luis' } }), elena, back)).toBe('changed')
    expect(problem(run(asked, person('dana'), { do: 'setTask', id: 't', done: true }), elena, back)).toBe('changed')
  })
})

describe('the day of a company', () => {
  const day = (at: string) => ZONES.map((z) => dayOf(Date.parse(at), z).slice(8)).join(' ')
  it('changes at midnight in each zone, in summer and in winter', () => {
    // New York, Chicago, Denver, Phoenix, Los Angeles, Anchorage, Honolulu, Puerto Rico.
    expect(day('2026-06-15T03:59:59Z')).toBe('14 14 14 14 14 14 14 14')
    expect(day('2026-06-15T04:00:00Z')).toBe('15 14 14 14 14 14 14 15')
    expect(day('2026-06-15T06:30:00Z')).toBe('15 15 15 14 14 14 14 15')
    expect(day('2026-06-15T09:59:59Z')).toBe('15 15 15 15 15 15 14 15')
    expect(day('2026-12-15T04:30:00Z')).toBe('14 14 14 14 14 14 14 15')
  })
  it('gives two companies their own day at the same moment', () => {
    const at = Date.parse('2026-06-15T05:30:00Z'), { main, other } = examples(at)
    expect([nowFor(main, at), nowFor(other, at)]).toEqual([{ today: '2026-06-15', at: '2026-06-15T05:30:00.000Z' }, { today: '2026-06-14', at: '2026-06-15T05:30:00.000Z' }])
    expect([main, other].map((s) => s.tasks.find((t) => t.due && t.who === 'marta')!.due)).toEqual(['2026-06-15', '2026-06-14'])
  })
  it('is the one in New York before anybody chooses', () => {
    expect(nowFor({ settings: [] }, Date.parse('2026-06-15T04:00:00Z')).today).toBe('2026-06-15')
    expect(viewFor({ ...base, settings: [] }, elena).zone).toBe('America/New_York')
  })
  it('keeps every setting that the owner saves', () => {
    const set = { ...DEFAULTS, company: 'Otra', zone: 'America/Puerto_Rico', state: 'PR', taxName: 'IVU', taxRate: 11.5 } as const
    expect(run(base, elena, { do: 'saveSettings', ...set }).settings).toEqual([{ id: 'main', ...set }])
  })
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
    const s = run(base, elena, bill('i4'), bill('i4'))
    expect(inv(s, 'i4')).toMatchObject({ number: '2026-014', sent: today, due: '2026-07-15' })
    expect(problem(s, elena, { do: 'saveDraft', id: 'i4', invoice: { job: 'o6', what: '', amount: 1, taxRate: null } })).toBe('locked')
  })
  it('never reuses the number of a voided invoice', () => {
    const s = run(base, elena, bill('i4'), { do: 'voidInvoice', id: 'i4' })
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
  it('counts a payment once when it is sent again, and never changes it by itself', () => {
    const pay = (amount: number): Action => ({ do: 'addPayment', id: 'x', payment: { invoice: 'i3', day: today, amount, how: '' } })
    const s = run(base, elena, pay(1000), pay(1000))
    expect(s.payments.filter((p) => p.id === 'x')).toMatchObject([{ amount: 1000 }])
    // Somebody may have corrected it since then, so another amount with the same id is not saved.
    expect(problem(s, elena, pay(1300))).toBe('changed')
  })
  it('will not void a paid invoice, or cancel a job with money pending', () => {
    expect(problem(base, elena, { do: 'voidInvoice', id: 'i3' })).toBe('locked')
    expect(problem(base, elena, { do: 'cancelOrder', id: 'o9' })).toBe('locked')
  })
  it('lets each person sign out their own phones, and an owner those of anybody here', () => {
    const [dana, noel] = [person('dana'), person('noel')], out = (id: string): Action => ({ do: 'signOutPhones', id })
    for (const me of [elena, dana, marta]) expect(run(base, me, out(me.id))).toEqual(base)
    for (const [me, id] of [[dana, 'marta'], [dana, 'elena'], [marta, 'dana'], [marta, 'nobody']] as const) expect(problem(base, me, out(id))).toBe('notAllowed')
    // Somebody without an email gets the same answer.
    for (const id of ['dana', noel.id]) expect(run(base, elena, out(id))).toEqual(base)
    expect(problem(base, elena, out('nobody'))).toBe('gone')
  })
  it('always keeps one owner who can sign in', () =>
    expect(problem({ ...base, people: base.people.map((p) => (p.id === 'marta' ? { ...p, role: 'owner' as const, email: null } : p)) }, { ...marta, role: 'owner' }, { do: 'savePerson', id: 'elena', person: { ...elena, active: false } })).toBe('lastOwner'))
  it('lets nobody change their own email or access, only their name', () => {
    const me = (change: Partial<typeof elena>): Action => ({ do: 'savePerson', id: 'elena', person: { ...elena, ...change } })
    for (const change of [{ email: 'elenna@example.com' }, { email: null }, { role: 'crew' as const }, { active: false }]) expect(problem(base, elena, me(change))).toBe('ownAccess')
    const s = run(base, elena, me({ name: 'Elena R.', email: ` ${elena.email!.toUpperCase()} ` }))
    expect(s.people.find((p) => p.id === 'elena')).toEqual({ ...elena, name: 'Elena R.' })
  })
  it('lets a manager change nobody, also not their own access', () => {
    const dana = person('dana')
    for (const change of [{}, { name: 'Dana R.' }, { role: 'owner' as const }, { email: 'other@example.com' }]) expect(problem(base, dana, { do: 'savePerson', id: 'dana', person: { ...dana, ...change } })).toBe('notAllowed')
    // An owner gives and takes that role.
    expect(run(base, elena, { do: 'savePerson', id: 'dana', person: { ...dana, role: 'crew' } }).people.find((p) => p.id === 'dana')!.role).toBe('crew')
  })
  describe('a finished job with an approved price', () => {
    const paid = (id: string, amount: number): Step[] => [{ do: 'saveDraft', id, invoice: { job: 'o3', what: 'x', amount, taxRate: null } }, bill(id), { do: 'addPayment', id: `${id}p`, payment: { invoice: id, day: today, amount, how: '' } }]
    const done = run(base, elena, ...paid('d', 1000), { do: 'moveOrder', id: 'o3', to: 'done', day: today })
    const waits = (s: State) => jobsOf(viewFor(s, elena), today, 'invoice').includes('o3')
    const settle = (settled: boolean): Action => ({ do: 'settleOrder', id: 'o3', settled })
    it('keeps the rest to bill after a paid deposit', () => {
      expect(billingOf(run(base, elena, ...paid('d', 1000)), order(base, 'o3'), today)).toBe('paid')
      expect(billingOf(done, order(done, 'o3'), today)).toBe('toBill')
      expect(waits(done)).toBe(true)
      expect(moneyNow(done, today).toBill).toBe(moneyNow(base, today).toBill + 1)
      const all = run(done, elena, ...paid('e', 2150))
      expect(billingOf(all, order(all, 'o3'), today)).toBe('paid')
      expect(waits(all)).toBe(false)
    })
    it('counts it also while the deposit is not paid', () => {
      const s = run(done, elena, { do: 'removePayment', id: 'dp' })
      expect(billingOf(s, order(s, 'o3'), today)).toBe('owed')
      expect(waits(s)).toBe(true)
    })
    it('stops when the owner says that nothing is left, until there is something to bill again', () => {
      const s = run(done, elena, settle(true))
      expect(order(s, 'o3').settled).toBe(today)
      expect([billingOf(s, order(s, 'o3'), today), waits(s)]).toEqual(['paid', false])
      expect(run(s, elena, settle(true))).toEqual(s)
      expect(waits(run(s, elena, settle(false)))).toBe(true)
      expect(order(run(s, elena, { do: 'moveOrder', id: 'o3', to: 'working', day: today }), 'o3').settled).toBeNull()
      expect(waits(run(s, elena, { do: 'removePayment', id: 'dp' }, { do: 'voidInvoice', id: 'd' }))).toBe(true)
      expect(order(run(s, elena, { do: 'saveDraft', id: 'e', invoice: { job: 'o3', what: 'x', amount: 5, taxRate: null } }), 'o3').settled).toBeNull()
      const more = run(base, elena, { do: 'saveEstimate', id: 'q', estimate: { job: 'o3', what: 'x', amount: 500, taxRate: null, replaces: [] } }, send('q'), ...paid('d', 3150), { do: 'moveOrder', id: 'o3', to: 'done', day: today }, settle(true))
      const answer = (yes: 'approved' | 'declined') => run(more, elena, { do: 'answerEstimate', id: 'q', answer: yes, day: today, who: '' })
      expect([waits(answer('approved')), waits(answer('declined'))]).toEqual([true, false])
    })
    it('is only between the owners: a manager never receives it and never sends it', () => {
      const dana = person('dana'), s = run(done, elena, settle(true))
      expect(JSON.stringify(viewFor(s, dana))).not.toContain('settled')
      expect([true, false].map((on) => problem(s, dana, settle(on)))).toEqual(['notAllowed', 'notAllowed'])
      expect(jobsOf(viewFor(done, dana), today, 'invoice')).toEqual([])
      // The work goes on again, so there may be more to bill.
      expect(order(run(s, dana, { do: 'moveOrder', id: 'o3', to: 'working', day: today }), 'o3').settled).toBeNull()
    })
    it('works for a job without any price, and only once it is done', () => {
      expect(toBill(base, order(base, 'o7'))).toBe(true)
      const s = run(base, elena, { do: 'settleOrder', id: 'o7', settled: true })
      expect(billingOf(s, order(s, 'o7'), today)).toBe('none')
      expect(problem(base, elena, { do: 'settleOrder', id: 'o1', settled: true })).toBe('locked')
      // An old Undo, after the job opened again, has nothing to take back.
      expect(run(base, elena, { do: 'settleOrder', id: 'o1', settled: false })).toEqual(base)
    })
    it('keeps an invoice without its number in view, also when the whole price is billed', () => {
      const s = run(base, elena, ...paid('d', 3150), { do: 'moveOrder', id: 'o3', to: 'done', day: today })
      expect(waits(s)).toBe(false)
      const more = run(s, elena, { do: 'saveDraft', id: 'e', invoice: { job: 'o3', what: 'x', amount: 75, taxRate: null } })
      expect([waits(more), billingOf(more, order(more, 'o3'), today)]).toEqual([true, 'toBill'])
    })
  })
})

describe('what waits for the owner', () => {
  const found = (s: State) => needsOf(viewFor(s, elena), today).map((n) => `${n.why} ${n.job}`)
  it('lists each reason in its order, and nothing that is settled or has a date', () => {
    expect(found(base)).toEqual(['clash o4', 'lateInvoices o8', 'review o6', 'hold o2', 'estimate o12', 'answer o11', 'invoice o7'])
  })
  it('leaves an estimate to the customer for three days', () => {
    // They count from the day somebody shared it.
    const sent = (day: string) => found({ ...base, links: base.links.map((l) => (l.estimate === 'e2' ? { ...l, shared: `${day}T16:00:00.000Z` } : l)) })
    expect(sent('2026-06-13')).not.toContain('answer o11')
    expect(sent('2026-06-12')).toContain('answer o11')
  })
  it('asks for a visit when a job has crew and no day', () => {
    const none = { ...base, visits: base.visits.filter((v) => v.job !== 'o4') }
    const quiet = { ...none, tasks: none.tasks.filter((t) => t.job !== 'o4') }
    expect(found(quiet)).toContain('plan o4')
    expect(found(run(quiet, elena, { do: 'setHold', id: 'o4', hold: { why: 'material', note: '', check: '2026-06-18' } }))).not.toContain('plan o4')
    expect(found(run(quiet, elena, { do: 'planVisit', id: 'x', visit: { job: 'o4', day: '2026-06-20', time: null, people: ['ivan'], plan: '' } }))).not.toContain('plan o4')
    // It has a visit from before the approval, and that one was only to look.
    const approved = run(base, elena, { do: 'answerEstimate', id: 'e2', answer: 'approved', day: today, who: '', due: null })
    expect(found(approved)).toContain('plan o11')
  })
  it('forgets the planned visits of a cancelled job, and keeps the reported ones', () => {
    const s = run(base, elena, { do: 'cancelOrder', id: 'o4' }, { do: 'cancelOrder', id: 'o2' })
    const left = visitsNow(s).map((v) => v.id)
    expect(left).not.toContain('v6')
    expect(left).toContain('v4')
  })
  it('adds up what is owed in cents', () => {
    const m = moneyNow(base, today)
    expect(m).toMatchObject({ late: 1230.5, toBill: 1 })
    expect(m.owed).toBe(1230.5 + 1325.2)
  })
  it('finds a visit nobody reported', () => expect(unreported(base, '2026-06-16').map((v) => v.id)).toEqual(['v3', 'v6']))
})

describe('an estimate before the work', () => {
  const start = (s: State, id: string) => order(s, id).started
  const approve: Action = { do: 'answerEstimate', id: 'e2', answer: 'approved', day: today, who: 'Luis', due: '2026-07-01' }
  const draft = (id: string, job: string, amount = 100): Action => ({ do: 'saveEstimate', id, estimate: { job, what: 'Prueba', amount, taxRate: 11.5 } })

  it('holds the job until the client approves', () => {
    expect(phaseOf(order(base, 'o11'))).toBe('quote')
    expect(lateBy(base, order(base, 'o11'), '2027-01-01')).toBe(0)
    expect(problem(base, marta, { do: 'setTask', id: 'o11-t0', done: true })).toBe('waiting')
    expect(problem(base, marta, { do: 'moveOrder', id: 'o11', to: 'review', day: today })).toBe('waiting')
    expect(problem(base, elena, { do: 'moveOrder', id: 'o11', to: 'done', day: today })).toBe('waiting')
  })
  it('lets the crew visit to look, without finishing tasks', () => {
    const visit = { do: 'reportVisit' as const, id: 'x', job: 'o11', day: today, people: ['marta'], report: 'Medidas' }
    expect(problem(base, marta, { ...visit, tasks: ['o11-t0'] })).toBe('waiting')
    expect(phaseOf(order(run(base, marta, { ...visit, tasks: [] }), 'o11'))).toBe('quote')
  })
  it('starts the job on the day of the approval, with the date agreed then', () => {
    const s = run(base, elena, approve, approve)
    expect(start(s, 'o11')).toBe(today)
    expect(phaseOf(order(s, 'o11'))).toBe('todo')
    expect(order(s, 'o11')).toMatchObject({ due: '2026-07-01', first: '2026-07-01' })
    expect(approvedOf(s, 'o11')).toBe(2480)
  })
  it('keeps waiting after a no, and takes another estimate', () => {
    const s = run(base, elena, { ...approve, answer: 'declined' })
    expect(needsOf(viewFor(s, elena), today)).toContainEqual({ why: 'declined', key: 'declined o11', job: 'o11', estimate: 'e2', number: 'E2026-002', by: '2026-07-01' })
    const again = run(s, elena, draft('n1', 'o11'), send('n1'))
    expect(again.estimates.at(-1)).toMatchObject({ number: 'E2026-003', sent: today, answer: null })
  })
  it('never has two estimates waiting for one job, and never changes one that was sent', () => {
    const s = run(base, elena, draft('n1', 'o11'), send('n1'))
    expect(s.estimates.filter((e) => e.job === 'o11').map((e) => [e.id, e.answer])).toEqual([['e2', 'withdrawn'], ['n1', null]])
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
    expect(phaseOf(order(run(base, elena, { do: 'startOrder', id: 'o12', day: today }), 'o12'))).toBe('todo')
    expect(phaseOf(order(run(base, elena, { do: 'holdOrder', id: 'o4' }), 'o4'))).toBe('quote')
    expect(problem(base, elena, { do: 'holdOrder', id: 'o1' })).toBe('locked')
  })
  it('withdraws the open estimate when the job is cancelled, and waits again when it comes back', () => {
    const s = run(base, elena, { do: 'cancelOrder', id: 'o11' })
    expect(s.estimates.find((e) => e.id === 'e2')).toMatchObject({ answer: 'withdrawn', answered: today })
    const back = run(s, elena, { do: 'moveOrder', id: 'o11', to: 'todo', day: today })
    expect(phaseOf(order(back, 'o11'))).toBe('quote')
  })
  it('knows what is left to bill of the approved price', () => {
    expect(leftToBill(base, 'o3')).toBe(3150)
    const s = run(base, elena, { do: 'saveDraft', id: 'd', invoice: { job: 'o3', what: 'Depósito', amount: 1000.1, taxRate: null } })
    expect(leftToBill(s, 'o3')).toBe(3150)
    expect(leftToBill(run(s, elena, bill('d')), 'o3')).toBe(2149.9)
    expect(leftToBill(base, 'o1')).toBeNull()
  })
})

describe('who goes to the planned visits when the crew changes', () => {
  // Written by hand: a visit planned now brings whoever goes into the crew, but an older one can have somebody from outside.
  const planned = (s: State, people: string[], day = today): State => ({ ...s, visits: [...s.visits.filter((v) => v.id !== 'pv'), { id: 'pv', job: 'o1', day, time: null, people, plan: '', report: null, by: null, was: {}, minutes: null, coming: [] }] })
  const visit = (people: string[], day = today) => planned(run(base, elena, { do: 'editOrder', id: 'o1', set: { crew: ['marta', 'ivan'] } }), people, day)
  const after = (s: State, crew: string[]) => run(s, elena, { do: 'editOrder', id: 'o1', set: { crew } }).visits.find((v) => v.id === 'pv')!.people
  it('follows the crew when all of it was going, or when nobody else is left', () => {
    expect(after(visit(['ivan', 'marta']), ['marta', 'noel'])).toEqual(['marta', 'noel'])
    expect(after(visit(['ivan', 'marta', 'elena']), ['marta', 'noel'])).toEqual(['elena', 'marta', 'noel'])
    // Only one was going: the one who replaces them, or else who is left.
    expect(after(visit(['ivan']), ['marta', 'noel'])).toEqual(['noel'])
    expect(after(visit(['ivan', 'elena']), ['marta', 'noel'])).toEqual(['elena', 'noel'])
    expect(after(visit(['ivan']), ['marta'])).toEqual(['marta'])
    expect(after(visit([]), ['noel'])).toEqual(['noel'])
    expect(after(visit(['ivan', 'marta']), [])).toEqual([])
  })
  it('only takes out who left when others still go, and touches nothing else', () => {
    const three = run(base, elena, { do: 'editOrder', id: 'o1', set: { crew: ['marta', 'ivan', 'noel'] } }, { do: 'planVisit', id: 'pv', visit: { job: 'o1', day: today, time: null, people: ['ivan', 'marta'], plan: '' } })
    expect(after(three, ['marta', 'noel'])).toEqual(['marta'])
    // Somebody from outside the crew was going, and now joins it.
    expect(after(planned(run(three, elena, { do: 'editOrder', id: 'o1', set: { crew: ['marta', 'ivan', 'elena'] } }), ['marta', 'ivan', 'noel']), ['marta', 'elena', 'noel'])).toEqual(['noel', 'marta'])
    expect(after(visit(['elena']), ['marta'])).toEqual(['elena'])
    expect(after(visit(['ivan']), ['marta', 'ivan', 'noel'])).toEqual(['ivan'])
    expect(after(visit(['ivan', 'marta'], '2026-06-14'), ['noel'])).toEqual(['ivan', 'marta'])
    const s = visit(['ivan', 'marta']), t = run(s, elena, { do: 'editOrder', id: 'o1', set: { crew: ['noel'] } })
    expect(t.visits.filter((v) => v.id !== 'pv' && (v.job !== 'o1' || v.report !== null))).toEqual(s.visits.filter((v) => v.id !== 'pv' && (v.job !== 'o1' || v.report !== null)))
  })
  it('keeps who goes when only the day or the hour of a visit changes', () => {
    const s = run(visit(['marta', 'ivan']), elena, { do: 'editOrder', id: 'o1', set: { crew: ['noel'] } }, { do: 'planVisit', id: 'pv', visit: { job: 'o1', day: today, time: '09:00', people: null, plan: '' } })
    expect(s.visits.find((v) => v.id === 'pv')).toMatchObject({ people: ['noel'], time: '09:00' })
  })
  it('tells whoever stays that the visit moved, and leaves nothing to see for whoever left', () => {
    const plan = (time: string): Action => ({ do: 'planVisit', id: 'pv', visit: { job: 'o1', day: today, time, people: null, plan: '' } })
    const was = (s: State) => s.visits.find((v) => v.id === 'pv')!.was
    const knew = { day: today, time: null, place: null }
    const s = run(visit(['marta', 'ivan']), elena, plan('09:00'))
    expect(was(s)).toEqual({ marta: knew, ivan: knew })
    const next = run(s, elena, { do: 'editOrder', id: 'o1', set: { crew: ['marta', 'noel'] } })
    expect(next.visits.find((v) => v.id === 'pv')!.people).toEqual(['marta', 'noel'])
    expect(was(next)).toEqual({ marta: knew })
    expect(was(run(next, marta, { do: 'seeVisit', id: 'pv' }))).toEqual({})
  })
  it('does not hide from a manager who changes only the crew what they had not seen of their own visit', () => {
    const dana = person('dana'), s = run(visit(['marta', 'dana']), elena, { do: 'editOrder', id: 'o1', set: { crew: ['marta', 'dana'] } }, { do: 'planVisit', id: 'pv', visit: { job: 'o1', day: today, time: '09:00', people: null, plan: '' } })
    const next = run(s, dana, { do: 'editOrder', id: 'o1', set: { crew: ['dana', 'noel'] } }).visits.find((v) => v.id === 'pv')!
    expect(next).toMatchObject({ people: ['dana', 'noel'], was: { dana: { day: today, time: null, place: null } } })
  })
})

/** What an action wrote in the history. */
const wrote = (before: State, after: State) => after.notes.slice(before.notes.length).map((n) => n.data)
const move = (id: string, to: Extract<Action, { do: 'moveOrder' }>['to'], day = today): Action => ({ do: 'moveOrder', id, to, day })

describe('a report that arrives late or twice', () => {
  const first = (more: object = {}): Action => ({ do: 'reportVisit', id: 'r', job: 'o1', day: today, people: ['marta'], report: 'Grout done', tasks: [], from: null, ...more })
  const visit = (s: State) => s.visits.find((v) => v.id === 'r')!
  it('may be only photos, and knows which ones have to come', () => {
    expect(problem(base, marta, first({ report: '' }))).toBe('missing')
    const s = run(base, marta, first({ report: '', photos: ['f1', 'f2'] }))
    expect(visit(s)).toMatchObject({ report: '', coming: ['f1', 'f2'], by: 'marta' })
    // One arrived. The report again asks only for the other one, and changes nothing.
    const one = { ...s, photos: [{ id: 'f1', visit: 'r' }], visits: s.visits.map((v) => (v.id === 'r' ? { ...v, coming: ['f2'] } : v)) }
    expect(run(one, marta, first({ report: '', photos: ['f1', 'f2'] }))).toEqual(one)
    // The words can go away while a photo stays.
    expect(visit(run(one, marta, first({ report: '', from: '' })))).toMatchObject({ report: '', coming: ['f2'] })
    // Taking out the photo that failed ends the wait. An owner's correction does not.
    expect(visit(run(one, marta, first({ report: '', from: '', photos: [] })))).toMatchObject({ report: '', coming: [] })
    expect(visit(run(one, elena, first({ report: 'Better words', from: '', photos: [] })))).toMatchObject({ coming: ['f2'] })
  })
  it('sends the job to be checked in the same step, once', () => {
    const s = run(base, marta, first({ finished: true, tasks: ['o1-t3'] }))
    expect(phaseOf(order(s, 'o1'))).toBe('review')
    expect(wrote(base, s).map((n) => n!.code)).toEqual(['visit', 'moved'])
    // The work went on again before the same report arrived a second time.
    const back = run(s, elena, move('o1', 'working'))
    expect(run(back, marta, first({ finished: true, tasks: ['o1-t3'] }))).toEqual(back)
    // Before the approval a visit is only to look.
    expect(phaseOf(order(run(base, marta, first({ job: 'o11', finished: true })), 'o11'))).toBe('quote')
  })
  it('never writes over a correction, a task that somebody opened again or a visit that somebody removed', () => {
    const s = run(base, marta, first({ tasks: ['o1-t3'] }))
    const fixed = run(s, marta, first({ report: 'Grout done twice', from: 'Grout done' }), { do: 'setTask', id: 'o1-t3', done: false })
    expect(run(fixed, marta, first({ tasks: ['o1-t3'] }))).toEqual(fixed)
    const gone = { ...s, visits: s.visits.filter((v) => v.id !== 'r') }
    expect(run(gone, marta, first())).toEqual(gone)
    // The correction itself, twice, and one from words that are not there any more.
    expect(run(fixed, marta, first({ report: 'Grout done twice', from: 'Grout done' })).visits).toEqual(fixed.visits)
    expect(problem(fixed, marta, first({ report: 'Other', from: 'Grout done' }))).toBe('changed')
  })
  it('never takes the place of the report of another person', () => {
    const s = run(base, ivan, first({ people: ['ivan'], report: 'Mine' }))
    expect([marta, elena].map((me) => problem(s, me, first()))).toEqual(['changed', 'changed'])
    expect(problem(s, marta, first({ report: 'x', from: 'Mine' }))).toBe('notAllowed')
  })
  it('of a day before the job was closed still arrives, and one of a day after does not', () => {
    const closed = { ...base, orders: base.orders.map((o) => (o.id === 'o1' ? { ...o, stage: 'done' as const, closed: '2026-06-14' } : o)) }
    const s = run(closed, marta, first({ day: '2026-06-14', finished: true }))
    expect([visit(s).report, order(s, 'o1').stage]).toEqual(['Grout done', 'done'])
    expect(problem(closed, marta, first())).toBe('locked')
    expect(problem(s, marta, first({ day: '2026-06-14', report: 'x', from: 'Grout done' }))).toBe('locked')
    // Off the crew, a repeat still answers well, and a new one does not.
    const off = run(s, elena, { do: 'editOrder', id: 'o1', set: { crew: ['ivan'] } })
    expect([problem(off, marta, first({ day: '2026-06-14' })), problem(off, marta, first({ id: 'other', day: '2026-06-14' }))]).toEqual([null, 'gone'])
  })
})

describe('moving a card', () => {
  it('goes to each place and back, and the owner may close and open it again', () => {
    let s = base
    for (const to of ['working', 'review', 'done', 'working', 'todo', 'done', 'todo'] as const) {
      const from = phaseOf(order(s, 'o4'))
      const after = run(s, elena, move('o4', to))
      expect(phaseOf(order(after, 'o4'))).toBe(to)
      expect(wrote(s, after)).toEqual([{ code: 'moved', from, to }])
      expect(order(after, 'o4')).toMatchObject({ closed: to === 'done' ? today : null, begun: to === 'todo' ? null : today })
      s = after
    }
  })
  it('keeps the day the work began when the card goes on', () => expect(order(run(base, elena, move('o1', 'review'), move('o1', 'working')), 'o1').begun).toBe('2026-05-26'))
  it('does nothing, and writes nothing, when the card is already there', () => {
    const s = run(base, marta, move('o1', 'review'))
    expect(run(s, marta, move('o1', 'review'))).toEqual(s)
    expect(run(base, elena, move('o7', 'done')).orders).toEqual(base.orders)
  })
  it('stops the crew at the end, and at a job that is not theirs', () => {
    for (const to of ['todo', 'working', 'review'] as const) expect(problem(base, marta, move('o1', to))).toBeNull()
    expect(problem(base, marta, move('o1', 'done'))).toBe('notAllowed')
    for (const to of ['todo', 'working', 'review'] as const) expect(problem(base, marta, move('o8', to))).toBe('locked')
    for (const to of ['todo', 'working', 'review'] as const) expect(problem(base, marta, move('o2', to))).toBe('gone')
    expect(problem(run(base, elena, { do: 'cancelOrder', id: 'o1' }), marta, move('o1', 'working'))).toBe('gone')
  })
  it('never moves a job without its approval, whoever tries', () => {
    for (const to of ['todo', 'working', 'review', 'done'] as const) expect(problem(base, elena, move('o11', to))).toBe('waiting')
    for (const to of ['todo', 'working', 'review'] as const) expect(problem(base, marta, move('o11', to))).toBe('waiting')
    const cancelled = run(base, elena, { do: 'cancelOrder', id: 'o11' })
    expect(problem(cancelled, elena, move('o11', 'working'))).toBe('waiting')
    expect(wrote(cancelled, run(cancelled, elena, move('o11', 'todo')))).toEqual([{ code: 'moved', from: 'cancelled', to: 'quote' }])
  })
  it('brings a cancelled job back to the start or to work, not to the end', () => {
    const s = run(base, elena, { do: 'cancelOrder', id: 'o4' }, { do: 'cancelOrder', id: 'o4' })
    expect(notesOf(s, 'o4').filter((n) => n.data?.code === 'moved')).toHaveLength(1)
    expect(order(run(s, elena, move('o4', 'working')), 'o4')).toMatchObject({ stage: 'open', closed: null, begun: today })
    expect(problem(s, elena, move('o4', 'done'))).toBe('locked')
  })
  it('refuses tomorrow', () => expect(problem(base, elena, move('o1', 'done', '2026-06-16'))).toBe('future'))
  it('begins by itself with the first finished task or visit, once', () => {
    const tick: Action = { do: 'setTask', id: 'o4-t0', done: true }
    const s = run(base, ivan, tick, tick)
    expect(order(s, 'o4').begun).toBe(today)
    expect(wrote(base, s)).toEqual([{ code: 'task', what: 'Take down old lights', done: true }, { code: 'moved', from: 'todo', to: 'working' }])
    expect(phaseOf(order(run(s, ivan, { do: 'setTask', id: 'o4-t0', done: false }), 'o4'))).toBe('working')
    const visit: Action = { do: 'reportVisit', id: 'v5', job: 'o3', day: '2026-06-14', people: ['marta'], report: 'Lavado', tasks: ['o3-t0'] }
    const v = run(base, marta, visit, visit)
    expect(order(v, 'o3').begun).toBe('2026-06-14')
    expect(wrote(base, v)).toEqual([{ code: 'visit', visit: 'v5', day: '2026-06-14', tasks: ['Wash and scrape the front wall'] }, { code: 'moved', from: 'todo', to: 'working' }])
  })
  it('does not begin with a visit from before the approval, even when it is written later', () =>
    expect(phaseOf(order(run(base, marta, { do: 'reportVisit', id: 'x', job: 'o3', day: '2026-06-08', people: ['marta'], report: 'Medidas', tasks: [] }), 'o3'))).toBe('todo'))
  it('does not begin with a visit reported on the day of the approval but before it, even when somebody corrects it', () => {
    const look: Action = { do: 'reportVisit', id: 'x', job: 'o11', day: today, people: ['marta'], report: 'Medidas', tasks: [] }
    const s = run(run(base, marta, look), elena, { do: 'answerEstimate', id: 'e2', answer: 'approved', day: today, who: 'Luis', due: '2026-07-01' })
    expect(order(s, 'o11')).toMatchObject({ started: today, begun: null })
    // The same report again after a lost answer, and then other words.
    const corrected = run(s, marta, look, { ...look, report: 'Medidas: 14 pies' })
    expect(order(corrected, 'o11').begun).toBeNull()
    expect(phaseOf(order(corrected, 'o11'))).toBe('todo')
    expect(order(run(corrected, marta, { ...look, id: 'y' }), 'o11').begun).toBe(today)
    expect(order(run(corrected, marta, { ...look, tasks: ['o11-t0'] }), 'o11').begun).toBe(today)
  })
  it('says why the work is stopped, until it goes on or ends', () => {
    const hold = { do: 'setHold', id: 'o1', hold: { why: 'material', note: 'Lechada', check: '2026-06-18' } } as const
    const on = { hold: 'Lechada', holdWhy: 'material', holdCheck: '2026-06-18' }, off = { hold: '', holdWhy: null, holdCheck: null }
    const s = run(base, marta, hold, hold)
    expect(order(s, 'o1')).toMatchObject(on)
    expect(wrote(base, s)).toEqual([{ code: 'hold', hold: 'Lechada', why: 'material', check: '2026-06-18' }])
    expect(order(run(s, marta, { ...hold, hold: null }), 'o1')).toMatchObject(off)
    expect(order(run(s, elena, move('o1', 'review')), 'o1')).toMatchObject(on)
    expect(order(run(s, elena, move('o1', 'done')), 'o1')).toMatchObject(off)
    expect(problem(base, marta, { ...hold, id: 'o2' })).toBe('gone')
    expect(problem(base, elena, { ...hold, id: 'o7' })).toBe('locked')
  })
  it('puts the urgent ones first, then the nearest due date', () =>
    expect(base.orders.filter((o) => o.stage === 'open').sort(byNeed).map((o) => o.id)).toEqual(['o1', 'o5', 'o4', 'o2', 'o11', 'o3', 'o12']))
})

describe('who does each task', () => {
  const edit = (set: Extract<Action, { do: 'editTask' }>['set']): Action => ({ do: 'editTask', id: 'o1-t3', set })
  it('takes somebody of that crew and a date, one at a time', () => {
    const s = run(base, elena, edit({ who: 'ivan' }), edit({ due: '2026-06-20' }), edit({ what: 'Lechada' }))
    expect(s.tasks.find((t) => t.id === 'o1-t3')).toMatchObject({ who: 'ivan', due: '2026-06-20', what: 'Lechada' })
    expect(problem(base, elena, edit({ who: 'noel' }))).toBe('missing')
    expect(run(s, elena, edit({ who: null })).tasks.find((t) => t.id === 'o1-t3')!.who).toBeNull()
  })
  it('lets go of the task of somebody who left the job', () => {
    const s = run(base, elena, { do: 'editOrder', id: 'o1', set: { crew: ['ivan', 'noel'] } })
    expect(s.tasks.find((t) => t.id === 'o1-t3')!.who).toBeNull()
    expect(wrote(base, s)).toEqual([{ code: 'crew', added: ['noel'], removed: ['marta'] }])
    expect(viewFor(s, marta).notes.some((n) => n.job === 'o1')).toBe(false)
    expect(viewFor(s, ivan).people.map((p) => p.id)).toContain('marta')
  })
  it('lists what one person has to do', () => {
    expect(tasksFor(base, 'marta').map((t) => t.id)).toEqual(['o1-t3', 'o3-t0'])
    expect(tasksFor(viewFor(base, ivan), 'ivan').map((t) => t.id)).toEqual(['o4-t0', 'o2-t1', 'd2'])
  })
})

describe('the conversation and the history', () => {
  const say = (id: string, job: string, text = 'Hola', secret = false): Action => ({ do: 'comment', id, job, text, private: secret })
  it('saves a comment once, from the owner and the crew of the job', () => {
    const s = run(run(base, marta, say('c1', 'o1'), say('c1', 'o1')), elena, say('c2', 'o1'))
    expect(notesOf(s, 'o1').slice(-2)).toMatchObject([{ id: 'c1', by: 'marta', at: now.at, kind: 'comment', text: 'Hola', data: null, private: false }, { id: 'c2', by: 'elena' }])
    expect(problem(base, marta, say('c1', 'o2'))).toBe('gone')
    expect(problem(s, ivan, say('c1', 'o1', 'Otra cosa'))).toBe('gone')
  })
  it('keeps the last words when somebody corrects them after a lost answer', () => {
    const s = run(base, marta, say('c1', 'o1', 'Primero'), say('c1', 'o1', 'Corregido'))
    expect(s.notes.filter((n) => n.id === 'c1')).toMatchObject([{ text: 'Corregido', by: 'marta', at: now.at }])
    // The owner had marked it private in the meantime.
    expect(run(base, elena, say('c1', 'o1', 'x'), say('c1', 'o1', 'x', true)).notes.at(-1)).toMatchObject({ private: true })
    expect(problem(base, elena, say(base.notes.find((n) => n.job === 'o1' && n.by === 'elena')!.id, 'o1'))).toBe('gone')
    const add = (what: string): Action => ({ do: 'addTask', id: 't9', job: 'o1', what })
    expect(run(base, elena, add('Una'), add('Otra')).tasks.filter((t) => t.id === 't9')).toMatchObject([{ what: 'Otra' }])
    expect(problem(run(base, elena, add('Una')), elena, { do: 'addTask', id: 't9', job: 'o2', what: 'Una' })).toBe('gone')
  })
  it('keeps a private comment from the crew, who cannot write one', () => {
    const s = run(base, elena, say('c1', 'o1', 'SECRETO', true))
    expect(JSON.stringify(viewFor(s, marta))).not.toMatch(/SECRETO|"c1"/)
    expect(viewFor(s, elena).notes.some((n) => n.id === 'c1')).toBe(true)
    expect(problem(base, marta, say('c1', 'o1', 'x', true))).toBe('notAllowed')
    expect(problem(s, marta, { do: 'removeComment', id: 'c1' })).toBe('gone')
  })
  it('lets the author or the owner remove a comment, and nobody remove the history', () => {
    const s = run(base, marta, say('c1', 'o1'))
    const remove: Action = { do: 'removeComment', id: 'c1' }
    expect(problem(s, ivan, remove)).toBe('notAllowed')
    expect(run(s, marta, remove, remove).notes).toEqual(base.notes)
    expect(run(s, elena, remove).notes).toEqual(base.notes)
    expect(problem(base, elena, { do: 'removeComment', id: base.notes[0].id })).toBe('gone')
  })
  it('writes everything about money for the owner alone', () => {
    const s = run(base, elena,
      { do: 'answerEstimate', id: 'e2', answer: 'approved', day: today, who: 'Luis', due: '2026-07-02' }, { do: 'undoAnswer', id: 'e2' }, { do: 'answerEstimate', id: 'e2', answer: 'declined', day: today, who: 'Luis', due: '2026-07-01' },
      { do: 'saveEstimate', id: 'x', estimate: { job: 'o11', what: 'Otra', amount: 100, taxRate: null } }, send('x'), send('x'),
      bill('i4'), bill('i4'), { do: 'voidInvoice', id: 'i4' }, { do: 'voidInvoice', id: 'i4' },
      { do: 'addPayment', id: 'p', payment: { invoice: 'i2', day: today, amount: 50, how: '' } }, { do: 'removePayment', id: 'p' }, { do: 'removePayment', id: 'p' })
    expect(wrote(base, s)).toEqual([
      { code: 'answer', number: 'E2026-002', answer: 'approved' }, { code: 'moved', from: 'quote', to: 'todo' },
      { code: 'answer', number: 'E2026-002', answer: null }, { code: 'moved', from: 'todo', to: 'quote' },
      { code: 'answer', number: 'E2026-002', answer: 'declined' }, { code: 'estimate', number: 'E2026-003', total: 100 },
      { code: 'invoice', number: '2026-014', total: 898.8, void: false }, { code: 'invoice', number: '2026-014', total: 898.8, void: true },
      { code: 'payment', number: '2026-012', amount: 50, removed: false, payment: 'p' }, { code: 'payment', number: '2026-012', amount: 50, removed: true, payment: 'p' },
    ])
    const codes = viewFor(s, marta).notes.flatMap((n) => (n.data ? [n.data.code] : []))
    expect(new Set(codes)).toEqual(new Set<Event['code']>(['created', 'moved', 'crew', 'hold', 'visit', 'due']))
    // Even a row that somehow lost its mark.
    expect(s.notes.map((n) => ({ ...n, private: false })).filter(forOwner).length).toBe(s.notes.filter((n) => n.data && ['answer', 'estimate', 'invoice', 'payment'].includes(n.data.code)).length)
  })
  it('begins with the order itself', () => {
    const s = run(base, elena, { do: 'addOrder', id: 'n1', order: { number: 'B-1', place: 'faro', title: 'Prueba', about: '', issued: today, due: null, crew: ['marta'], urgent: true, limit: 5, note: '', quote: false }, tasks: [] })
    expect(notesOf(s, 'n1')).toMatchObject([{ by: 'elena', at: now.at, data: { code: 'created' }, private: false }])
  })
})

describe('files', () => {
  const wants = (more: Partial<File> = {}) => ({ id: 'x', job: 'o1' as string | null, folder: 'plans' as const, name: 'Plano.pdf', size: 1000, private: false, ...more })
  const add = (s: State, who: typeof elena, more: Partial<File> = {}) => {
    const r = startFile(s, who, wants(more), now)
    const done = r.ok ? finishFile(r.state, who, more.id ?? 'x', now) : r
    if (!done.ok) throw new Error(done.problem)
    return done.state
  }
  const refused = (who: typeof elena, more: Partial<File>, s = base) => { const r = startFile(s, who, wants(more), now); return r.ok ? null : r.problem }
  const get = (s: State, id = 'x') => s.files.find((f) => f.id === id)!

  it('knows the type by the name, and refuses a page or a program', () => {
    expect(typeOf('Plano de la sala.PDF')).toBe('application/pdf')
    for (const name of ['a.html', 'a.svg', 'a.pdf.html', 'a.exe', 'pdf', '.pdf', 'a.', 'a.constructor']) expect(typeOf(name)).toBeNull()
    expect(Object.values(ALLOWED).some((t) => /html|svg|xml$/.test(t))).toBe(false)
  })
  it('lets the crew add to their own open jobs, never in private', () => {
    for (const folder of FOLDERS) expect(mayAdd(base, marta, { job: 'o1', folder, private: false })).toBe(!privateByDefault(folder))
    expect(mayAdd(base, marta, { job: 'o1', folder: 'plans', private: true })).toBe(false)
    for (const job of ['o2', 'o8', 'nada', null]) expect(mayAdd(base, marta, { job, folder: 'plans', private: false })).toBe(false)
    for (const job of ['o2', 'o8', null]) expect(mayAdd(base, elena, { job, folder: 'contracts', private: true })).toBe(true)
    expect(mayAdd(base, elena, { job: 'nada', folder: 'plans', private: false })).toBe(false)
  })
  it('lets a manager add to any job, also a finished one, but never in private or for the business', () => {
    const dana = person('dana')
    for (const job of ['o1', 'o2', 'o8']) expect(mayAdd(base, dana, { job, folder: 'plans', private: false })).toBe(true)
    for (const file of [{ job: null, folder: 'plans', private: false }, { job: 'o1', folder: 'plans', private: true }, { job: 'o1', folder: 'receipts', private: false }] as const) expect(mayAdd(base, dana, file)).toBe(false)
    expect(viewFor(base, dana).files.map((f) => f.id)).toEqual(['f1', 'f4', 'f5', 'f6'])
  })
  it('guesses the folder by the words, and money counts before the ending', () => {
    const guess = (...names: string[]) => names.map(guessFolder)
    expect(guess('Example Repair Co. Invoice 2026-013.pdf', 'factura_12.pdf', 'TileReceipt.jpg', 'Recibo.HEIC', 'Electric bill.pdf', 'pago final.png')).toEqual(Array(6).fill('receipts'))
    expect(guess('Estimate 4.pdf', 'Estimado.docx', 'Quote door.xlsx', 'Cotización.pdf', 'bid.pdf', 'Price list.csv', 'Contrato firmado.pdf')).toEqual(Array(7).fill('contracts'))
    expect(guess('Building permit.pdf', 'IMG_2041.jpg', 'Kitchen measurements.pdf', 'sala.dwg', 'Forbidden area.png', 'Notes.docx')).toEqual(['permits', 'photos', 'plans', 'plans', 'photos', 'other'])
  })
  it('keeps private what an owner adds about money, or that nobody can tell apart', () => {
    for (const [name, folder] of [['Invoice 13.pdf', 'plans'], ['Receipt.jpg', 'photos'], ['Notes.docx', 'other'], ['a.pdf', 'contracts']] as const) expect(startsPrivate(name, folder)).toBe(true)
    for (const [name, folder] of [['IMG_2041.jpg', 'photos'], ['Plano.pdf', 'plans'], ['Permit.pdf', 'permits']] as const) expect(startsPrivate(name, folder)).toBe(false)
    const s = add(base, elena, { name: 'Receipt.jpg', folder: 'photos' })
    expect(get(s).private).toBe(true)
    expect(JSON.stringify(viewFor(s, marta))).not.toMatch(/Receipt\.jpg/)
    expect(viewFor(run(s, elena, { do: 'editFile', id: 'x', set: { private: false } }), marta).files.some((f) => f.id === 'x')).toBe(true)
    // The crew sees what the crew adds.
    expect(get(add(base, marta, { name: 'Receipt.jpg', folder: 'photos' })).private).toBe(false)
  })
  it('shows a file only when it has arrived, and only to those who may see it', () => {
    const half = startFile(base, marta, wants(), now)
    if (!half.ok) throw new Error()
    expect(viewFor(half.state, elena).files.some((f) => f.id === 'x')).toBe(false)
    expect(wrote(base, half.state)).toEqual([])
    const s = add(base, marta)
    expect(wrote(base, s)).toEqual([{ code: 'file', file: 'x', name: 'Plano.pdf', folder: 'plans', removed: false }])
    for (const [who, sees] of [[elena, true], [marta, true], [ivan, true], [person('noel'), false]] as const) expect(maySee(s, who, get(s))).toBe(sees)
    expect(viewFor(base, marta).files.map((f) => f.id)).toEqual(['f1', 'f4', 'f5', 'f6'])
    // A file of the business never goes to the crew, whatever its mark says.
    expect(maySee(base, marta, { ...base.files.find((f) => !f.job)!, private: false })).toBe(false)
    expect(maySee(run(base, elena, { do: 'editOrder', id: 'o1', set: { crew: ['ivan'] } }), marta, get(base, 'f1'))).toBe(false)
  })
  it('saves it once, and never on top of another', () => {
    const s = add(base, marta)
    expect(add(s, marta)).toBe(s)
    expect(refused(ivan, {}, s)).toBe('gone')
    expect(refused(marta, { job: 'o3' }, s)).toBe('gone')
    expect(finishFile(s, ivan, 'x', now)).toMatchObject({ problem: 'gone' })
    // One that did not arrive can begin again in another folder, and counts once.
    const twice = [wants(), wants({ folder: 'other' })].reduce((state, f) => { const r = startFile(state, marta, f, now); if (!r.ok) throw new Error(r.problem); return r.state }, base)
    expect(twice.files.filter((f) => f.id === 'x')).toMatchObject([{ folder: 'other', ready: false }])
  })
  it('counts the size, one by one and together', () => {
    expect(refused(marta, { size: MAX_FILE })).toBeNull()
    for (const size of [0, MAX_FILE + 1]) expect(refused(marta, { size })).toBe('fileSize')
    const full = { ...base, files: [{ ...base.files[0], size: MAX_COMPANY - 999 }] }
    expect(refused(marta, {}, full)).toBe('full')
    expect(refused(marta, { name: 'x.svg' })).toBe('fileType')
    expect(refused(marta, { folder: 'receipts' })).toBe('notAllowed')
  })
  it('hides a file with its name everywhere, and shows it again', () => {
    const s = add(base, marta, { name: 'SECRETO.pdf' })
    const hidden = run(s, elena, { do: 'editFile', id: 'x', set: { private: true } })
    expect(JSON.stringify(viewFor(hidden, marta))).not.toMatch(/SECRETO/)
    expect(problem(hidden, marta, { do: 'removeFile', id: 'x' })).toBe('gone')
    expect(JSON.stringify(viewFor(run(hidden, elena, { do: 'removeFile', id: 'x' }), marta))).not.toMatch(/SECRETO/)
    expect(viewFor(run(hidden, elena, { do: 'editFile', id: 'x', set: { private: false } }), marta).files).toEqual(viewFor(s, marta).files)
  })
  it('forgets the old name of a file, which can say what only the owners should read', () => {
    let s = run(add(base, elena, { name: 'SECRETO 900.pdf', private: true }), elena, { do: 'editFile', id: 'x', set: { name: 'Plan' } })
    s = run(s, elena, { do: 'editFile', id: 'x', set: { private: false } })
    expect(JSON.stringify(viewFor(s, marta))).toMatch(/Plan\.pdf/)
    expect(JSON.stringify(viewFor(s, marta))).not.toMatch(/SECRETO/)
  })
  it('makes a file private when it goes into a private folder, unless the owner says otherwise', () => {
    const edit = (set: Extract<Action, { do: 'editFile' }>['set']) => get(run(base, elena, { do: 'editFile', id: 'f1', set }), 'f1')
    expect(edit({ folder: 'receipts' })).toMatchObject({ folder: 'receipts', private: true })
    expect(edit({ folder: 'receipts', private: false }).private).toBe(false)
    expect(edit({ folder: 'other' }).private).toBe(false)
  })
  it('keeps the end of the name', () => {
    const named = (name: string) => get(run(base, elena, { do: 'editFile', id: 'f1', set: { name } }), 'f1')
    expect(named('Medidas').name).toBe('Medidas.pdf')
    expect(named('Medidas.PDF').name).toBe('Medidas.PDF')
    expect(named('Medidas.html')).toMatchObject({ name: 'Medidas.html.pdf', type: 'application/pdf' })
  })
  it('lets the crew remove only what they added', () => {
    const remove: Action = { do: 'removeFile', id: 'f1' }
    const s = run(base, marta, remove, remove)
    expect(s.files.some((f) => f.id === 'f1')).toBe(false)
    expect(wrote(base, s)).toEqual([{ code: 'file', file: 'f1', name: 'Kitchen measurements.pdf', folder: 'plans', removed: true }])
    expect(problem(base, ivan, remove)).toBe('notAllowed')
    expect(problem(base, person('noel'), remove)).toBe('gone')
    expect(problem(run(base, elena, move('o1', 'done')), marta, remove)).toBe('locked')
    expect(problem(base, marta, { do: 'removeFile', id: 'f7' })).toBe('gone')
  })
})
