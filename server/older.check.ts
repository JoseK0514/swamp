import pg from 'pg'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import type { Action } from '../src/domain/actions.ts'
import { jobsOf, moneyNow, needsOf, scheduleOf, todayOf } from '../src/domain/attention.ts'
import { balanceOf, billingOf, nextNumber, openDeposits, toPayOf } from '../src/domain/money.ts'
import { finishInvoice } from '../src/domain/test-paper.ts'
import { addDays } from '../src/domain/time.ts'
import { RECENT, type State } from '../src/domain/types.ts'
import { unpack } from '../src/domain/view.ts'
import { isOpen, nextJob } from '../src/domain/work.ts'
import { createWorkApi, type OlderReply, type Reply } from './api.ts'
import { load as loadOf, loadCurrent } from './data.ts'
import type { OlderQuery } from './input.ts'
import { fillMany, madeUp } from './many.ts'
import { createPhotoApi } from './photos.ts'
import { companyTables, watchedPool } from './test-db.ts'

// A company with 5,000 jobs. The page has the current ones, and nobody notices that the older ones are not there.

const admin = new pg.Pool({ connectionString: inject('url') })
const pool = watchedPool(inject('url'), await companyTables(admin))
const site = 'http://localhost:5173', today = '2026-06-15', now = Date.parse(`${today}T16:00:00Z`), since = addDays(today, -RECENT)
const auth = { site, emailOf: async (h: Headers) => h.get('x-email') }
const work = createWorkApi(pool, auth, () => now), photo = createPhotoApi(pool, auth, () => now)
const olga = 'olga@example.com', max = 'max@example.com', cruz = 'cruz@example.com', kim = 'kim@example.com'

type Headed = Record<string, string>
const ask = (email: string, headers: Headed = {}, action?: unknown) =>
  work(new Request(`${site}/api/work`, { method: action ? 'POST' : 'GET', headers: { 'x-email': email, ...headers, ...(action ? { 'content-type': 'application/json' } : {}) }, ...(action ? { body: JSON.stringify(action) } : {}) }))
/** What the page of today does: it says which older jobs it has open, and puts the answer together. */
const page = async (email: string, jobs: string[] = [], action?: Action) => {
  const text = await (await ask(email, { 'x-jobs': jobs.join() }, action)).text(), r = JSON.parse(text) as Reply
  return { ...r, view: unpack(r.view), text }
}
/** The page from before, without that header. */
const before = async (email: string) => (await (await ask(email)).json()) as Reply
const older = async (email: string, query: OlderQuery) => { const r = (await (await ask(email, { 'x-jobs': '', 'x-older': encodeURIComponent(JSON.stringify(query)) })).json()) as OlderReply; return { ...r, view: unpack(r.view) } }
const load = () => loadOf(pool, 'main')
const ids = (rows: { id: string }[]) => rows.map((r) => r.id)
const sorted = (rows: { id: string }[]) => ids(rows).sort()

let all: State
beforeAll(async () => {
  await admin.query('truncate companies, auth_users, auth_links, auth_attempts cascade')
  all = madeUp(5000, today)
  all.people.push({ id: 'paz', name: 'Paz Pretend', email: kim, role: 'crew', active: true })
  await fillMany(pool, 'main', all)
}, 60_000)
afterAll(() => Promise.all([pool.end(), admin.end()]))

/** The rule in words, without SQL: what an owner still has to do, or did in these days. */
const isCurrent = (s: State) => {
  const by = <T,>(rows: T[], key: (row: T) => string) => { const m = new Map<string, T[]>(); for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]); return m }
  const papers = by(s.invoices, (i) => i.job), prices = by(s.estimates, (e) => e.job), visits = by(s.visits, (v) => v.job), notes = by(s.notes, (n) => n.job), payments = by(s.payments, (p) => p.invoice), refunds = by(s.refunds, (r) => r.invoice)
  return (o: State['orders'][number]) => {
    const invoices = papers.get(o.id) ?? [], one = { invoices, estimates: prices.get(o.id) ?? [], payments: invoices.flatMap((i) => payments.get(i.id) ?? []), refunds: invoices.flatMap((i) => refunds.get(i.id) ?? []) }
    return isOpen(o) || o.closed! >= since || (o.settled ?? '') >= since || (visits.get(o.id) ?? []).some((v) => v.report !== null && v.day >= since) || (notes.get(o.id) ?? []).some((n) => n.at >= since || n.unseen)
      || invoices.some((i) => !i.sent || balanceOf(one.payments, i) > 0) || one.estimates.some((e) => !e.sent || e.unseen) || openDeposits(one, o.id).some((d) => !d.paid) || billingOf(one, o, today) === 'toBill'
  }
}

