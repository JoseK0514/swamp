import { readdirSync, readFileSync } from 'node:fs'
import { draftToPay, moneyOf } from '../src/domain/money.ts'
import pg from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, inject, it, vi } from 'vitest'
import { MAX, type Action } from '../src/domain/actions.ts'
import { seed, seedOther } from '../src/domain/seed.ts'
import { finishEstimate, finishInvoice } from '../src/domain/test-paper.ts'
import { createWorkApi, type Reply } from './api.ts'
import { createAuth } from './auth.ts'
import { load as loadOf, locked } from './data.ts'
import { createAuthApi } from './site.ts'
import { DEFAULTS } from '../src/domain/types.ts'
import { createPhotoApi } from './photos.ts'
import { fillExample } from './postgres.ts'
import { companyTables, watchedPool } from './test-db.ts'

/** For the test itself. The software gets one that refuses a query without its company. */
const admin = new pg.Pool({ connectionString: inject('url') })
const tables = await companyTables(admin)
const pool = watchedPool(inject('url'), tables)
const load = (db: pg.Pool, company = 'main') => loadOf(db, company)
const site = 'http://localhost:5173'
const now = Date.parse('2026-06-15T16:00:00Z')
const today = '2026-06-15'
/** Stands in for the session: the header says who it is. */
const auth = { site, emailOf: async (h: Headers) => h.get('x-email') }
const removed: string[] = []
const work = createWorkApi(pool, auth, () => now, { remove: async (key) => void removed.push(key) })
const photo = createPhotoApi(pool, auth, () => now)
const dana = 'dana@example.com', elena = 'elena@example.com', marta = 'marta@example.com', ivan = 'ivan@example.com'

const get = (email?: string) => work(new Request(`${site}/api/work`, { headers: email ? { 'x-email': email } : {} }))
const post = (email: string, action: unknown, headers = {}) => work(new Request(`${site}/api/work`, { method: 'POST', headers: { 'x-email': email, 'content-type': 'application/json', ...headers }, body: JSON.stringify(action) }))
const send = async (email: string, action: Action) => (await (await post(email, action)).json()) as Reply

beforeEach(async () => {
  removed.length = 0
  await admin.query('truncate companies, auth_users, auth_links, auth_attempts cascade')
  await fillExample(pool, now)
})
// Whatever a test does in one company, the other one, with the same ids and numbers, stays as it was.
let otherChanges = false
afterEach(async () => {
  if (!otherChanges) expect(await load(pool, 'other')).toEqual(seedOther(today))
  otherChanges = false
})
afterAll(() => Promise.all([pool.end(), admin.end()]))

describe('saving', () => {
  it('gives back exactly what was saved', async () => expect(await load(pool)).toEqual(seed(today)))
  it('keeps both of two changes sent at once, and never repeats an invoice number', async () => {
    for (const id of ['d1', 'd2']) await send(elena, { do: 'saveDraft', id, invoice: { job: 'o7', what: 'Prueba', amount: 10.1, taxRate: 11.5 } })
    // Both forms opened before either one was finished. The second one says that the money changed, and goes again.
    const opened = await load(pool), answers = await Promise.all(['d1', 'd2'].map((id) => send(elena, finishInvoice(id, today)(opened))))
    expect(answers.map((a) => a.problem).sort()).toEqual(['total', undefined])
    const left = answers[0].problem ? 'd1' : 'd2'
    expect((await send(elena, finishInvoice(left, today)(await load(pool)))).problem).toBeUndefined()
    const numbers = (await load(pool)).invoices.filter((i) => i.id.startsWith('d')).map((i) => i.number)
    expect(numbers.sort()).toEqual(['2026-014', '2026-015'])
  })
  it('never writes over a draft that another owner saved in the meantime, also when both send at once', async () => {
    const draft = (what: string) => ({ job: 'o7', kind: 'work' as const, what, amount: 100, taxRate: null }), save = (what: string, was: string[]): Action => ({ do: 'saveDraft', id: 'd1', invoice: draft(what), was: was.length ? was.map(draft) : [null] })
    expect((await send(elena, save('One', []))).problem).toBeUndefined()
    const both = await Promise.all([send(elena, save('Two', ['One'])), send(elena, save('Three', ['One']))])
    expect(both.map((a) => a.problem).sort()).toEqual(['changed', undefined])
    const kept = both[0].problem ? 'Three' : 'Two', other = both[0].problem ? 'Two' : 'Three', s = await load(pool), money = moneyOf(s, s.orders.find((o) => o.id === 'o7')!)
    const finish = (what: string, was: string[]): Action => ({ do: 'sendInvoice', id: 'd1', invoice: draft(what), day: today, due: today, total: draftToPay(s, draft(what)), from: 100, seen: { asked: money.asked, toAsk: money.toAsk }, was: was.map(draft) })
    for (const a of [finish(other, ['One', other]), { do: 'dropDraft', id: 'd1', was: ['One', other].map(draft) } as Action]) expect((await send(elena, a)).problem).toBe('changed')
    expect((await load(pool)).invoices.find((i) => i.id === 'd1')).toMatchObject({ what: kept, sent: null })
    // The same request twice, as after a lost answer, and then one with other words.
    expect([(await send(elena, finish(kept, [kept]))).problem, (await send(elena, finish(kept, [kept]))).problem, (await send(elena, finish(other, [kept]))).problem]).toEqual([undefined, undefined, 'changed'])
    expect((await post(elena, { ...save('x', []), was: [{ what: 'half' }] })).status).toBe(400)
  })
  it('never lets two estimates of one job wait at once: the last one takes the place of the other', async () => {
    for (const id of ['x1', 'x2']) await send(elena, { do: 'saveEstimate', id, estimate: { job: 'o12', what: 'Prueba', amount: 10, taxRate: null } })
    const opened = await load(pool), answers = await Promise.all(['x1', 'x2'].map((id) => send(elena, finishEstimate(id, today)(opened))))
    expect(answers.map((a) => a.problem)).toEqual([undefined, undefined])
    expect((await load(pool)).estimates.filter((e) => e.job === 'o12').map((e) => e.answer).sort()).toEqual([null, 'withdrawn'])
  })
  it('starts a job when its estimate is approved', async () => {
    await send(elena, { do: 'answerEstimate', id: 'e2', answer: 'approved', day: today, who: 'Luis', due: '2026-07-01' })
    const s = await load(pool)
    expect(s.orders.find((o) => o.id === 'o11')).toMatchObject({ quote: true, started: today })
    expect(s.estimates.find((e) => e.id === 'e2')).toMatchObject({ answer: 'approved', answered: today, who: 'Luis' })
  })
  it('saves one payment when the phone sends it twice at once', async () => {
    const pay: Action = { do: 'addPayment', id: 'x1', payment: { invoice: 'i3', day: today, amount: 100, how: '' } }
    await Promise.all([send(elena, pay), send(elena, pay)])
    expect((await load(pool)).payments.filter((p) => p.id === 'x1')).toHaveLength(1)
  })
  it('keeps that a finished job has nothing more to bill, and takes it back', async () => {
    const settled = async () => (await load(pool)).orders.find((o) => o.id === 'o7')!.settled
    await send(elena, { do: 'settleOrder', id: 'o7', settled: true })
    expect(await settled()).toBe(today)
    await send(elena, { do: 'settleOrder', id: 'o7', settled: false })
    expect(await settled()).toBeNull()
  })
  it('deletes a visit with its photos', async () => {
    await send(elena, { do: 'removeVisit', id: 'v3' })
    expect((await load(pool)).visits.some((v) => v.id === 'v3')).toBe(false)
  })
})

describe('who gets in', () => {
  it('refuses nobody, a stranger and somebody taken out', async () => {
    expect((await get()).status).toBe(401)
    expect((await get('x@example.com')).status).toBe(401)
    // The page keeps the words of somebody whose session ended. For somebody who left, it erases everything.
    expect([await (await get()).json(), await (await get('x@example.com')).json()]).toEqual([{ error: 'signed-out' }, { error: 'left' }])
    await send(elena, { do: 'savePerson', id: 'marta', person: { name: 'Marta', email: marta, role: 'crew', active: false } })
    expect((await get(marta)).status).toBe(401)
    expect((await post(marta, { do: 'setTask', id: 'o1-t3', done: true })).status).toBe(401)
  })
  it('refuses a change that another website sends', async () => {
    expect((await post(elena, { do: 'moveOrder', id: 'o7', to: 'todo', day: today }, { origin: 'https://evil.example' })).status).toBe(403)
    expect((await post(elena, { do: 'moveOrder', id: 'o7', to: 'todo', day: today }, { 'content-type': 'text/plain' })).status).toBe(415)
  })
})

