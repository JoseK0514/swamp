import pg from 'pg'
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest'
import { exportFiles } from '../src/export.ts'
import { seed } from '../src/domain/seed.ts'
import type { State } from '../src/domain/types.ts'
import { addCompany, load, locked, save } from './data.ts'
import { createExportApi } from './export.ts'
import { companyTables, watchedPool } from './test-db.ts'

const site = 'http://localhost:5173', today = '2026-06-15', now = () => Date.parse(`${today}T16:00:00Z`)
const elena = 'elena@example.com', dana = 'dana@example.com', marta = 'marta@example.com', otra = 'otra@example.com'

describe('/api/export', () => {
  const admin = new pg.Pool({ connectionString: inject('url') })
  let pool: pg.Pool
  const auth = { site, emailOf: async (h: Headers) => h.get('x-email') }
  const ask = (email: string | null, query = '', { max, method = 'GET', headers = {} }: { max?: number; method?: string; headers?: Record<string, string> } = {}) =>
    createExportApi(pool, auth, now, max)(new Request(`${site}/api/export?lang=en${query}`, { method, headers: { ...(email && { 'x-email': email }), ...headers } }))
  /** The other company has the same ids, and words of its own. */
  const other = (s = seed(today)): State => ({ ...s, people: s.people.map((p) => ({ ...p, email: p.id === 'elena' ? otra : null })), places: s.places.map((p) => ({ ...p, name: `OTHER ${p.name}` })), files: [], links: [] })

  beforeEach(async () => {
    pool ??= watchedPool(inject('url'), await companyTables(admin))
    await admin.query('truncate companies cascade')
    for (const [id, state] of Object.entries<State>({ main: seed(today), two: other() })) {
      await addCompany(admin, { id, name: id })
      await locked(admin, id, async (db) => save(db, id, await load(db, id), state))
    }
  })
  afterAll(() => Promise.all([pool.end(), admin.end()]))

  it('gives an owner one file to download, that nobody keeps on the way', async () => {
    expect(await (await ask(elena, '&check=1')).json()).toEqual({ name: 'example-repair-co-everything.zip', fits: true })
    const r = await ask(elena, '&year=2026&company=main'), data = Buffer.from(await r.arrayBuffer())
    expect([r.status, ...['content-type', 'content-disposition', 'cache-control', 'x-content-type-options'].map((h) => r.headers.get(h))]).toEqual([200, 'application/zip', 'attachment; filename="example-repair-co-2026.zip"', 'private, no-store', 'nosniff'])
    expect([data.readUInt32LE(0), data.readUInt16LE(data.length - 12)]).toEqual([0x04034b50, 6])
  })
  it('has what the database has, a refund and a closed invoice too', async () => {
    await admin.query(`update invoices set void = true, closed = '2026-06-14' where company = 'main' and id = 'i3'`)
    await admin.query(`insert into refunds (company, id, invoice, day, amount, how) values ('main', 'r', 'i3', '2026-06-15', 200, 'Check 7')`)
    const files = exportFiles(await load(pool, 'main'), null, today, 'en')
    expect(files.at(-1)!.text).toContain('2026-06-15,"Refund","Invoice 2026-013"')
    expect(files[3].text).toMatch(/"Invoice 2026-013".*"Closed",2026-06-14/)
  })
  it('refuses a manager, the crew, somebody without a session and somebody who left, and says nothing', async () => {
    for (const query of ['', '&check=1', '&year=2026', '&year=wrong']) for (const [email, status, error] of [[dana, 403, 'notAllowed'], [marta, 403, 'notAllowed'], [null, 401, 'signed-out'], ['nobody@example.com', 401, 'left']] as const) {
      const r = await ask(email, query)
      expect([r.status, await r.json(), r.headers.get('content-disposition')], `${email} ${query}`).toEqual([status, { error }, null])
    }
    await admin.query(`update people set active = false where company = 'main' and id = 'elena'`)
    expect((await ask(elena)).status).toBe(401)
  })
  it('never gives the lists of another company', async () => {
    for (const company of ['two', 'nothing']) expect((await ask(elena, `&company=${company}`)).status, company).toBe(401)
    expect((await ask(elena, '', { headers: { 'x-company': 'two' } })).status).toBe(401)
    const mine = exportFiles(await load(pool, 'main'), null, today, 'en'), theirs = exportFiles(await load(pool, 'two'), null, today, 'en')
    expect([JSON.stringify(mine).includes('OTHER'), JSON.stringify(theirs).includes('OTHER')]).toEqual([false, true])
    expect((await ask(otra, '&company=two&check=1')).status).toBe(200)
  })
  it('only reads, and only what was asked well', async () => {
    for (const method of ['POST', 'PUT', 'DELETE']) expect((await ask(elena, '', { method })).status).toBe(405)
    for (const year of ['', '26', '2026-01', "2026' or 1=1", '20266']) expect((await ask(elena, `&year=${encodeURIComponent(year)}`)).status, year).toBe(400)
  })
  it('says before the download that it is too big for one answer', async () => {
    expect(await (await ask(elena, '&check=1', { max: 100 })).json()).toMatchObject({ fits: false })
    const r = await ask(elena, '', { max: 100 })
    expect([r.status, await r.json()]).toEqual([413, { error: 'size' }])
  })
})
