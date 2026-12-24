import pg from 'pg'
import { afterAll, beforeEach, describe, expect, inject, it, vi } from 'vitest'
import type { Action } from '../src/domain/actions.ts'
import { seed } from '../src/domain/seed.ts'
import { createPhotoApi, createWorkApi, type Reply } from './api.ts'
import { createAuth } from './auth.ts'
import { load, locked, save } from './data.ts'
import { createAuthApi } from './site.ts'

const pool = new pg.Pool({ connectionString: inject('url') })
const site = 'http://localhost:5173'
const now = Date.parse('2026-06-15T16:00:00Z')
const today = '2026-06-15'
/** Stands in for the session: the header says who it is. */
const auth = { site, emailOf: async (h: Headers) => h.get('x-email') }
const work = createWorkApi(pool, auth, () => now)
const photo = createPhotoApi(pool, auth, () => now)
const elena = 'elena@example.com', marta = 'marta@example.com', ivan = 'ivan@example.com'

const get = (email?: string) => work(new Request(`${site}/api/work`, { headers: email ? { 'x-email': email } : {} }))
const post = (email: string, action: unknown, headers = {}) => work(new Request(`${site}/api/work`, { method: 'POST', headers: { 'x-email': email, 'content-type': 'application/json', ...headers }, body: JSON.stringify(action) }))
const send = async (email: string, action: Action) => (await (await post(email, action)).json()) as Reply

beforeEach(async () => {
  await pool.query('truncate settings, people, places, orders, tasks, visits, photos, estimates, invoices, payments, auth_users, auth_links, auth_attempts cascade')
  await locked(pool, async (db) => save(db, await load(db), seed(today)))
})
afterAll(() => pool.end())

describe('saving', () => {
  it('gives back exactly what was saved', async () => expect(await load(pool)).toEqual(seed(today)))
  it('keeps both of two changes sent at once, and never repeats an invoice number', async () => {
    for (const id of ['d1', 'd2']) await send(elena, { do: 'saveDraft', id, invoice: { job: 'o7', what: 'Prueba', amount: 10.1, taxRate: 11.5 } })
    await Promise.all(['d1', 'd2'].map((id) => send(elena, { do: 'sendInvoice', id, day: today })))
    const numbers = (await load(pool)).invoices.filter((i) => i.id.startsWith('d')).map((i) => i.number)
    expect(numbers.sort()).toEqual(['2026-014', '2026-015'])
  })
  it('never lets two estimates of one job wait at once', async () => {
    for (const id of ['x1', 'x2']) await send(elena, { do: 'saveEstimate', id, estimate: { job: 'o12', what: 'Prueba', amount: 10, taxRate: null } })
    const answers = await Promise.all(['x1', 'x2'].map((id) => send(elena, { do: 'sendEstimate', id, day: today })))
    expect(answers.map((a) => a.problem).sort()).toEqual(['pending', undefined])
  })
  it('starts a job when its estimate is approved', async () => {
    await send(elena, { do: 'answerEstimate', id: 'e2', answer: 'approved', day: today, who: 'Luis' })
    const s = await load(pool)
    expect(s.orders.find((o) => o.id === 'o11')).toMatchObject({ quote: true, started: today })
    expect(s.estimates.find((e) => e.id === 'e2')).toMatchObject({ answer: 'approved', answered: today, who: 'Luis' })
  })
  it('saves one payment when the phone sends it twice at once', async () => {
    const pay: Action = { do: 'addPayment', id: 'x1', payment: { invoice: 'i3', day: today, amount: 100, how: '' } }
    await Promise.all([send(elena, pay), send(elena, pay)])
    expect((await load(pool)).payments.filter((p) => p.id === 'x1')).toHaveLength(1)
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
    await send(elena, { do: 'savePerson', id: 'marta', person: { name: 'Marta', email: marta, role: 'crew', active: false } })
    expect((await get(marta)).status).toBe(401)
    expect((await post(marta, { do: 'setTask', id: 'o1-t3', done: true })).status).toBe(401)
  })
  it('refuses a change that another website sends', async () => {
    expect((await post(elena, { do: 'reopenOrder', id: 'o7' }, { origin: 'https://evil.example' })).status).toBe(403)
    expect((await post(elena, { do: 'reopenOrder', id: 'o7' }, { 'content-type': 'text/plain' })).status).toBe(415)
  })
})

describe('the crew', () => {
  it('never receives a price, in a reading, after a change or after a refusal', async () => {
    await pool.query(`update orders set "limit" = 98765, note = 'SECRETO'; update invoices set amount = 98765, what = 'SECRETO'; update estimates set amount = 98765, what = 'SECRETO', who = 'SECRETO'`)
    const texts = [await (await get(marta)).text(), await (await post(marta, { do: 'setTask', id: 'o1-t3', done: true })).text(), await (await post(marta, { do: 'closeOrder', id: 'o1', day: today })).text()]
    for (const text of texts) expect(text).not.toMatch(/98765|SECRETO|taxRate|estimates|@example/)
    expect(JSON.parse(texts[2]).problem).toBe('notAllowed')
    expect(await (await get(elena)).text()).toMatch(/98765/)
  })
})

describe('what a phone sends', () => {
  it.each<[string, unknown]>([
    ['unknown action', { do: 'dropEverything' }],
    ['name from the prototype', { do: 'constructor' }],
    ['extra field', { do: 'askReview', id: 'o1', stage: 'done' }],
    ['stage hidden in an edit', { do: 'editOrder', id: 'o1', set: { stage: 'done' } }],
    ['date that does not exist', { do: 'closeOrder', id: 'o1', day: '2026-02-30' }],
    ['half a cent', { do: 'addPayment', id: 'x', payment: { invoice: 'i3', day: today, amount: 1.005, how: '' } }],
    ['negative amount', { do: 'saveDraft', id: 'x', invoice: { job: 'o7', what: 'a', amount: -5, taxRate: null } }],
    ['empty report', { do: 'reportVisit', id: 'x', job: 'o1', day: today, people: ['marta'], report: '  ', tasks: [] }],
  ])('refuses: %s', async (_, action) => expect((await post(elena, action)).status).toBe(400))
})

describe('photos', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
  const add = (email: string, visit: string, body: Buffer = jpeg) => photo(new Request(`${site}/api/photo?id=f1&visit=${visit}`, { method: 'POST', headers: { 'x-email': email, 'content-type': 'image/jpeg' }, body: new Uint8Array(body) }))
  const see = (email: string) => photo(new Request(`${site}/api/photo?id=f1`, { headers: { 'x-email': email } }))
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
})

describe('signing in', () => {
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
    for (let i = 0; i < 8; i++) await ask(marta)
    const toMarta = links.length
    await ask(elena)
    expect(toMarta).toBe(5)
    expect(links.at(-1)![0]).toBe(elena)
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