/** Every price and private word of a company, with a mark. A finished paper refuses it from everybody but this. */
const mark = () => admin.query(`begin; set local session_replication_role = replica;
  update orders set "limit" = 98765, note = 'SECRETO', settled = '1987-06-05' where company = 'main';
  update invoices set amount = 98765, what = 'SECRETO', paper = paper || '{"total": 98765, "company": "SECRETO", "howToPay": "SECRETO"}' where company = 'main';
  update estimates set amount = 98765, what = 'SECRETO', who = 'SECRETO', said = 'SECRETO', deposit = 98765, paper = paper || '{"total": 98765, "customer": "SECRETO"}' where company = 'main';
  update payments set amount = 98765, how = 'SECRETO' where company = 'main'; update refunds set amount = 98765, how = 'SECRETO' where company = 'main';
  update settings set contact = 'SECRETO', tax_name = 'SECRETO', phone = 'SECRETO', legal = 'SECRETO', how_to_pay = 'SECRETO' where company = 'main';
  update files set name = 'SECRETO.pdf' where company = 'main' and (private or job is null); commit`)

/** The ramp of the example got $1,200.00 of its $2,525.20. It closes with that, and a part goes back. */
const closeRamp = async () => {
  await send(elena, { do: 'closeOrder', id: 'o9', seen: { paid: 1200, owed: 1325.2 } })
  expect((await send(elena, { do: 'addRefund', id: 'r1', refund: { invoice: 'i3', day: today, amount: 200, how: 'Check 7' } })).problem).toBeUndefined()
}
const MONEY_BACK: Action[] = [{ do: 'closeOrder', id: 'o9', seen: { paid: 0, owed: 0 } }, { do: 'closeOrder', id: 'o1', seen: { paid: 0, owed: 0 } }, { do: 'addRefund', id: 'x', refund: { invoice: 'i3', day: '2026-06-15', amount: 1, how: '' } }, { do: 'removeRefund', id: 'r1' }]

describe('closing with what was paid', () => {
  it('is saved with its day, its refund and its lines, once, also when the phone sends it twice at once', async () => {
    const close: Action = { do: 'closeOrder', id: 'o9', seen: { paid: 1200, owed: 1325.2 } }, back: Action = { do: 'addRefund', id: 'r1', refund: { invoice: 'i3', day: today, amount: 200, how: 'Check 7' } }
    expect((await Promise.all([send(elena, close), send(elena, close)])).map((r) => r.problem)).toEqual([undefined, undefined])
    expect((await Promise.all([send(elena, back), send(elena, back)])).map((r) => r.problem)).toEqual([undefined, undefined])
    const s = await load(pool), first = seed(today).invoices.find((i) => i.id === 'i3')!
    expect(s.invoices.find((i) => i.id === 'i3')).toEqual({ ...first, void: true, closed: today })
    expect([s.refunds, s.orders.find((o) => o.id === 'o9')!.settled, s.payments]).toEqual([[{ id: 'r1', invoice: 'i3', day: today, amount: 200, how: 'Check 7' }], today, seed(today).payments])
    expect(s.notes.filter((n) => n.job === 'o9' && n.private).map((n) => n.data?.code)).toEqual(['closed', 'refund'])
    expect([(await send(elena, { do: 'addRefund', id: 'r2', refund: { invoice: 'i3', day: today, amount: 1000.01, how: '' } })).problem, (await send(elena, { do: 'closeOrder', id: 'o8', seen: { paid: 1, owed: 1 } })).problem]).toEqual(['overRefund', 'total'])
    await send(elena, { do: 'removeRefund', id: 'r1' })
    expect((await load(pool)).refunds).toEqual([])
  })
})

describe('the crew', () => {
  it('never receives a price, in a reading, after a change or after a refusal', async () => {
    await closeRamp()
    await mark()
    for (const a of MONEY_BACK) { const text = await (await post(marta, a)).text(); expect([(JSON.parse(text) as Reply).problem, /98765|SECRETO|refunds/.test(text)]).toEqual(['notAllowed', false]) }
    const texts = [await (await get(marta)).text(), await (await post(marta, { do: 'setTask', id: 'o1-t3', done: true })).text(), await (await post(marta, { do: 'moveOrder', id: 'o1', to: 'done', day: today })).text()]
    for (const text of texts) expect(text).not.toMatch(/98765|SECRETO|1987-06-05|settled|taxRate|taxName|estimates|@example/)
    expect(JSON.parse(texts[2]).problem).toBe('notAllowed')
    expect(await (await get(elena)).text()).toMatch(/98765/)
  })
})

describe('a manager', () => {
  it('never receives a price, a private thing or an email, in a reading, after a change or after a refusal', async () => {
    await send(elena, { do: 'comment', id: 'c1', job: 'o1', text: 'SECRETO', private: true })
    await send(elena, { do: 'answerEstimate', id: 'e2', answer: 'approved', day: today, who: 'SECRETO', due: '2026-07-01' })
    await send(elena, { do: 'editFile', id: 'f1', set: { name: 'SECRETO.pdf', private: true } })
    await send(elena, { do: 'saveTodo', id: 'mine', todo: { what: 'SECRETO', who: 'elena', due: today } })
    await closeRamp()
    await mark()
    const order = { number: '', place: 'faro', title: 'x', about: '', issued: today, due: null, crew: [], urgent: false, limit: 5, note: '', quote: false }
    const asked: [unknown, string | undefined][] = [
      [{ do: 'editOrder', id: 'o2', set: { title: 'Other' } }, undefined], [{ do: 'setDue', id: 'o2', due: '2026-07-20', why: 'material' }, undefined], [{ do: 'moveOrder', id: 'o6', to: 'done', day: today }, undefined], [{ do: 'setDue', id: 'o3', due: '2026-07-20', why: null }, 'reason'],
      [{ do: 'editOrder', id: 'o1', set: { limit: 1 } }, 'notAllowed'], [{ do: 'editOrder', id: 'o1', set: { note: '' } }, 'notAllowed'], [{ do: 'addOrder', id: 'x', order, tasks: [] }, 'notAllowed'], [{ do: 'cancelOrder', id: 'o9' }, 'notAllowed'], [{ do: 'startOrder', id: 'o12', day: today }, 'notAllowed'], [{ do: 'settleOrder', id: 'o7', settled: true }, 'notAllowed'], [{ do: 'settleOrder', id: 'o7', settled: false }, 'notAllowed'],
      [{ do: 'addPayment', id: 'x', payment: { invoice: 'i3', day: today, amount: 1, how: '' } }, 'notAllowed'], ...MONEY_BACK.map((a): [Action, string] => [a, 'notAllowed']), [{ do: 'removeComment', id: 'c1' }, 'gone'], [{ do: 'comment', id: 'c1', job: 'o1', text: 'x', private: false }, 'gone'], [{ do: 'removeFile', id: 'f1' }, 'gone'], [{ do: 'removeFile', id: 'f7' }, 'gone'],
      [{ do: 'editFile', id: 'f1', set: { private: false } }, 'notAllowed'], [{ do: 'removeTask', id: 'mine' }, 'gone'], [{ do: 'savePerson', id: 'dana', person: { name: 'Dana', email: dana, role: 'owner', active: true } }, 'notAllowed'], [{ do: 'saveSettings', ...DEFAULTS, company: 'x' }, 'notAllowed'],
    ]
    const texts = [await (await get(dana)).text()]
    for (const [action, problem] of asked) {
      const text = await (await post(dana, action)).text()
      expect((JSON.parse(text) as Reply).problem).toBe(problem)
      texts.push(text)
    }
    // The email of a customer is for whoever runs the work.
    for (const text of texts) expect(text.replaceAll('anna@example.com', '')).not.toMatch(/SECRETO|98765|1987-06-05|settled|"limit"|"note"|taxRate|taxName|estimates|invoices|payments|refunds|@example|"c1"|"f1"|"f2"|"f3"|"f7"|"mine"|"code":"(estimate|answer|invoice|payment|closed|refund)"/)
    const { view } = JSON.parse(texts[0]) as Reply
    expect([view.owner, view.orders.length, view.people.length]).toEqual([null, 12, 5])
    expect(Object.keys(view.orders[0]).sort()).toEqual(['about', 'begun', 'closed', 'crew', 'due', 'first', 'hold', 'holdCheck', 'holdWhy', 'id', 'issued', 'number', 'place', 'quote', 'stage', 'started', 'title', 'urgent'])
    expect(Object.keys(view.people[0]).sort()).toEqual(['active', 'id', 'name'])
  })
  it('has the to-dos that are theirs, and nobody else gets one that an owner keeps', async () => {
    const ids = async (email: string) => ((await (await get(email)).json()) as Reply).view.tasks.filter((t) => !t.job).map((t) => t.id)
    expect([await ids(elena), await ids(dana), await ids(ivan), await ids(marta)]).toEqual([['d1', 'd2'], ['d2'], ['d2'], []])
    await send(elena, { do: 'savePerson', id: 'zoe', person: { name: 'Zoe', email: 'zoe@example.com', role: 'owner', active: true } })
    const text = await (await get('zoe@example.com')).text()
    expect(text).not.toContain('Renew the liability insurance')
    expect(text).toContain('Take the van for service')
  })
})

