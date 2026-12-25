import pg from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, inject, it, vi } from 'vitest'
import { act, type Action } from '../src/domain/actions.ts'
import type { LinkAnswer, PaperReply } from '../src/domain/paper.ts'
import { finishEstimate } from '../src/domain/test-paper.ts'
import { nowFor } from '../src/domain/time.ts'
import type { State } from '../src/domain/types.ts'
import { load, locked, save } from './data.ts'
import type { Mail } from './mail.ts'
import { createPaperApi } from './paper.ts'
import { fillExample } from './postgres.ts'
import { companyTables, watchedPool } from './test-db.ts'

const admin = new pg.Pool({ connectionString: inject('url') })
const pool = watchedPool(inject('url'), await companyTables(admin))
const site = 'http://localhost:5173', start = Date.parse('2026-06-15T16:00:00Z')
let now = start, visitor = 0
const mails: Mail[] = []
let tell = async (mail: Mail) => void mails.push(mail)
const paper = createPaperApi(pool, { site, secret: 'made-up-secret-for-the-tests', tell: (m) => tell(m) }, () => now)

const key = (n: number) => String(n).padStart(32, '0')
/** E2026-002, shared and waiting, and an invoice. */
const OPEN = key(2), INVOICE = key(5)
/** Each request comes from another address unless it says one, so the limit counts only where a test wants it. */
const ask = (k: string | null, body?: unknown, headers: Record<string, string> = {}, method = body === undefined ? 'GET' : 'POST') =>
  paper(new Request(`${site}/api/paper`, { method, headers: { ...(k !== null && { 'x-paper-key': k }), 'x-real-ip': `10.1.${++visitor >> 8}.${visitor & 255}`, ...(body !== undefined && { 'content-type': 'application/json', origin: site }), ...headers }, ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }) }))
const read = async (r: Response | Promise<Response>) => (await (await r).json()) as PaperReply
const answer = (more: Partial<LinkAnswer> = {}) => ({ do: 'answer', id: 'a1', answer: 'approved', name: 'Rose Example', said: '', total: 0, ...more })
const byOwner = (...actions: (Action | ((s: State) => Action))[]) => locked(pool, 'main', async (db) => {
  for (const a of actions) {
    const before = await load(db, 'main'), r = act(before, before.people[0], typeof a === 'function' ? a(before) : a, nowFor(before, now))
    if (!r.ok) throw new Error(r.problem)
    await save(db, 'main', before, r.state)
  }
})
const estimate = async (id = 'e2') => (await load(pool, 'main')).estimates.find((e) => e.id === id)!
const link = async (k = OPEN) => (await load(pool, 'main')).links.find((l) => l.key === k)!
let total = 0

beforeEach(async () => {
  now = start
  mails.length = 0
  tell = async (mail) => void mails.push(mail)
  await admin.query('truncate companies, tries cascade')
  await fillExample(pool, now)
  total = (await estimate()).paper!.total
})
afterEach(() => void vi.restoreAllMocks())
afterAll(() => Promise.all([pool.end(), admin.end()]))