describe('a company with 5,000 jobs', () => {
  it('keeps every job that somebody still has to look at, and not many more', async () => {
    const { view } = await page(olga), here = new Set(ids(view.orders)), must = all.orders.filter(isCurrent(all))
    expect(must.filter((o) => !here.has(o.id))).toEqual([])
    expect(view.orders.length - must.length).toBeLessThan(5)
    expect(view.orders.length).toBeLessThan(300)
    expect(view.older).toEqual({ jobs: 5000 - view.orders.length, here: [], number: 'A-5999', who: ['cruz'] })
  })
  it('gives an owner, a manager and the crew the same Today, Schedule and totals as with everything', async () => {
    for (const email of [olga, max, cruz]) {
      const { view: a } = await page(email), { view: b } = await before(email)
      expect(b.orders.length).toBeGreaterThan(4500)
      expect(todayOf(a, today)).toEqual(todayOf(b, today))
      expect(needsOf(a, today)).toEqual(needsOf(b, today))
      for (const only of ['invoice', 'estimate', 'answer', 'declined', 'deposit', 'noDate'] as const) expect(jobsOf(a, today, only)).toEqual(jobsOf(b, today, only))
      expect(scheduleOf(a, today).filter((v) => v.day >= since)).toEqual(scheduleOf(b, today).filter((v) => v.day >= since))
      expect(a.people).toEqual(b.people)
      if (email !== cruz) { expect(a.places).toEqual(b.places); expect(nextJob(a)).toBe(nextJob(b)) }
      if (!a.owner || !b.owner) continue
      expect(moneyNow(a.owner, today)).toEqual(moneyNow(b.owner, today))
      expect(nextNumber(a.owner.invoices, today, '', a.owner.rest)).toBe(nextNumber(b.owner.invoices, today))
      expect(nextNumber(a.owner.estimates, today, 'E', a.owner.rest)).toBe(nextNumber(b.owner.estimates, today, 'E'))
    }
  }, 60_000)
  it('counts what went back in older jobs, and keeps a question that nobody read for the office and the crew', async () => {
    const { view } = await page(olga), { rest, refunds } = view.owner!, money = moneyNow(view.owner!, today)
    expect([rest!.back['2026'] > 0, rest!.paid['2026'] > 0]).toEqual([true, true])
    expect(money.collected).toBeCloseTo([...all.payments, ...all.refunds.map((r) => ({ ...r, amount: -r.amount }))].filter((p) => p.day.startsWith('2026')).reduce((n, p) => n + p.amount, 0), 2)
    expect(money.returned).toBeCloseTo(all.refunds.filter((r) => r.day.startsWith('2026')).reduce((n, r) => n + r.amount, 0), 2)
    expect(refunds.length).toBeLessThan(all.refunds.length)
    const asked = all.notes.filter((n) => n.unseen && all.orders.find((o) => o.id === n.job)!.closed! < addDays(since, -1)).map((n) => n.job)
    expect(asked.length).toBeGreaterThan(5)
    for (const email of [olga, max, cruz]) expect(ids((await page(email)).view.orders)).toEqual(expect.arrayContaining(asked))
    // Closed with what was paid, and nothing is left to do.
    const closed = all.invoices.filter((i) => i.closed && i.closed < addDays(since, -1)).map((i) => i.job)
    expect(closed.length).toBeGreaterThan(20)
    expect(ids(view.orders).filter((id) => closed.includes(id))).toEqual([])
  })
  it('puts the copy of an owner together again, as if it was sent whole', async () => {
    const { view } = await page(olga), { rest, ...lists } = view.owner!
    const whole = await loadCurrent(pool, 'main', now, []), { rest: _, ...rows } = whole
    expect(lists).toEqual(rows)
    expect(rest).toEqual(whole.rest)
  })
  it('brings a job whole, with everything of it, when a page has it open', async () => {
    const { view } = await page(olga, ['j7'])
    const own = <T extends { job: string | null }>(rows: T[]) => rows.filter((r) => r.job === 'j7')
    for (const name of ['tasks', 'visits', 'notes', 'files'] as const) expect(own<{ job: string | null }>(view[name])).toEqual(own<{ job: string | null }>(all[name]))
    for (const name of ['estimates', 'invoices'] as const) expect(own<{ job: string | null }>(view.owner![name])).toEqual(own<{ job: string | null }>(all[name]))
    expect(view.owner!.payments.filter((p) => p.invoice === 'j7-i')).toHaveLength(1)
    expect(view.photos.filter((p) => p.visit.startsWith('j7-'))).toHaveLength(6)
    expect(view.older).toMatchObject({ here: ['j7'], jobs: (await page(olga)).view.older!.jobs })
  })
  it('gives a page from before everything, as before', async () => {
    const { view } = await before(olga)
    expect(view.owner).toEqual(await load())
    expect(view).not.toHaveProperty('older')
  })
})