describe('dates, holds and to-dos', () => {
  it('saves each of them, and gives them back', async () => {
    const actions: [string, Action][] = [
      [dana, { do: 'setDue', id: 'o4', due: '2026-07-02', why: 'people' }], [ivan, { do: 'setHold', id: 'o4', hold: { why: 'permit', note: 'City', check: '2026-06-18' } }],
      [dana, { do: 'saveTodo', id: 't', todo: { what: 'Call back', who: 'dana', due: null } }], [dana, { do: 'planVisit', id: 'v5', visit: { job: 'o3', day: '2026-06-20', time: '08:00', people: ['marta', 'noel', 'ivan'], plan: '' } }],
    ]
    for (const [email, action] of actions) expect((await send(email, action)).problem).toBeUndefined()
    const s = await load(pool)
    expect(s.orders.find((o) => o.id === 'o4')).toMatchObject({ due: '2026-07-02', first: '2026-06-26', hold: 'City', holdWhy: 'permit', holdCheck: '2026-06-18' })
    expect(s.orders.find((o) => o.id === 'o3')!.crew).toEqual(['marta', 'noel', 'ivan'])
    expect(s.tasks.find((t) => t.id === 't')).toEqual({ id: 't', job: null, position: 0, what: 'Call back', done: null, doneBy: null, who: 'dana', due: null, by: 'dana' })
    expect(s.visits.find((v) => v.id === 'v5')!.was).toEqual({ marta: { day: '2026-06-16', time: '09:00', place: null }, noel: { day: '2026-06-17', time: '07:00', place: null } })
    expect((await send(marta, { do: 'seeVisit', id: 'v5' })).view.visits.find((v) => v.id === 'v5')!.was).toEqual({})
    expect(Object.keys((await load(pool)).visits.find((v) => v.id === 'v5')!.was)).toEqual(['noel'])
    expect(s.notes.slice(seed(today).notes.length).map((n) => n.data)).toEqual([{ code: 'due', from: '2026-06-26', to: '2026-07-02', why: 'people' }, { code: 'hold', hold: 'City', why: 'permit', check: '2026-06-18' }, { code: 'crew', added: ['ivan'], removed: [] }])
  })
  it('takes whoever leaves the crew off the visits to come, and tells whoever was taken off one', async () => {
    const plan = (await load(pool)).visits.find((v) => v.id === 'v5')!
    await send(dana, { do: 'planVisit', id: 'v5', visit: { job: plan.job, day: plan.day, time: plan.time, people: ['noel'], plan: '' } })
    const { view } = (await (await get(marta)).json()) as Reply
    expect(view.visits.find((v) => v.id === 'v5')).toMatchObject({ people: ['noel'], was: { marta: { ...plan.was.marta, off: true } } })
    expect(view.notes.at(-1)!.data).toEqual({ code: 'off', visit: 'v5', day: plan.day, people: ['marta'] })
    await send(dana, { do: 'editOrder', id: plan.job, set: { crew: [] } })
    expect((await load(pool)).visits.find((v) => v.id === 'v5')).toMatchObject({ people: [], was: {} })
  })
  it('refuses the second of two changes made from the same old date, and keeps the first', async () => {
    const [due] = (await load(pool)).orders.filter((o) => o.id === 'o3').map((o) => o.due)
    const answers = await Promise.all([send(dana, { do: 'setDue', id: 'o3', due: '2026-07-20', why: 'material', from: [due] }), send(elena, { do: 'setDue', id: 'o3', due: '2026-07-27', why: 'weather', from: [due] })])
    expect(answers.map((a) => a.problem).sort()).toEqual(['changed', undefined])
  })
  it('keeps both when two people save different fields of the same form', async () => {
    const { places, people, settings, orders } = await load(pool), of = <T extends { id: string }>(rows: T[], id: string) => rows.find((r) => r.id === id)!
    const [faro, noel, [set], job] = [of(places, 'faro'), of(people, 'noel'), settings, of(orders, 'o4')]
    await send(elena, { do: 'savePerson', id: 'zoe', person: { name: 'Zoe', email: 'zoe@example.com', role: 'owner', active: true } })
    const zoe = 'zoe@example.com'
    // Each pair opened the form before the other one saved.
    const pairs: [string, Action][] = [
      [elena, { do: 'savePlace', id: 'faro', place: { phone: '816-555-0199' }, from: [{ phone: faro.phone }] }], [dana, { do: 'savePlace', id: 'faro', place: { contact: 'Zoe' }, from: [{ contact: faro.contact }] }],
      [elena, { do: 'savePerson', id: 'noel', person: { email: 'noel.new@example.com', role: 'manager' }, from: [{ email: noel.email, role: noel.role }] }], [zoe, { do: 'savePerson', id: 'noel', person: { name: 'Noel R.' }, from: [{ name: noel.name }] }],
      [elena, { do: 'saveSettings', phone: '816-555-0198', taxRate: 9.5, from: [{ phone: set.phone, taxRate: set.taxRate }] }], [zoe, { do: 'saveSettings', company: 'Other', from: [{ company: set.company }] }],
      [elena, { do: 'editOrder', id: 'o4', set: {}, crew: { add: ['noel'], remove: [] } }], [dana, { do: 'editOrder', id: 'o4', set: { title: 'Other' }, crew: { add: ['marta'], remove: [] }, from: [{ title: job.title }] }],
    ]
    expect((await Promise.all(pairs.map(([email, action]) => send(email, action)))).map((r) => r.problem)).toEqual(pairs.map(() => undefined))
    const now = await load(pool)
    expect(of(now.places, 'faro')).toEqual({ ...faro, phone: '816-555-0199', contact: 'Zoe' })
    expect(of(now.people, 'noel')).toEqual({ ...noel, name: 'Noel R.', email: 'noel.new@example.com', role: 'manager' })
    expect(now.settings).toEqual([{ ...set, phone: '816-555-0198', taxRate: 9.5, company: 'Other' }])
    expect(of(now.orders, 'o4').title).toBe('Other')
    expect([...of(now.orders, 'o4').crew].sort()).toEqual([...new Set([...job.crew, 'marta', 'noel'])].sort())
  })
  it('refuses the second of two people who save the same field, and an undo of what somebody else moved', async () => {
    const faro = (await load(pool)).places.find((p) => p.id === 'faro')!, phone = (who: string, to: string) => send(who, { do: 'savePlace', id: 'faro', place: { phone: to }, from: [{ phone: faro.phone }] })
    expect((await Promise.all([phone(elena, '816-555-0101'), phone(dana, '816-555-0102')])).map((r) => r.problem).sort()).toEqual(['changed', undefined])
    await send(elena, { do: 'moveOrder', id: 'o6', to: 'done', day: today })
    await send(dana, { do: 'moveOrder', id: 'o6', to: 'todo', day: today })
    expect((await send(elena, { do: 'moveOrder', id: 'o6', to: 'review', day: today, from: 'done' })).problem).toBe('changed')
    expect((await load(pool)).orders.find((o) => o.id === 'o6')).toMatchObject({ stage: 'open', begun: null })
  })
  it('still takes a whole form from a page that was open before this', async () => {
    const { places, people, settings } = await load(pool), { id: _, email, lang, ...place } = places.find((p) => p.id === 'faro')!, { id: __, ...person } = people.find((p) => p.id === 'noel')!, { id: ___, ...set } = settings[0]
    for (const a of [{ do: 'savePlace', id: 'faro', place: { ...place, contact: 'Old' } }, { do: 'savePerson', id: 'noel', person: { ...person, name: 'Old' } }, { do: 'saveSettings', ...set, company: 'Old' }, { do: 'editOrder', id: 'o4', set: { crew: ['noel'] } }] as Action[]) expect((await send(elena, a)).problem).toBeUndefined()
    const now = await load(pool)
    expect(now.places.find((p) => p.id === 'faro')).toEqual({ id: 'faro', ...place, contact: 'Old', email, lang })
    expect([now.people.find((p) => p.id === 'noel')!.name, now.settings[0].company, now.orders.find((o) => o.id === 'o4')!.crew]).toEqual(['Old', 'Old', ['noel']])
  })
  it('refuses the second of two changes made from the same visit, and keeps the first', async () => {
    const { job, day, time, plan } = (await load(pool)).visits.find((v) => v.id === 'v5')!, from = [{ day, time, plan }]
    const send_ = (who: typeof dana | typeof elena, next: object) => send(who, { do: 'planVisit', id: 'v5', visit: { job, day, time, plan, people: null, ...next }, from })
    const answers = await Promise.all([send_(dana, { day: '2026-07-20' }), send_(elena, { plan: 'Bring the ladder' })])
    expect(answers.map((a) => a.problem).sort()).toEqual(['changed', undefined])
  })
  it('makes a job once when its answer was lost, with the last words of the form', async () => {
    const add = (due: string, what: string) => send(dana, { do: 'addOrder', id: 'x1', order: { number: 'B-7', place: 'faro', title: 'x', about: '', issued: today, due, crew: ['marta'], urgent: false, quote: false, limit: null, note: '' }, tasks: [{ id: 't1', what }] })
    for (const answer of [await add('2026-07-01', 'One'), await add('2026-07-02', 'Two')]) expect(answer.problem).toBeUndefined()
    const s = await load(pool)
    expect([s.orders.filter((o) => o.id === 'x1').map((o) => [o.due, o.first]), s.tasks.filter((t) => t.job === 'x1').map((t) => t.what)]).toEqual([[['2026-07-02', '2026-07-02']], ['Two']])
  })
  it('keeps one number for each customer when two phones send it at once, and any number of jobs without one', async () => {
    const add = (id: string, number: string, place = 'faro') => send(elena, { do: 'addOrder', id, order: { number, place, title: 'x', about: '', issued: today, due: null, crew: [], urgent: false, limit: null, note: '', quote: false }, tasks: [] })
    expect((await Promise.all([add('x1', 'B-1'), add('x2', ' b-1 ')])).map((r) => r.problem).sort()).toEqual(['sameNumber', undefined])
    expect((await Promise.all([add('x3', 'B-1', 'norte'), add('x4', ''), add('x5', '')])).map((r) => r.problem)).toEqual([undefined, undefined, undefined])
    await expect(admin.query(`update orders set number = 'A-1042', place = 'faro' where company = 'main' and id = 'o5'`)).rejects.toThrow('unique')
  })
})