describe('opening a link', () => {
  it('gives the paper, with no id, no key and nothing private', async () => {
    const response = await ask(OPEN), text = await response.text()
    expect([response.status, response.headers.get('cache-control'), response.headers.get('x-content-type-options')]).toEqual([200, 'no-store', 'nosniff'])
    expect(JSON.parse(text)).toMatchObject({ paper: { kind: 'estimate', state: 'pending', number: 'E2026-002', body: { total } } })
    expect(text).not.toMatch(new RegExp(`${OPEN}|"id"|"o11"|"e2"|elena|@example\\.com|"key"|"invoice":`))
  })
  it('says that nothing more is due once the job closed, and what went back', async () => {
    expect((await read(ask(INVOICE))).paper).toMatchObject({ state: 'partial', body: { left: 1325.2 } })
    await byOwner({ do: 'closeOrder', id: 'o9', seen: { paid: 1200, owed: 1325.2 } }, { do: 'addRefund', id: 'r1', refund: { invoice: 'i3', day: '2026-06-15', amount: 200, how: 'SECRET' } })
    const text = await (await ask(INVOICE)).text()
    expect(JSON.parse(text)).toMatchObject({ paper: { state: 'closed', body: { total: 2525.2, payments: [{ amount: 1200 }], dropped: 1325.2, left: 0, returned: [{ day: '2026-06-15', amount: 200 }] } } })
    expect(text).not.toMatch(/SECRET|"id"|"how"|"r1"|"i3"/)
  })
  it('answers the same for a wrong key, one that nobody has, one that stopped and none', async () => {
    await byOwner({ do: 'stopLink', id: 'l3' })
    const answers = await Promise.all([ask('x'), ask(key(99)), ask(key(3)), ask(null)].map(async (r) => { const a = await r; return [a.status, await a.text(), [...a.headers].filter(([h]) => h !== 'date').sort()] }))
    for (const a of answers) expect(a).toEqual(answers[0])
    expect(answers[0].slice(0, 2)).toEqual([404, '{"error":"link"}'])
    // The same for whoever tries to answer or to open it.
    for (const k of ['x', key(99), key(3)]) for (const body of [{ do: 'open' }, answer({ total })]) expect((await ask(k, body)).status).toBe(404)
  })
  it('is not Opened because something read it, and stays Opened when an owner shares it at the same time', async () => {
    await read(ask(OPEN))
    expect((await link()).opened).toBeNull()
    await Promise.all([ask(OPEN, { do: 'open' }), byOwner({ do: 'markShared', id: 'l2' })])
    const first = await link()
    expect([first.opened, first.shared]).toEqual([new Date(now).toISOString(), new Date(now).toISOString()])
    now += 60_000
    await ask(OPEN, { do: 'open' })
    expect((await link()).opened).toBe(first.opened)
  })
  it('counts the visits of one address, and forgets them after a minute', async () => {
    const from = { 'x-real-ip': '10.9.9.9' }
    for (let i = 0; i < 60; i++) expect((await ask(OPEN, undefined, from)).status).toBe(200)
    const slow = await ask(OPEN, undefined, from)
    expect([slow.status, slow.headers.get('retry-after'), await slow.text()]).toEqual([429, '60', '{"error":"slow"}'])
    expect((await ask(OPEN)).status).toBe(200)
    now += 61_000
    expect((await ask(OPEN, undefined, from)).status).toBe(200)
    // The address itself is nowhere.
    expect(JSON.stringify((await admin.query('select * from tries')).rows)).not.toContain('10.9.9.9')
  })
  it('refuses another website, a big body, another method and words that it does not know', async () => {
    const all = await Promise.all([
      ask(OPEN, { do: 'open' }, { origin: 'https://evil.example' }), ask(OPEN, { do: 'open' }, { 'content-type': 'text/plain' }), ask(OPEN, 'x'.repeat(8001)), ask(OPEN, undefined, {}, 'DELETE'),
      ask(OPEN, { do: 'close' }), ask(OPEN, answer({ total, answer: 'withdrawn' as never })), ask(OPEN, { ...answer({ total }), day: '2020-01-01' }), ask(OPEN, answer({ total, name: ' ' })), ask(OPEN, answer({ total, answer: 'changes' })), ask(INVOICE, answer({ total })),
    ])
    expect(all.map((r) => r.status)).toEqual([403, 415, 413, 405, 400, 400, 400, 400, 400, 400])
    expect((await estimate()).answer).toBeNull()
  })
})