describe('the older jobs, when somebody asks for them', () => {
  it('has all of them, once each, the last closed first', async () => {
    const seen = new Set<string>(), here = new Set(ids((await page(olga)).view.orders)), days: string[] = []
    let total = 1
    for (let skip = 0; skip < total; skip += 500) {
      const r = await older(olga, { skip })
      total = r.total
      expect(r.view.orders).toHaveLength(Math.min(50, total - skip))
      for (const o of r.view.orders) { expect(here.has(o.id) || seen.has(o.id)).toBe(false); seen.add(o.id); }
      const closed = r.view.orders.map((o) => o.closed!).sort()
      days.push(closed.at(-1)!, closed[0])
    }
    expect(total + here.size).toBe(5000)
    expect(days).toEqual([...days].sort().reverse())
  })
  it('finds one by its number, its title, its customer, a phone, a file, and without the accents', async () => {
    const found = async (...words: string[]) => ids((await older(olga, { words })).view.orders)
    expect(await found('a-1007')).toEqual(['j7'])
    expect(await found('Permit', '1007.pdf')).toEqual(['j1007'])
    expect(await found(...all.orders[1007].title.split(' '), 'customer', '503')).toEqual(['j1007'])
    expect(await found('816-555-0006', 'a-1006')).toEqual(['j6'])
    expect(await found('(816)', '5550006', 'a-1006')).toEqual(['j6'])
    expect(await found('nothing-has-this')).toEqual([])
    // The filter of Jobs only looks at what it shows.
    expect((await older(olga, { words: ['permit', '1007.pdf'], names: true })).total).toBe(0)
    expect(ids((await older(olga, { words: ['A-1007'], names: true })).view.orders)).toEqual(['j7'])
    // What a person writes is never a pattern.
    expect(await found('%')).toEqual([])
    await admin.query(`update orders set title = 'Reparación del portón' where company = 'main' and id = 'j7'`)
    expect(await found('reparacion', 'PORTÓN')).toEqual(['j7'])
    await admin.query(`update orders set title = $1 where company = 'main' and id = 'j7'`, [all.orders[7].title])
  })
  it('has the ones of a customer, of a person, of a week and with an invoice', async () => {
    expect(sorted((await older(olga, { place: 'p3' })).view.orders)).toEqual(['j6', 'j7'])
    expect((await older(olga, { who: 'cruz' })).total).toBe((await older(olga, {})).total)
    expect((await older(olga, { who: 'kim' })).total).toBe(0)
    const v = all.visits.find((x) => x.job === 'j7')!, { view } = await older(olga, { week: addDays(v.day, -3) })
    expect(ids(view.visits)).toContain(v.id)
    expect(view.visits.every((x) => x.day >= addDays(v.day, -3) && x.day <= addDays(v.day, 3))).toBe(true)
    const paid = await older(olga, { paid: true })
    const { rest } = (await page(olga)).view.owner!, papers = (s: State) => s.invoices.filter((i) => i.sent).length
    expect(rest!.bills).toBe(papers(all) - papers(await loadCurrent(pool, 'main', now, [])))
    expect([rest!.bills >= paid.total, paid.total > 4000]).toEqual([true, true])
    expect(paid.view.orders.every((o) => paid.view.owner!.invoices.some((i) => i.job === o.id))).toBe(true)
  })
  it('refuses a question that is written wrong', async () => {
    for (const bad of ['x', '%', encodeURIComponent('{"skip":-1}'), encodeURIComponent('{"sql":"x"}'), encodeURIComponent('{"place":"a b"}')]) expect((await ask(olga, { 'x-jobs': '', 'x-older': bad })).status).toBe(400)
  })
})