describe('the board and the conversation', () => {
  const card = async (id: string) => (await load(pool)).orders.find((o) => o.id === id)!
  it('keeps one line for each real move when two people move one card at once', async () => {
    const answers = await Promise.all([send(elena, { do: 'moveOrder', id: 'o1', to: 'done', day: today }), send(marta, { do: 'moveOrder', id: 'o1', to: 'review', day: today }), send(ivan, { do: 'moveOrder', id: 'o1', to: 'todo', day: today })])
    // The crew either came first, or found it closed. The owner closes it either way.
    for (const a of answers.slice(1)) expect([undefined, 'locked']).toContain(a.problem)
    expect((await card('o1')).stage).toBe('done')
    const moves = (await load(pool)).notes.slice(seed(today).notes.length).map((n) => n.data as { from: string; to: string })
    expect(moves[0].from).toBe('working')
    for (const [i, m] of moves.entries()) if (i) expect(m.from).toBe(moves[i - 1].to)
    expect(moves.at(-1)!.to).toBe('done')
  })
  it('saves a move and a comment once when the phone sends them twice at once', async () => {
    for (const action of [{ do: 'moveOrder', id: 'o4', to: 'working', day: today }, { do: 'comment', id: 'c1', job: 'o4', text: 'Voy de camino', private: false }] as Action[]) await Promise.all([send(ivan, action), send(ivan, action)])
    const s = await load(pool)
    expect(s.notes.slice(seed(today).notes.length)).toEqual([
      { id: expect.any(String), job: 'o4', by: 'ivan', at: new Date(now).toISOString(), kind: 'event', text: '', data: { code: 'moved', from: 'todo', to: 'working' }, private: false, unseen: false },
      { id: 'c1', job: 'o4', by: 'ivan', at: new Date(now).toISOString(), kind: 'comment', text: 'Voy de camino', data: null, private: false, unseen: true },
    ])
    await send(elena, { do: 'seeComments', id: 'o4' })
    expect((await load(pool)).notes.at(-1)).toMatchObject({ id: 'c1', text: 'Voy de camino', unseen: false })
    // A page says which ones were on its screen. The one that arrived meanwhile waits.
    for (const id of ['c2', 'c3']) await send(ivan, { do: 'comment', id, job: 'o4', text: id, private: false })
    const unread = async () => (await load(pool)).notes.filter((n) => n.unseen).map((n) => n.id)
    expect((await send(ivan, { do: 'seeComments', id: 'o4', notes: ['c2'] })).problem).toBe('notAllowed')
    await send(elena, { do: 'seeComments', id: 'o1', notes: ['c2'] })
    expect(await unread()).toEqual(['c2', 'c3'])
    await Promise.all([send(elena, { do: 'seeComments', id: 'o4', notes: ['c2'] }), send(elena, { do: 'seeComments', id: 'o4', notes: ['c2'] })])
    expect(await unread()).toEqual(['c3'])
    expect(await card('o4')).toMatchObject({ begun: today, hold: '', urgent: false })
  })
  it('saves why it stopped, and who does a task until when', async () => {
    await send(marta, { do: 'setHold', id: 'o1', hold: { why: 'material', note: 'Lechada', check: '2026-06-18' } })
    await send(elena, { do: 'editOrder', id: 'o1', set: { urgent: false } })
    await send(elena, { do: 'editTask', id: 'o1-t3', set: { who: 'ivan', due: '2026-06-20' } })
    expect(await card('o1')).toMatchObject({ hold: 'Lechada', holdWhy: 'material', holdCheck: '2026-06-18', urgent: false })
    expect((await load(pool)).tasks.find((t) => t.id === 'o1-t3')).toMatchObject({ who: 'ivan', due: '2026-06-20', what: 'Grout at the entrance' })
  })
  it('never sends the crew a private comment, a line about money or a private file, in any reply', async () => {
    await send(elena, { do: 'comment', id: 'c1', job: 'o1', text: 'SECRETO', private: true })
    await send(elena, { do: 'answerEstimate', id: 'e2', answer: 'approved', day: today, who: 'SECRETO', due: '2026-07-01' })
    await send(elena, { do: 'editFile', id: 'f1', set: { name: 'SECRETO.pdf', private: true } })
    await admin.query(`update files set name = 'SECRETO.pdf' where company = 'main' and (private or job is null)`)
    await closeRamp()
    const texts = await Promise.all([get(marta), post(marta, { do: 'comment', id: 'c2', job: 'o1', text: 'Listo', private: false }), post(marta, { do: 'comment', id: 'c3', job: 'o1', text: 'x', private: true }), post(marta, { do: 'removeComment', id: 'c1' }), post(marta, { do: 'removeFile', id: 'f1' }), post(marta, { do: 'editFile', id: 'f1', set: { private: false } }), post(marta, { do: 'editTask', id: 'o1-t3', set: {} })].map(async (r) => (await r).text()))
    for (const text of texts) expect(text).not.toMatch(/SECRETO|"c1"|"f1"|"f2"|"f3"|"f7"|"code":"(estimate|answer|invoice|payment|closed|refund)"/)
    expect(texts.map((t) => (JSON.parse(t) as Reply).problem)).toEqual([undefined, undefined, 'notAllowed', 'gone', 'gone', 'notAllowed', 'notAllowed'])
  })
  it('takes the job away at once from somebody who leaves the crew', async () => {
    await send(elena, { do: 'editOrder', id: 'o1', set: { crew: ['ivan'] } })
    const { view } = (await (await get(marta)).json()) as Reply
    for (const list of [view.tasks, view.visits, view.notes, view.files]) expect(list.some((x) => x.job === 'o1')).toBe(false)
    for (const action of [{ do: 'moveOrder', id: 'o1', to: 'review', day: today }, { do: 'setHold', id: 'o1', hold: null }, { do: 'comment', id: 'c1', job: 'o1', text: 'x', private: false }, { do: 'removeFile', id: 'f1' }] as Action[]) expect((await send(marta, action)).problem).toBe('gone')
    await send(elena, { do: 'editOrder', id: 'o1', set: { crew: ['ivan', 'marta'] } })
    expect((await send(marta, { do: 'moveOrder', id: 'o1', to: 'review', day: today })).problem).toBeUndefined()
  })
  it('removes a stored file only after its row is gone, and again if asked again', async () => {
    expect((await send(ivan, { do: 'removeFile', id: 'f1' })).problem).toBe('notAllowed')
    expect(removed).toEqual([])
    await send(marta, { do: 'removeFile', id: 'f1' })
    await send(marta, { do: 'removeFile', id: 'f1' })
    expect(removed).toEqual(['main/f1', 'main/f1'])
    expect((await load(pool)).files.some((f) => f.id === 'f1')).toBe(false)
  })
  it('answers well when the storage fails, because the row is gone', async () => {
    const broken = createWorkApi(pool, auth, () => now, { remove: () => Promise.reject(new Error('no storage')) })
    const answer = await broken(new Request(`${site}/api/work`, { method: 'POST', headers: { 'x-email': marta, 'content-type': 'application/json' }, body: JSON.stringify({ do: 'removeFile', id: 'f1' }) }))
    expect(answer.status).toBe(200)
  })
})