describe('an answer', () => {
  it('is saved once when two phones answer at the same moment', async () => {
    const [a, b] = await Promise.all([read(ask(OPEN, answer({ total }))), read(ask(OPEN, answer({ id: 'a2', answer: 'declined', name: '', total })))])
    expect([a.problem, b.problem].sort()).toEqual(['closed', undefined])
    const s = await load(pool, 'main'), e = s.estimates.find((x) => x.id === 'e2')!
    expect([a.paper.state, b.paper.state]).toEqual([e.answer, e.answer])
    expect(s.notes.filter((n) => n.data?.code === 'answer' && n.data.number === 'E2026-002')).toHaveLength(1)
    expect(mails).toHaveLength(1)
  })
  it('starts the job once when an owner records it at the same moment', async () => {
    const hand: Action = { do: 'answerEstimate', id: 'e2', answer: 'approved', day: '2026-06-15', who: 'Luis' }
    const [r] = await Promise.all([read(ask(OPEN, answer({ total }))), byOwner(hand)])
    expect([undefined, 'closed']).toContain(r.problem)
    const s = await load(pool, 'main')
    expect(s.orders.find((o) => o.id === 'o11')!.started).toBe('2026-06-15')
    expect(s.notes.filter((n) => n.job === 'o11' && n.data?.code === 'moved')).toHaveLength(1)
  })
  it('that comes again gets the same reply, and another total does not count', async () => {
    expect((await read(ask(OPEN, answer({ total: total + 1 })))).problem).toBe('changed')
    const first = await read(ask(OPEN, answer({ total }))), again = await read(ask(OPEN, answer({ total })))
    expect(first).toMatchObject({ paper: { state: 'approved', body: { answer: { is: 'approved', who: 'Rose Example', day: '2026-06-15' } } } })
    expect(again).toEqual(first)
    expect(await estimate()).toMatchObject({ who: 'Rose Example', linkAt: new Date(now).toISOString(), unseen: true })
    expect((await load(pool, 'main')).notes.at(-2)).toMatchObject({ id: 'a1', by: null, private: true })
    expect(mails).toHaveLength(1)
  })
  it('sends the owners one email without the amount, the name or the words', async () => {
    expect((await ask(OPEN, answer({ name: 'Rose \ud83d', total }))).status).toBe(400)
    await ask(OPEN, answer({ answer: 'changes', name: 'Rose Example', said: 'PRIVATE WORDS', total }))
    expect(mails).toHaveLength(1)
    expect([mails[0].to, mails[0].subject]).toEqual([['elena@example.com'], 'NEVORA Field: E2026-002 changes requested / piden un cambio'])
    expect(mails[0].text).toContain(site)
    expect(JSON.stringify(mails[0])).not.toMatch(new RegExp(`PRIVATE|Rose|\\$|${total}|${OPEN}|#`))
  })
  it('arrives well when the email fails, and nothing private is in the log', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    tell = async () => { throw new Error('no email today') }
    const r = await ask(OPEN, answer({ total }))
    expect([r.status, (await estimate()).answer]).toEqual([200, 'approved'])
    // And when the database fails, whoever reads the log learns nothing about the customer.
    const broken = createPaperApi(new pg.Pool({ connectionString: 'postgres://user:SECRET@127.0.0.1:1/x' }), { site, secret: 'x', tell: () => {} })
    const down = await broken(new Request(`${site}/api/paper`, { headers: { 'x-paper-key': OPEN } }))
    expect([down.status, await down.text()]).toEqual([500, '{"error":"server"}'])
    expect(said).toHaveBeenCalled()
    expect(JSON.stringify(said.mock.calls)).not.toMatch(new RegExp(`${OPEN}|Rose|SECRET`))
  })
  it('does not reach a link that an owner stopped', async () => {
    await byOwner({ do: 'stopLink', id: 'l2' })
    expect((await ask(OPEN, answer({ total }))).status).toBe(404)
    expect((await estimate()).answer).toBeNull()
  })
})

describe('two prices', () => {
  it('leave one waiting, whichever draft came first, and the other link says that it was replaced', async () => {
    const draft = (id: string, amount: number): Action => ({ do: 'saveEstimate', id, estimate: { job: 'o12', what: 'x', amount, taxRate: null } })
    await byOwner(draft('a', 100), draft('b', 200), finishEstimate('b', '2026-06-15'), finishEstimate('a', '2026-06-15'))
    const s = await load(pool, 'main'), of = (id: string) => s.links.find((l) => l.estimate === id)!.key
    expect((await admin.query(`select id from estimates where company = 'main' and job = 'o12' and sent is not null and answer is null`)).rows).toEqual([{ id: 'a' }])
    expect(await read(ask(of('b')))).toMatchObject({ paper: { state: 'replaced', body: null } })
    expect((await read(ask(of('b'), answer({ total: 200 })))).problem).toBe('closed')
    expect((await read(ask(of('a'), answer({ total: 100 })))).paper.state).toBe('approved')
  })
})