describe('what the others never learn', () => {
  /** An old job with something left to pay, for each reason. */
  const secret = () => { const asked = new Set(all.notes.filter((n) => n.unseen).map((n) => n.job)), open = new Set(all.orders.filter((o) => !isOpen(o) && o.closed! < addDays(since, -1) && !asked.has(o.id)).map((o) => o.id)); return page(olga).then(({ view }) => ids(view.orders).filter((id) => open.has(id))) }
  it('does not show a manager or the crew which old jobs still have something to pay or to bill', async () => {
    const jobs = await secret()
    expect(jobs.length).toBeGreaterThan(20)
    for (const email of [max, cruz]) {
      const { view, text } = await page(email)
      expect(view.orders.filter((o) => jobs.includes(o.id))).toEqual([])
      for (const id of jobs) expect(text).not.toContain(`"${id}"`)
      // They are among the older ones, like any other.
      const [one] = jobs, number = all.orders.find((o) => o.id === one)!.number
      expect(ids((await older(email, { words: [number] })).view.orders)).toEqual([one])
      expect(ids((await older(olga, { words: [number] })).view.orders)).toEqual([])
      expect(view.older!.jobs).toBe((await older(email, {})).total)
    }
  })
  it('sends them no price, no total and nothing about how the rest is counted', async () => {
    for (const email of [max, cruz]) for (const text of [(await page(email, ['j7'])).text, JSON.stringify(await older(email, {})), JSON.stringify(await older(email, { place: 'p3' }))])
      for (const word of ['"rest"', '"amount"', '"limit"', '"settled"', '"paper"', '"invoices"', '"estimates"', '"payments"', '"left"', '"bills"', 'Permit 0.pdf', 'Permit 6.pdf']) expect(text, word).not.toContain(word)
  })
  it('does not tell them which old jobs were billed, not even by how many there are', async () => {
    for (const email of [max, cruz]) for (const query of [{ paid: true }, { paid: true, words: ['A-1007'] }]) {
      const r = await ask(email, { 'x-jobs': '', 'x-older': encodeURIComponent(JSON.stringify(query)) })
      expect([r.status, await r.json()]).toEqual([400, { error: 'input' }])
    }
  })
  it('does not find a private file for them, not even by saying that there is one', async () => {
    expect((await older(olga, { words: ['permit', '1006.pdf'] })).total).toBe(1)
    for (const email of [max, cruz]) expect((await older(email, { words: ['permit', '1006.pdf'] })).total).toBe(0)
    expect(ids((await older(max, { words: ['permit', '1007.pdf'] })).view.orders)).toEqual(['j1007'])
  })
  it('gives the crew only their own older jobs, however they ask', async () => {
    const { view } = await page(kim, ['j7', 'j0'])
    expect([view.orders, view.notes, view.visits, view.files, view.photos, view.places]).toEqual([[], [], [], [], [], []])
    expect(view.older).toEqual({ jobs: 0, here: [], number: '', who: [] })
    for (const query of [{}, { place: 'p3' }, { who: 'cruz' }, { words: ['A-1007'] }, { week: all.visits.find((v) => v.job === 'j7')!.day }]) {
      const r = await older(kim, query)
      expect([r.total, r.view.orders, r.view.places, r.view.visits]).toEqual([0, [], [], []])
    }
    const picture = (email: string) => photo(new Request(`${site}/api/photo?id=j7-v2-0`, { headers: { 'x-email': email } }))
    expect([(await picture(cruz)).status, (await picture(kim)).status]).toEqual([200, 404])
    // A cancelled job leaves the crew, and it is not in their count.
    const off = all.orders.find((o) => o.stage === 'cancelled')!
    expect((await older(cruz, { words: [off.number] })).total).toBe(0)
    expect((await page(cruz)).view.older!.number).toBe('')
  })
  it('does not let a page ask for the older jobs without being in the company', async () => {
    expect((await ask('x@example.com', { 'x-jobs': '', 'x-older': '%7B%7D' })).status).toBe(401)
  })
})