describe('several companies', () => {
  const inOther = { 'x-company': 'other' }
  const pablo = 'pablo@example.com'
  const seen = async (email: string, headers = {}) => ((await (await work(new Request(`${site}/api/work`, { headers: { 'x-email': email, ...headers } }))).json()) as Reply).view
  const sendTo = async (email: string, action: Action, headers = inOther) => (await (await post(email, action, headers)).json()) as Reply

  it('gives each one its own rows for the same person, email and ids', async () => {
    const [first, main, other] = [await seen(elena), await seen(elena, { 'x-company': 'main' }), await seen(elena, inOther)]
    expect(first).toEqual(main)
    expect(main).toMatchObject({ company: 'Example Repair Co.', companyId: 'main', companies: [{ id: 'main', name: 'Example Repair Co.' }, { id: 'other', name: 'Sample Painting Co.' }] })
    expect(main.owner).toEqual(seed(today))
    expect(other).toMatchObject({ company: 'Sample Painting Co.', companyId: 'other' })
    expect(other.owner).toEqual(seedOther(today))
    expect((await seen(marta)).companies).toEqual([{ id: 'main', name: 'Example Repair Co.' }])
    expect((await seen(pablo)).companyId).toBe('other')
  })
  it('answers like signed out for a company that is not theirs, does not exist or put them out', async () => {
    for (const company of ['other', 'nada', '']) {
      expect((await work(new Request(`${site}/api/work`, { headers: { 'x-email': marta, 'x-company': company } }))).status).toBe(401)
      expect((await post(marta, { do: 'setTask', id: 'o1-t0', done: true }, { 'x-company': company })).status).toBe(401)
      expect((await photo(new Request(`${site}/api/photo?id=f1&company=${company}`, { headers: { 'x-email': marta } }))).status).toBe(401)
    }
    expect((await work(new Request(`${site}/api/work?company=other`, { headers: { 'x-email': marta } }))).status).toBe(401)
    otherChanges = true
    await sendTo(elena, { do: 'savePerson', id: 'marta', person: { name: 'Pablo', email: pablo, role: 'crew', active: false } })
    expect((await work(new Request(`${site}/api/work`, { headers: { 'x-email': pablo } }))).status).toBe(401)
  })
  it('lets one email be the owner here and an employee there', async () => {
    otherChanges = true
    await sendTo(elena, { do: 'savePerson', id: 'm2', person: { name: 'Marta Cruz', email: marta, role: 'owner', active: true } })
    const less: Action = { do: 'savePerson', id: 'elena', person: { name: 'Elena Rosado', email: elena, role: 'crew', active: true } }
    expect((await sendTo(elena, less)).problem).toBe('ownAccess')
    await sendTo(marta, less)
    expect((await seen(marta, inOther)).owner).not.toBeNull()
    expect((await seen(marta)).owner).toBeNull()
    expect((await seen(elena, inOther)).owner).toBeNull()
    expect((await sendTo(elena, { do: 'cancelOrder', id: 'o1' })).problem).toBe('notAllowed')
    expect((await seen(elena)).owner).not.toBeNull()
  })
  it('changes only its own rows, though every id is the same', async () => {
    otherChanges = true
    const actions: Action[] = [
      { do: 'editOrder', id: 'o1', set: { title: 'Otro', number: 'A-1051', crew: [] } }, { do: 'moveOrder', id: 'o1', to: 'done', day: today }, { do: 'removeTask', id: 'o1-t0' },
      { do: 'savePerson', id: 'marta', person: { name: 'Otro', email: 'ivan@example.com', role: 'owner', active: true } }, { do: 'savePlace', id: 'faro', place: { name: 'Otro', town: '', state: '', zip: '', address: '', contact: '', phone: '', active: false } },
      { do: 'saveSettings', ...DEFAULTS, company: 'Otro', zone: 'Pacific/Honolulu', payDays: 1 }, { do: 'comment', id: 'n2', job: 'o1', text: 'x', private: false }, { do: 'removeComment', id: 'n17' }, { do: 'removeFile', id: 'f1' },
      { do: 'saveDraft', id: 'i1', invoice: { job: 'o1', what: 'x', amount: 1, taxRate: null } }, { do: 'sendInvoice', id: 'i1', invoice: { job: 'o1', kind: 'work', what: 'x', amount: 1, taxRate: null }, day: today, due: today, total: 1, from: 1, seen: { asked: 0, toAsk: 0 } }, { do: 'addPayment', id: 'p1', payment: { invoice: 'i1', day: today, amount: 1, how: '' } }, { do: 'removePayment', id: 'p2' }, { do: 'addRefund', id: 'r1', refund: { invoice: 'i1', day: today, amount: 1, how: '' } }, { do: 'closeOrder', id: 'o1', seen: { paid: 1, owed: 0 } },
      { do: 'saveEstimate', id: 'e1', estimate: { job: 'o2', what: 'x', amount: 1, taxRate: null } }, { do: 'planVisit', id: 'v1', visit: { job: 'o2', day: today, time: null, people: [], plan: '' } }, { do: 'removeVisit', id: 'v2' }, { do: 'cancelOrder', id: 'o2' },
    ]
    for (const action of actions) expect((await sendTo(elena, action)).problem).toBeUndefined()
    expect(await load(pool)).toEqual(seed(today))
    // Each one counts its own invoices.
    expect((await load(pool, 'other')).invoices[0].number).toBe('2026-001')
    expect(removed).toEqual(['other/f1'])
  })
  it('cannot reach the rows that only the other one has', async () => {
    const other: Action[] = [{ do: 'moveOrder', id: 'o3', to: 'done', day: today }, { do: 'editTask', id: 'o4-t0', set: { what: 'x' } }, { do: 'comment', id: 'x', job: 'o3', text: 'x', private: false }, { do: 'editFile', id: 'f1', set: { private: false } }, { do: 'voidInvoice', id: 'i1' }, { do: 'closeOrder', id: 'o9', seen: { paid: 1200, owed: 1325.2 } }, { do: 'addRefund', id: 'x', refund: { invoice: 'i1', day: today, amount: 1, how: '' } }]
    for (const action of other) expect((await sendTo(elena, action)).problem).toBe('gone')
    expect((await sendTo(elena, { do: 'planVisit', id: 'x', visit: { job: 'o1', day: today, time: null, people: ['ivan'], plan: '' } })).problem).toBe('missing')
    expect(await load(pool)).toEqual(seed(today))
  })
  it('keeps the photos of each one apart', async () => {
    otherChanges = true
    await sendTo(elena, { do: 'planVisit', id: 'v5', visit: { job: 'o1', day: today, time: null, people: [], plan: '' } })
    const picture = (last: number) => new Uint8Array([0xff, 0xd8, 0xff, last])
    const put = (company: string, last: number) => photo(new Request(`${site}/api/photo?id=f1&visit=v5`, { method: 'POST', headers: { 'x-email': elena, 'x-company': company, 'content-type': 'image/jpeg' }, body: picture(last) }))
    expect([(await put('main', 1)).status, (await put('other', 2)).status]).toEqual([200, 200])
    for (const [company, last] of [['main', 1], ['other', 2]] as const) expect(new Uint8Array(await (await photo(new Request(`${site}/api/photo?id=f1&company=${company}`, { headers: { 'x-email': elena } }))).arrayBuffer())).toEqual(picture(last))
    expect((await photo(new Request(`${site}/api/photo?id=f1`, { headers: { 'x-email': pablo } }))).status).toBe(200)
  })
  it('waits only for its own changes', async () => {
    const answer = await locked(pool, 'other', () => Promise.race([send(elena, { do: 'moveOrder', id: 'o4', to: 'working', day: today }).then((r) => r.problem ?? 'saved'), new Promise((end) => setTimeout(end, 3000, 'stuck'))]))
    expect(answer).toBe('saved')
    await expect(locked(pool, 'nada', async () => 'x')).rejects.toThrow('no such company')
  })
})

describe('the day', () => {
  // Half past midnight in the zone of one company, half past ten of the night before in the other.
  const late = createWorkApi(pool, auth, () => Date.parse('2026-06-16T05:30:00Z'))
  const ask = async (company: string, action?: Action) => (await (await late(new Request(`${site}/api/work`, { headers: { 'x-email': elena, 'x-company': company, 'content-type': 'application/json' }, ...(action && { method: 'POST', body: JSON.stringify(action) }) }))).json()) as Reply
  it('is the one of the company, for what it says and for what it saves', async () => {
    otherChanges = true
    const pay = (id: string, invoice: string, day: string): Action => ({ do: 'addPayment', id, payment: { invoice, day, amount: 1, how: '' } })
    expect([(await ask('main')).today, (await ask('other')).today]).toEqual(['2026-06-16', '2026-06-15'])
    for (const [company, day] of [['main', '2026-06-16'], ['other', '2026-06-15']] as const) {
      const { view } = await ask(company, { do: 'setTask', id: company === 'main' ? 'o1-t3' : 'o1-t0', done: true })
      expect(view.tasks.filter((t) => t.done === day).map((t) => t.job)).toEqual(['o1'])
    }
    await ask('other', { do: 'saveDraft', id: 'd', invoice: { job: 'o1', what: 'x', amount: 10, taxRate: null } })
    const opened = await load(pool, 'other')
    expect((await ask('other', finishInvoice('d', '2026-06-16')(opened))).problem).toBe('future')
    expect((await ask('other', finishInvoice('d', '2026-06-15')(opened))).problem).toBeUndefined()
    expect((await ask('other', pay('x', 'd', '2026-06-16'))).problem).toBe('future')
    expect((await ask('other', pay('x', 'd', '2026-06-15'))).problem).toBeUndefined()
    expect((await ask('main', pay('x', 'i3', '2026-06-16'))).problem).toBeUndefined()
    expect((await load(pool, 'other')).payments).toMatchObject([{ day: '2026-06-15' }])
  })
  it('changes at once with the zone, and is the one in New York without settings', async () => {
    const answer = await ask('main', { do: 'saveSettings', ...DEFAULTS, company: 'Uno', zone: 'Pacific/Honolulu' })
    expect([answer.today, answer.view.zone]).toEqual(['2026-06-15', 'Pacific/Honolulu'])
    await admin.query(`delete from settings where company = 'main'`)
    expect((await ask('main')).view.zone).toBe('America/New_York')
  })
  it('keeps the state and the zip in capitals and with their zeros', async () => {
    const place = { name: 'Uno', town: 'Boston', state: 'ma', zip: '02108-1234', address: '1 Example St', contact: '', phone: '', active: true }
    await send(elena, { do: 'savePlace', id: 'faro', place })
    expect((await load(pool)).places[0]).toEqual({ ...place, id: 'faro', state: 'MA', email: null, lang: 'en' })
  })
})

describe('every table and every query', () => {
  const rows = async (sql: string) => (await admin.query(sql)).rows
  it('belongs to a company, in its key, its references and its unique numbers', async () => {
    expect(tables.length).toBeGreaterThanOrEqual(12)
    const own = tables.map((t) => `'${t}'`).join(', ')
    const free = await rows(`select table_name from information_schema.columns where table_schema = 'public' and column_name = 'company' and is_nullable = 'NO' and column_default is null`)
    expect(free.map((r) => r.table_name).sort()).toEqual([...tables].sort())
    const loose = await rows(`select c.relname, i.indexrelid::regclass::text as index from pg_index i join pg_class c on c.oid = i.indrelid where c.relname in (${own}) and i.indisunique and (select attname from pg_attribute where attrelid = i.indrelid and attnum = i.indkey[0]) is distinct from 'company'`)
    // A link is found by its key alone, before anybody knows the company.
    expect(loose).toEqual([{ relname: 'links', index: 'links_key_key' }])
    const references = await rows(`select conrelid::regclass::text as from, confrelid::regclass::text as to, pg_get_constraintdef(oid) as how from pg_constraint where contype = 'f' and conrelid::regclass::text in (${own})`)
    expect(references.filter((x) => x.to === 'companies').map((x) => x.from).sort()).toEqual([...tables].sort())
    for (const x of references) expect(x.how).toMatch(/^FOREIGN KEY \(company[,)].* REFERENCES \w+\((company, )?id\)/)
    for (const x of references.filter((y) => y.to !== 'companies')) expect(x.how).toMatch(/REFERENCES \w+\(company, id\)/)
  })
  it('refuses a row that points at another company', async () => {
    for (const sql of [
      `insert into tasks (company, id, job, position, what) values ('other', 'x', 'o3', 0, 'x')`, `insert into notes (company, id, job, at, kind, text, private) values ('other', 'x', 'o3', now(), 'comment', 'x', false)`,
      `insert into files (company, id, job, folder, name, type, size, at, private, ready) values ('other', 'x', 'o3', 'plans', 'x', 'x', 1, now(), false, true)`, `insert into payments (company, id, invoice, day, amount, how) values ('other', 'x', 'i1', now(), 1, '')`, `insert into refunds (company, id, invoice, day, amount, how) values ('other', 'x', 'i1', now(), 1, '')`,
      `update orders set place = 'norte' where company = 'other'`,
    ]) await expect(admin.query(sql)).rejects.toThrow('foreign key')
  })
  // Not in the copy of the whole database, which nobody of a company can ask for.
  it('is named with its company wherever the software is written', () => {
    const query = new RegExp(`\\b(from|into|update|join)\\s+((${tables.join('|')})\\b|\\$\\{\\w+\\})`)
    const lines = ['server', 'api'].flatMap((d) => readdirSync(d).filter((f) => !/check|test-db|^copy\.ts/.test(f)).flatMap((f) => readFileSync(`${d}/${f}`, 'utf8').split('\n'))).filter((l) => query.test(l))
    expect(lines.length).toBeGreaterThan(10)
    expect(lines.filter((l) => !/\bcompany\b/.test(l))).toEqual([])
  })
  it('stops a query that forgets the company', async () => {
    await expect(Promise.resolve().then(() => pool.query('select id from orders'))).rejects.toThrow('without its company')
    await expect(locked(pool, 'main', (db) => db.query({ text: 'delete from notes where id = $1', values: ['n1'] }))).rejects.toThrow('without its company')
  })
})