// These change the company, so they come after the ones that count it.
describe('a rule that looks at more than one job', () => {
  const invoice = (id: string, job: string): Action => ({ do: 'saveDraft', id, invoice: { job, what: 'Extra', amount: 10, taxRate: null } })
  const job = (number: string, place: string) => ({ do: 'addOrder', id: `new-${number.trim()}-${place}`, order: { number, place, title: 'New', about: '', issued: today, crew: [], urgent: false, limit: null, note: '', quote: false, due: null }, tasks: [] }) satisfies Action
  it('never repeats the number of a job of one customer, also an older one', async () => {
    expect((await page(olga)).view.orders.some((o) => o.id === 'j7')).toBe(false)
    expect((await page(olga, [], job(' a-1007', 'p3'))).problem).toBe('sameNumber')
    expect((await page(olga, [], job('A-1007', 'p4'))).problem).toBeUndefined()
    expect((await page(max, [], { do: 'editOrder', id: 'new-A-1007-p4', set: { place: 'p3' } })).problem).toBe('sameNumber')
    expect((await page(max, [], { do: 'editOrder', id: 'new-A-1007-p4', set: { number: 'A-1006', place: 'p3' } })).problem).toBe('sameNumber')
    expect((await load()).orders.find((o) => o.id === 'new-A-1007-p4')).toMatchObject({ number: 'A-1007', place: 'p4' })
  })
  it('gives the next number of an invoice when the highest one is in an older job', async () => {
    // The last ones of the year are all in jobs that are not here.
    await admin.query(`begin; set local session_replication_role = replica; update invoices set number = '2026-900' where company = 'main' and id = 'j7-i'; commit`)
    const { view } = await page(olga)
    expect(view.owner!.invoices.some((i) => i.number === '2026-900')).toBe(false)
    const open = view.orders.find((o) => o.stage === 'open' && o.begun)!
    await page(olga, [], invoice('n1', open.id))
    const done = await page(olga, [], finishInvoice('n1', today)((await page(olga)).view.owner!))
    expect(done.problem).toBeUndefined()
    expect(done.view.owner!.invoices.find((i) => i.id === 'n1')!.number).toBe('2026-901')
  })
  it('never writes over something of an older job when an id comes again', async () => {
    const was = await load(), at = (s: State, job: string) => [s.orders.filter((o) => o.id === job), s.tasks.filter((t) => t.job === job), s.visits.filter((v) => v.job === job), s.notes.filter((n) => n.job === job), s.invoices.filter((i) => i.job === job), s.files.filter((f) => f.job === job)]
    const open = was.orders.find((o) => o.stage === 'open' && o.begun)!.id
    for (const action of [
      { do: 'addTask', id: 'j7-t0', job: open, what: 'Other' }, { do: 'comment', id: 'j7-c0', job: open, text: 'Other', private: false }, invoice('j7-i', open), { ...job('X-1', 'p4'), id: 'j7' },
      { do: 'planVisit', id: 'j7-v2', visit: { job: open, day: today, time: null, people: null, plan: '' } }, { do: 'addPayment', id: 'j7-i-pay', payment: { invoice: 'j9-i', day: today, amount: 1, how: '' } },
    ] as Action[]) await page(olga, [], action)
    const is = await load()
    expect(at(is, 'j7')).toEqual(at(was, 'j7'))
    expect(is.payments.find((p) => p.id === 'j7-i-pay')).toEqual(was.payments.find((p) => p.id === 'j7-i-pay'))
  })
  it('works on an older job, and it stays on the screen that opened it', async () => {
    const said = await page(olga, ['j11'], { do: 'comment', id: 'late', job: 'j11', text: 'They called again', private: false })
    expect(said.view.notes.some((n) => n.id === 'late')).toBe(true)
    // It changed today, so an owner has it without asking. For a manager it is as old as before.
    expect((await page(olga)).view.orders.some((o) => o.id === 'j11')).toBe(true)
    const manager = (await page(max)).view
    expect(manager.orders.some((o) => o.id === 'j11')).toBe(false)
    const { older: was } = manager, back = await page(max, ['j11'], { do: 'moveOrder', id: 'j11', to: 'working', day: today })
    expect(back.problem).toBeUndefined()
    expect(back.view.older).toMatchObject({ jobs: was!.jobs - 1, here: [] })
    expect((await page(max)).view.older).toEqual(back.view.older)
  })
  it('changes a payment of an older invoice, and the job comes back while it is owed', async () => {
    const collected = async () => moneyNow((await page(olga)).view.owner!, today).collected, paid = async (day: string) => { const s = await load(), cents = (rows: State['payments']) => rows.filter((p) => p.day.startsWith(day)).reduce((n, p) => n + Math.round(p.amount * 100), 0); return (cents(s.payments) - cents(s.refunds)) / 100 }
    expect(await collected()).toBe(await paid('2026'))
    const r = await page(olga, ['j13'], { do: 'removePayment', id: 'j13-i-pay' })
    expect(r.problem).toBeUndefined()
    const { owner } = (await page(olga)).view, i = owner!.invoices.find((x) => x.id === 'j13-i')!
    expect(balanceOf(owner!.payments, i)).toBe(toPayOf(i))
    expect(await collected()).toBe(await paid('2026'))
  })
  it('keeps both of two changes sent at once, on two older jobs', async () => {
    await Promise.all(['j17', 'j19'].map((id) => page(max, [], { do: 'comment', id: `both-${id}`, job: id, text: 'x', private: false })))
    expect((await load()).notes.filter((n) => n.id.startsWith('both-'))).toHaveLength(2)
  })
})

describe('a comment that nobody read in an older job', () => {
  it('keeps the job here until the last one was on a screen, and then it is one of the older ones again', async () => {
    const { view, today: day } = await page(max), { job, id: first } = view.notes.find((n) => n.unseen && view.orders.find((o) => o.id === n.job)!.closed! < addDays(since, -1))!, count = view.older!.jobs
    await page(cruz, [], { do: 'comment', id: 'second', job, text: 'And the gate?', private: false })
    const here = async (email: string) => { const { orders, notes } = (await page(email)).view; return [orders.some((o) => o.id === job), notes.filter((n) => n.job === job && n.unseen).map((n) => n.id)] }
    // The crew has the job as they do, and never learns why.
    const read = (...notes: string[]): Action => ({ do: 'seeComments', id: job, notes })
    expect([await here(max), await here(olga), await here(cruz)]).toEqual([[true, [first, 'second']], [true, [first, 'second']], [true, []]])
    expect(needsOf((await page(max)).view, day).find((n) => n.why === 'comment' && n.job === job)).toMatchObject({ note: 'second' })
    await page(max, [job], read('second'))
    expect([await here(max), await here(olga)]).toEqual([[true, [first]], [true, [first]]])
    expect(needsOf((await page(max)).view, day).find((n) => n.why === 'comment' && n.job === job)).toMatchObject({ note: first })
    // The page that has it open keeps it.
    expect((await page(max, [job], read(first))).view.orders.some((o) => o.id === job)).toBe(true)
    const last = await page(max, [job])
    expect([last.view.older!.here, last.view.older!.jobs, last.view.orders.some((o) => o.id === job)]).toEqual([[job], count + 1, true])
    expect([await here(max), await here(cruz)]).toEqual([[false, []], [false, []]])
  })
})