describe('what a phone sends', () => {
  it.each<[string, unknown]>([
    ['unknown action', { do: 'dropEverything' }],
    ['name from the prototype', { do: 'constructor' }],
    ['extra field', { do: 'moveOrder', id: 'o1', to: 'review', day: today, stage: 'done' }],
    ['stage hidden in an edit', { do: 'editOrder', id: 'o1', set: { stage: 'done' } }],
    ['date that does not exist', { do: 'moveOrder', id: 'o1', to: 'done', day: '2026-02-30' }],
    ['half a cent given back', { do: 'addRefund', id: 'x', refund: { invoice: 'i3', day: today, amount: 1.005, how: '' } }], ['closing without what the screen said', { do: 'closeOrder', id: 'o9' }],
    ['half a cent', { do: 'addPayment', id: 'x', payment: { invoice: 'i3', day: today, amount: 1.005, how: '' } }],
    ['card to a place that is not on the board', { do: 'moveOrder', id: 'o1', to: 'cancelled', day: today }],
    ['reason that is too long', { do: 'setHold', id: 'o1', hold: { why: 'material', note: 'x'.repeat(201), check: null } }],
    ['reason that is not one', { do: 'setHold', id: 'o1', hold: { why: 'lazy', note: '', check: null } }],
    ['old date that is not a day', { do: 'setDue', id: 'o1', due: today, why: null, from: ['soon'] }],
    ['old date outside its list', { do: 'setDue', id: 'o1', due: today, why: null, from: today }],
    ['old visit with something else', { do: 'planVisit', id: 'v5', visit: { job: 'o3', day: today, time: null, people: null, plan: '' }, from: [{ day: today, time: null, plan: '', report: '' }] }],
    ['old to-do with something else', { do: 'saveTodo', id: 'x', todo: { what: 'x', who: 'elena', due: null }, from: [{ what: 'x', who: 'elena', due: null, by: 'elena' }] }],
    ['part of a customer without what it was', { do: 'savePlace', id: 'faro', place: { phone: '1' } }],
    ['old customer with something else', { do: 'savePlace', id: 'faro', place: { phone: '1' }, from: [{ id: 'norte' }] }],
    ['part of a person without what it was', { do: 'savePerson', id: 'marta', person: { role: 'owner' } }],
    ['part of the settings without what it was', { do: 'saveSettings', company: 'x' }],
    ['old settings outside their list', { do: 'saveSettings', company: 'x', from: { company: 'y' } }],
    ['crew hidden in what it was', { do: 'editOrder', id: 'o1', set: {}, from: [{ crew: [] }] }],
    ['crew that only adds', { do: 'editOrder', id: 'o1', set: {}, crew: { add: ['ivan'] } }],
    ['undo from a place that is not one', { do: 'moveOrder', id: 'o1', to: 'todo', day: today, from: 'quote' }],
    ['due date hidden in an edit', { do: 'editOrder', id: 'o1', set: { due: today } }],
    ['first date of a job', { do: 'editOrder', id: 'o1', set: { first: today } }],
    ['role that does not exist', { do: 'savePerson', id: 'marta', person: { name: 'x', email: null, role: 'boss', active: true } }],
    ['to-do made for somebody else', { do: 'saveTodo', id: 'x', todo: { what: 'x', who: 'marta', due: null, by: 'marta' } }],
    ['to-do of nobody', { do: 'saveTodo', id: 'x', todo: { what: 'x', who: null, due: null } }],
    ['empty comment', { do: 'comment', id: 'x', job: 'o1', text: ' ', private: false }],
    ['comment that is too long', { do: 'comment', id: 'x', job: 'o1', text: 'x'.repeat(2001), private: false }],
    ['comment signed as somebody else', { do: 'comment', id: 'x', job: 'o1', text: 'x', private: false, by: 'marta' }],
    ['comments that were read, outside a list', { do: 'seeComments', id: 'o1', notes: 'n1' }],
    ['more comments than a screen has', { do: 'seeComments', id: 'o1', notes: Array.from({ length: 51 }, (_, i) => `n${i}`) }],
    ['comments that were read by somebody else', { do: 'seeComments', id: 'o1', notes: [], by: 'dana' }],
    ['task finished in an edit', { do: 'editTask', id: 'o1-t3', set: { done: today } }],
    ['file that says it is ready', { do: 'editFile', id: 'f1', set: { ready: true } }],
    ['file with a path in its name', { do: 'editFile', id: 'f1', set: { name: '../x.pdf' } }],
    ['file whose name turns around', { do: 'editFile', id: 'f1', set: { name: 'x\u202efdp.exe' } }],
    ['folder that does not exist', { do: 'editFile', id: 'f1', set: { folder: 'secret' } }],
    ['name of the old action', { do: 'closeOrder', id: 'o1', day: today }],
    ['zone that does not exist', { do: 'saveSettings', ...DEFAULTS, company: 'x', zone: 'America/Nowhere' }],
    ['zone outside the United States', { do: 'saveSettings', ...DEFAULTS, company: 'x', zone: 'Europe/Madrid' }],
    ['settings without a zone', { do: 'saveSettings', ...DEFAULTS, company: 'x', zone: undefined }],
    ['tax without a name', { do: 'saveSettings', ...DEFAULTS, company: 'x', taxName: ' ' }],
    ['tax with a name that is too long', { do: 'saveSettings', ...DEFAULTS, company: 'x', taxName: 'x'.repeat(41) }],
    ['state that is not two letters', { do: 'saveSettings', ...DEFAULTS, company: 'x', state: 'M1' }],
    ['zip that is not one', { do: 'savePlace', id: 'faro', place: { name: 'x', town: '', state: 'MO', zip: '6410', address: '', contact: '', phone: '', active: true } }],
    ['negative amount', { do: 'saveDraft', id: 'x', invoice: { job: 'o7', what: 'a', amount: -5, taxRate: null } }],
    ['empty report', { do: 'reportVisit', id: 'x', job: 'o1', day: today, people: ['marta'], report: '  ', tasks: [] }],
    ['task that is too long', { do: 'addTask', id: 'x', job: 'o1', what: 'x'.repeat(MAX.task + 1) }],
    ['days, as before', { do: 'editOrder', id: 'o1', set: { days: 5 } }],
  ])('refuses: %s', async (_, action) => expect((await post(elena, action)).status).toBe(400))
})

describe('a page from before the papers', () => {
  it('is told to load again when it finishes one, and saves nothing', async () => {
    await send(elena, { do: 'saveDraft', id: 'd', invoice: { job: 'o7', what: 'x', amount: 10, taxRate: null } })
    const before = await load(pool)
    for (const action of [{ do: 'sendInvoice', id: 'd', day: today }, { do: 'sendEstimate', id: 'e2', day: today }]) expect(((await (await post(elena, action)).json()) as Reply).problem).toBe('gone')
    expect(await load(pool)).toEqual(before)
    // The same words from somebody who is not here, and any other shape.
    expect((await post('x@example.com', { do: 'sendInvoice', id: 'd', day: today })).status).toBe(401)
    expect((await post(elena, { do: 'sendInvoice', id: 'd', day: today, total: 10 })).status).toBe(400)
  })
})

describe('words sent again', () => {
  it('keeps the correction of a comment whose answer was lost', async () => {
    const say = (text: string) => post(marta, { do: 'comment', id: 'c1', job: 'o1', text, private: false })
    await say('First words')
    expect((await say('x'.repeat(MAX.comment))).status).toBe(200)
    expect((await load(pool)).notes.filter((n) => n.id === 'c1')).toMatchObject([{ text: 'x'.repeat(MAX.comment), by: 'marta' }])
  })
})

describe('photos', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
  const add = (email: string, visit: string, body: Buffer = jpeg) => photo(new Request(`${site}/api/photo?id=f1&visit=${visit}`, { method: 'POST', headers: { 'x-email': email, 'content-type': 'image/jpeg' }, body: new Uint8Array(body) }))
  const see = (email: string) => photo(new Request(`${site}/api/photo?id=f1`, { headers: { 'x-email': email } }))
  it('lets a manager add one to any job, and see it', async () => {
    expect((await add(dana, 'v8')).status).toBe(200)
    expect((await see(dana)).status).toBe(200)
    expect((await see(marta)).status).toBe(404)
  })
  it('opens only for the crew of that job and the owner', async () => {
    expect((await add(marta, 'v5')).status).toBe(200)
    expect((await add(marta, 'v5')).status).toBe(200)
    expect(Buffer.from(await (await see(marta)).arrayBuffer())).toEqual(jpeg)
    expect((await see(elena)).status).toBe(200)
    expect((await see(ivan)).status).toBe(404)
    expect((await see('x@example.com')).status).toBe(401)
  })
  it('refuses a visit of somebody else, a closed job and a file that is not a photo', async () => {
    expect((await add(marta, 'v4')).status).toBe(404)
    expect((await add(ivan, 'v8')).status).toBe(409)
    expect((await add(marta, 'v5', Buffer.from('<svg onload=alert(1)>'))).status).toBe(415)
  })
  it('takes one that a report announced after the job closed and after its person left the crew, once', async () => {
    const said = await send(marta, { do: 'reportVisit', id: 'late', job: 'o3', day: today, people: ['marta'], report: '', tasks: [], photos: ['f1', 'f2'], from: null })
    expect(said.view.visits.find((v) => v.id === 'late')).toMatchObject({ report: '', coming: ['f1', 'f2'] })
    await send(elena, { do: 'moveOrder', id: 'o3', to: 'done', day: today })
    await send(elena, { do: 'editOrder', id: 'o3', set: { crew: ['noel'] } })
    // Ivan never announced it, and Marta did not announce that other one.
    expect((await add(ivan, 'late')).status).toBe(404)
    const other = photo(new Request(`${site}/api/photo?id=zz&visit=late`, { method: 'POST', headers: { 'x-email': marta, 'content-type': 'image/jpeg' }, body: new Uint8Array(jpeg) }))
    expect((await other).status).toBe(404)
    expect([(await add(marta, 'late')).status, (await add(marta, 'late')).status]).toEqual([200, 200])
    const s = await load(pool)
    expect([s.visits.find((v) => v.id === 'late')!.coming, s.photos.filter((p) => p.visit === 'late')]).toEqual([['f2'], [{ id: 'f1', visit: 'late' }]])
  })
})