describe('more than one page of the older jobs that somebody searched', () => {
  it('has every one once, for an owner, a manager and the crew', async () => {
    const mine = new Set<string>(), here = ids((await page(olga)).view.orders)
    for (let skip = 0; mine.size < 274; skip += 50) for (const { id } of (await older(cruz, { skip })).view.orders) if (mine.size < 274 && !here.includes(id)) mine.add(id)
    const all = [...mine], groups = [['one', all.slice(0, 51)], ['two', all.slice(51, 151)], ['three', all.slice(151)]] as const
    for (const [word, some] of groups) await admin.query(`update orders set title = $1 where company = 'main' and id = any($2)`, [`Skylight ${word}`, some])
    for (const email of [olga, max, cruz]) for (const [word, some] of groups) {
      const found: string[] = [], words = ['skylight', word]
      let total = 1
      for (let turns = 0; found.length < total && turns < 9; turns++) { const r = await older(email, { words, skip: found.length }); total = r.total; expect(r.view.orders.length).toBe(Math.min(50, total - found.length)); found.push(...ids(r.view.orders)) }
      expect([word, total, [...found].sort()]).toEqual([word, some.length, [...some].sort()])
    }
  }, 60_000)
})

describe('money that went back in an older job', () => {
  it('finds the job by the refund, takes it away and counts right, before and after', async () => {
    const total = async (page: () => Promise<{ view: { owner: State | null } }>) => { const { collected, returned } = moneyNow((await page()).view.owner!, today); return [collected, returned] }
    const same = async () => { const now = await total(() => page(olga)); expect(now).toEqual(await total(() => before(olga))); return now }
    const [, was] = await same(), here = new Set(ids((await page(olga)).view.orders))
    const r = all.refunds.find((x) => x.day.startsWith('2026') && !here.has(all.invoices.find((i) => i.id === x.invoice)!.job))!
    expect((await page(olga, [], { do: 'removeRefund', id: r.id })).problem).toBeUndefined()
    expect((await load()).refunds.some((x) => x.id === r.id)).toBe(false)
    expect((await same())[1]).toBeCloseTo(was - r.amount, 2)
    const paid = all.payments.find((p) => p.invoice === r.invoice)!
    expect((await page(olga, [], { do: 'addRefund', id: 'too-much', refund: { invoice: r.invoice, day: today, amount: paid.amount + 0.01, how: '' } })).problem).toBe('overRefund')
    expect((await page(olga, [], { do: 'addRefund', id: 'again', refund: { invoice: r.invoice, day: today, amount: 5, how: '' } })).problem).toBeUndefined()
    expect((await same())[1]).toBeCloseTo(was - r.amount + 5, 2)
  }, 60_000)
})

describe('how much it reads and sends', () => {
  it('stays small, and says how small', async () => {
    const one = new pg.Pool({ connectionString: inject('url'), max: 1 }), clear = createWorkApi(one, auth, () => now), client = await one.connect()
    const read = () => (client as unknown as { connection: { stream: { bytesRead: number } } }).connection.stream.bytesRead
    client.release()
    const rows: Record<string, unknown>[] = []
    let n = 0
    const time = async (what: string, headers: Headed, action?: () => Action) => {
      const times: number[] = []
      let out = 0, size = 0
      for (let i = 0; i < 2; i++) {
        const from = read(), at = performance.now(), body = action && JSON.stringify(action())
        const text = await (await clear(new Request(`${site}/api/work`, { method: body ? 'POST' : 'GET', headers: { 'x-email': olga, ...headers, ...(body && { 'content-type': 'application/json' }) }, body }))).text()
        times.push(performance.now() - at); out = read() - from; size = text.length
      }
      rows.push({ what, 'KB out of the database': Math.round(out / 1000), 'KB of answer': Math.round(size / 1000), ms: Math.round(times.sort((a, b) => a - b)[0]) })
      return { out, size }
    }
    const say = () => ({ do: 'comment', id: `size-${n++}`, job: 'j4990', text: 'x', private: false }) as Action
    await time('before, a reading', {})
    await time('before, an action', {}, say)
    const reading = await time('now, a reading', { 'x-jobs': '' }), action = await time('now, an action', { 'x-jobs': '' }, say)
    await time('now, 50 older jobs', { 'x-jobs': '', 'x-older': encodeURIComponent('{}') })
    console.table(rows)
    await one.end()
    // Vercel stops an answer at 4.5 MB.
    for (const x of [reading, action]) { expect(x.size).toBeLessThan(2_200_000); expect(x.out).toBeLessThan(2_200_000) }
  }, 60_000)
})