describe('signing in', () => {
  /** Somebody of the other company with this email. */
  const worksToo = async (email: string) => { otherChanges = true; await admin.query(`update people set email = $1 where company = 'other' and id = 'marta'`, [email]) }
  const links: [string, string][] = []
  const real = createAuth({ pool, site, secret: 'a'.repeat(40), sendLink: async (to, url) => void links.push([to, url]) })
  let visitor = 0
  /** Each one comes from another address, so only our own limit counts here. */
  const ask = (email: string) => real.handler(new Request(`${site}/api/auth/sign-in/magic-link`, { method: 'POST', headers: { 'content-type': 'application/json', origin: site, 'x-real-ip': `10.0.0.${++visitor}` }, body: JSON.stringify({ email }) }))
  const open = (token: string) => real.handler(new Request(`${site}/api/auth/magic-link/verify?token=${token}`))
  beforeEach(() => { links.length = 0 })
  it('answers the same for a stranger, and sends nothing', async () => {
    const [stranger, known] = [await ask('x@example.com'), await ask(marta)]
    expect(stranger.status).toBe(known.status)
    expect(await stranger.text()).toBe(await known.text())
    expect(links.map(([to]) => to)).toEqual([marta])
  })
  it('enters once for two companies', async () => {
    await ask(elena)
    const answer = await open(links[0][1].split('#entrar-')[1])
    const cookie = answer.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
    const mine = createWorkApi(pool, real, () => now)
    for (const company of ['main', 'other']) expect(((await (await mine(new Request(`${site}/api/work`, { headers: { cookie, 'x-company': company } }))).json()) as Reply).view.companyId).toBe(company)
  })
  it('opens once', async () => {
    await ask(marta)
    const token = links[0][1].split('#entrar-')[1]
    const first = await open(token)
    expect(first.status).toBe(200)
    const cookie = first.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
    expect(await real.emailOf(new Headers({ cookie }))).toBe(marta)
    expect((await open(token)).ok).toBe(false)
  })
  it('stops sending after a few links to one address, and still sends to another', async () => {
    for (let i = 0; i < 8; i++) await ask(i % 2 ? marta : 'Marta@Example.com')
    const toMarta = links.length
    await ask(elena)
    expect(toMarta).toBe(5)
    expect(links.at(-1)![0]).toBe(elena)
  })
  /** A phone that entered: what it asks, and how the server answers. */
  const phone = async (email: string) => {
    await ask(email)
    const cookie = (await open(links.at(-1)![1].split('#entrar-')[1])).headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
    const go = async (action?: Action, company = 'main') => {
      const r = await createWorkApi(pool, real, () => now)(new Request(`${site}/api/work`, { headers: { cookie, 'x-company': company, 'content-type': 'application/json', origin: site }, ...(action && { method: 'POST', body: JSON.stringify(action) }) })), body = await r.json() as Reply & { error?: string }
      return body.error ?? body.problem ?? 'in'
    }
    return { cookie, go }
  }
  const active = (on: boolean): Action => ({ do: 'savePerson', id: 'marta', person: { active: on }, from: [{ active: !on }] })
  it('ends every phone of a person at once, with the links that wait, and no phone of anybody else', async () => {
    const [one, two, boss] = [await phone(marta), await phone(marta), await phone(elena)]
    await ask('Marta@Example.com')
    const waits = links.at(-1)![1].split('#entrar-')[1]
    expect((await admin.query('select 1 from auth_sessions')).rowCount).toBe(3)
    // The answer of the phone that asked still arrives. A second try finds the door closed.
    expect([await one.go({ do: 'signOutPhones', id: 'marta' }), await one.go(), await two.go(), await two.go({ do: 'signOutPhones', id: 'marta' }), await boss.go()]).toEqual(['in', 'left', 'left', 'left', 'in'])
    expect((await open(waits)).ok).toBe(false)
    // Without any cookie, nobody ended it: the page keeps the words.
    expect(await (await createWorkApi(pool, real, () => now)(new Request(`${site}/api/work`))).json()).toEqual({ error: 'signed-out' })
    expect(await (await phone(marta)).go()).toBe('in')
  })
  it('keeps no copy of a session in the phone', async () => {
    const { cookie, go } = await phone(marta)
    expect(cookie).not.toContain('session_data')
    expect(await go()).toBe('in')
    await admin.query('delete from auth_sessions')
    expect(await go()).toBe('left')
  })
  it('lets an owner end the phones of a person here, and nobody else do it', async () => {
    const [m, d, boss] = [await phone(marta), await phone(dana), await phone(elena)], out = (id: string): Action => ({ do: 'signOutPhones', id })
    expect([await d.go(out('marta')), await m.go(out('elena')), await m.go(out('dana')), await boss.go(out('noel'))]).toEqual(['notAllowed', 'notAllowed', 'notAllowed', 'in'])
    expect([await m.go(), await d.go(), await boss.go()]).toEqual(['in', 'in', 'in'])
    // The other company has a person with the same id. Only the one of this company goes out.
    await worksToo('pablo@example.com')
    const pablo = await phone('pablo@example.com')
    expect([await boss.go(out('marta')), await m.go(), await d.go(), await pablo.go(undefined, 'other')]).toEqual(['in', 'left', 'in', 'in'])
  })
  it('ends the phones of somebody who stops working here, unless they work in another company', async () => {
    const boss = await phone(elena), alone = await phone(marta)
    await ask(marta)
    expect([await boss.go(active(false)), await alone.go(), (await open(links.at(-1)![1].split('#entrar-')[1])).ok]).toEqual(['in', 'left', false])
    expect((await admin.query(`select 1 from auth_sessions s join auth_users u on u.id = s."userId" where u.email = $1`, [marta])).rowCount).toBe(0)
    await boss.go(active(true))
    await worksToo(marta)
    const both = await phone(marta)
    expect([await boss.go(active(false)), await both.go(), await both.go(undefined, 'other')]).toEqual(['in', 'left', 'in'])
    // Back here: the phone from before needs a new link, though the other company kept it alive.
    expect([await boss.go(active(true)), await both.go(), await both.go(undefined, 'other')]).toEqual(['in', 'left', 'left'])
    expect(await (await phone(marta)).go()).toBe('in')
  })
  it('ends the phones of an email that is not theirs any more, and of one that comes back', async () => {
    const boss = await phone(elena), old = await phone(marta), mail = (to: string | null, from: string | null): Action => ({ do: 'savePerson', id: 'marta', person: { email: to }, from: [{ email: from }] })
    expect([await boss.go({ do: 'savePerson', id: 'marta', person: { name: 'Marta K.' }, from: [{ name: 'Marta Kowalski' }] }), await old.go()]).toEqual(['in', 'in'])
    await worksToo(marta)
    expect([await boss.go(mail('new@example.com', marta)), await old.go(), await old.go(undefined, 'other')]).toEqual(['in', 'left', 'in'])
    expect([await boss.go(mail(marta, 'new@example.com')), await old.go(), await old.go(undefined, 'other')]).toEqual(['in', 'left', 'left'])
  })
  it('never logs who was signing in when the database refuses', async () => {
    await ask(marta)
    await pool.query('alter table auth_users add constraint broken check (false) not valid')
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const answer = await createAuthApi(real)(new Request(`${site}/api/auth/magic-link/verify?token=${links[0][1].split('#entrar-')[1]}`))
      expect(answer.status).toBe(500)
      expect(log).toHaveBeenCalled()
      expect(JSON.stringify(log.mock.calls)).not.toContain(marta)
    } finally {
      log.mockRestore()
      await pool.query('alter table auth_users drop constraint broken')
    }
  })
})
