import { execFile } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gunzipSync, gzipSync } from 'node:zlib'
import pg from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, inject, it, vi } from 'vitest'
import { MAX_STORE } from '../src/domain/files.ts'
import { applyFiles } from './apply.ts'
import { createCopyApi, nameOf, oldCopies, type Setup } from './copies.ts'
import { makeCopy, readCopy, restore } from './copy.ts'
import { load } from './data.ts'
import type { Mail } from './mail.ts'
import { createPhotoApi } from './photos.ts'
import { fillExample } from './postgres.ts'

const admin = new pg.Pool({ connectionString: inject('url') })
const at = (name: string) => inject('url').replace(/\/postgres$/, `/${name}`)
const start = Date.parse('2026-06-15T09:20:00Z'), today = '2026-06-15'
let now = start
const folder = mkdtempSync(join(tmpdir(), 'nevora-field-copy-'))
/** A database of its own for each test, and an empty one to restore in. */
const open = async (name: string) => {
  await admin.query(`drop database if exists ${name} with (force)`)
  // As the real one. The temporary Postgres has no language of its own.
  await admin.query(`create database ${name} encoding 'UTF8' template template0`)
  const pool = new pg.Pool({ connectionString: at(name) })
  pool.on('error', () => {})
  return pool
}
let pool: pg.Pool, empty: pg.Pool
const using = async <T>(of: pg.Pool, work: (db: pg.PoolClient) => Promise<T>) => { const db = await of.connect(); try { return await work(db) } finally { db.release() } }

const kept = new Map<string, Buffer>(), copies = new Map<string, Buffer>(), mails: Pick<Mail, 'subject' | 'text'>[] = []
const good: Setup = {
  secret: 'made-up-secret',
  storage: { write: async (key, _type, data) => void kept.set(key, data), read: async (key) => kept.get(key) ?? null, remove: async (key) => void kept.delete(key) },
  copies: {
    list: async () => [...copies].map(([name, data]) => ({ name, size: data.length })), write: async (name, data) => void copies.set(name, data),
    read: async (name) => copies.get(name) ?? null, remove: async (names) => { for (const name of names) copies.delete(name) },
  },
  tell: async (mail) => void mails.push(mail),
}
const call = async (change: Partial<Setup> = {}, headers: Record<string, string> = { authorization: 'Bearer made-up-secret' }, method = 'GET') => {
  const r = await createCopyApi(pool, { ...good, ...change }, () => now)(new Request('http://localhost/api/copy', { method, headers }))
  return { status: r.status, said: (await r.json()) as Record<string, unknown> }
}
const down = () => Promise.reject(new Error('the storage is down'))
/** Every table with every column, as text. */
const all = async (of: pg.Pool, leave: RegExp) => {
  const { rows } = await of.query(`select tablename as name from pg_tables where schemaname = 'public' order by 1`)
  const out: Record<string, string[]> = {}
  for (const { name } of rows) if (!leave.test(name)) out[name] = (await of.query(`select t::text as line from "${name}" t`)).rows.map((r) => r.line).sort()
  return out
}

let log: ReturnType<typeof vi.spyOn>
beforeEach(async () => {
  now = start
  for (const m of [kept, copies]) m.clear()
  mails.length = 0
  log = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
  ;[pool, empty] = [await open('copied'), await open('restored')]
  await using(pool, (db) => applyFiles(db))
  await fillExample(pool, start)
})
afterEach(async () => { vi.restoreAllMocks(); await Promise.all([pool.end(), empty.end()]) })
afterAll(async () => { rmSync(folder, { recursive: true }); await admin.end() })

/** What the example does not have: odd values, old columns, a sign-in, a picture of each kind. */
const odd = () => pool.query(`
  update orders set days = 9, due = null, first = null, about = E'Dos líneas\\n"y" \\\\ \\u2028 🛠', "limit" = 9999999.99 where company = 'main' and id = 'o1';
  update notes set at = '2026-06-15 10:11:12.123456+00' where company = 'main' and id = (select min(id) from notes where company = 'main');
  update orders set crew = '{"a,b","c\\"d"}' where company = 'other' and id = 'o1';
  update invoices set void = true, closed = '2026-06-15' where company = 'main' and id = (select min(invoice) from payments where company = 'main');
  insert into refunds (company, id, invoice, day, amount, how) select 'main', 'back', min(invoice), '2026-06-15', 0.01, 'Check' from payments where company = 'main';
  insert into photos (company, id, visit, size, data) select 'main', 'old' || n, 'v3', 4, decode('ffd8ff0' || n, 'hex') from generate_series(1, 7) n;
  insert into auth_users (id, name, email, "emailVerified") values ('u', 'Elena', 'elena@example.com', true);
  insert into auth_sessions (id, "expiresAt", token, "updatedAt", "userId") values ('s', now(), 'SESSION-TOKEN', now(), 'u');
  insert into auth_links (id, identifier, value, "expiresAt") values ('l', 'LINK-HASH', 'x', now());
  insert into tries (bucket, count, until) values ('VISITOR', 1, now())`)

describe('the daily copy', () => {
  it('copies, restores in an empty database, and every table is the same', async () => {
    await odd()
    const { status, said } = await call()
    expect([status, said.ok, said.waiting, [...copies.keys()]]).toEqual([200, true, 0, [nameOf(today)]])
    const data = copies.get(nameOf(today))!
    const done = await using(empty, (db) => restore(db, data))
    expect(done).toMatchObject({ lost: 0, ran: [] })
    // Row by row, all but the sign-in. A picture is in the storage, so its bytes are the only thing that does not come back to the row.
    await pool.query('update photos set data = null')
    const leave = /^(auth_|tries|applied)/, [was, is] = [await all(pool, leave), await all(empty, leave)]
    expect(is).toEqual(was)
    expect(Object.keys(was)).toEqual(['companies', 'estimates', 'files', 'invoices', 'links', 'notes', 'orders', 'payments', 'people', 'photos', 'places', 'refunds', 'settings', 'strays', 'tasks', 'visits'])
    expect(done.tables.reduce((n, t) => n + t.rows, 0)).toBe(said.rows)
    for (const company of ['main', 'other']) expect(await load(empty, company)).toEqual(await load(pool, company))
    for (const lines of Object.values(await all(empty, /^(?!auth_|tries)/))) expect(lines).toEqual([])
    // The restored one goes on: new rows keep their order, its functions work, and the photos open.
    const last = async () => (await empty.query(`insert into companies (id, name) values ('new', 'New') on conflict do nothing; insert into people (company, id, name, role, active) values ('new', gen_random_uuid(), 'x', 'crew', true) returning seq, (select max(seq) from people) as before`) as unknown as pg.QueryResult[])[1].rows[0]
    const { seq, before } = await last()
    expect(Number(seq)).toBeGreaterThan(Number(before))
    await expect(empty.query(`update estimates set amount = 1 where sent is not null`)).rejects.toThrow('finished paper')
    const see = createPhotoApi(empty, { site: 'http://localhost', emailOf: async () => 'elena@example.com' }, () => now, good.storage)
    expect(Buffer.from(await (await see(new Request('http://localhost/api/photo?id=old3&company=main'))).arrayBuffer())).toEqual(Buffer.from('ffd8ff03', 'hex'))
  })
  it('has nothing of the sign-in, and no picture', async () => {
    await odd()
    await call()
    const text = gunzipSync(copies.get(nameOf(today))!).toString()
    expect(text).not.toMatch(/SESSION-TOKEN|LINK-HASH|VISITOR|auth_|ffd8ff/)
    expect(text).toContain('photo-')
  })
  it('is from one moment, whatever is saved meanwhile', async () => {
    const real = pool.connect.bind(pool), counts = async () => (await pool.query('select (select count(*)::int from orders) as orders, (select count(*)::int from visits) as visits')).rows[0]
    const before = await counts()
    const slow = { connect: async () => {
      const db = await real(), query = db.query.bind(db)
      let sent = false
      db.query = (async (text: string, ...rest: unknown[]) => {
        const r = await (query as (...a: unknown[]) => unknown)(text, ...rest)
        // Between two tables, somebody saves a visit and deletes another.
        if (!sent && text.includes('from "companies"')) { sent = true; await pool.query(`insert into visits (company, id, job, day, people, plan) values ('main', 'late', 'o1', '2026-06-15', '{}', ''); delete from notes`) }
        return r
      }) as typeof db.query
      return db
    } } as unknown as pg.Pool
    const copy = readCopy(await makeCopy(slow, now))
    expect([copy.rowsOf('visits').length, copy.rowsOf('orders').length]).toEqual([before.visits, before.orders])
    expect(copy.rowsOf('notes').length).toBeGreaterThan(0)
    expect((await counts()).visits).toBe(before.visits + 1)
  })
  it('gives the pictures from before a second place, and leaves them in the database', async () => {
    await odd()
    await call()
    const { rows } = await pool.query(`select data, key from photos order by id`)
    expect(rows.map((r) => kept.get(r.key)!.equals(r.data))).toEqual(Array(7).fill(true))
    expect([kept.size, (await pool.query('select 1 from strays')).rowCount]).toEqual([7, 0])
    await pool.query(`delete from visits where company = 'main' and id = 'v3'`)
    now = Date.now() + 25 * 3600_000
    await call()
    expect(kept.size).toBe(0)
  })
  it('says which pictures have no second place yet, and restores the rest', async () => {
    await odd()
    await call({ storage: { ...good.storage!, write: down } })
    expect(await using(empty, (db) => restore(db, copies.get(nameOf(today))!))).toMatchObject({ lost: 7 })
    expect(mails[0].text).toContain('The copy of today is there, but something needs you: pictures')
  })
})

describe('/api/copy', () => {
  it('does nothing without its variables, and says so', async () => {
    expect([await call({ secret: undefined }), await call({ copies: null, storage: null })]).toEqual([{ status: 503, said: { copy: 'off', missing: ['CRON_SECRET'] } }, { status: 503, said: { copy: 'off', missing: ['BLOB_STORE_ID'] } }])
    expect(log).toHaveBeenCalledWith('nevora-field: there is no daily copy. Missing:', 'CRON_SECRET')
    expect(copies.size).toBe(0)
  })
  it('opens only with the secret', async () => {
    for (const headers of [{}, { authorization: '' }, { authorization: 'Bearer ' }, { authorization: 'Bearer made-up-secreT' }, { authorization: 'made-up-secret' }, { 'x-email': 'elena@example.com' }] as Record<string, string>[]) expect((await call({}, headers)).status).toBe(401)
    expect((await call({}, undefined, 'POST')).status).toBe(405)
    expect(copies.size).toBe(0)
  })
  it('makes one a day, also when it is called twice at once, and writes again one that is not whole', async () => {
    const both = await Promise.all([call(), call()])
    expect(both.map((r) => r.status)).toEqual([200, 200])
    const first = copies.get(nameOf(today))!
    now += 60_000
    await call()
    expect([copies.size, copies.get(nameOf(today))]).toEqual([1, first])
    copies.set(nameOf(today), first.subarray(0, 900))
    expect((await call()).status).toBe(200)
    expect(readCopy(copies.get(nameOf(today))!).at).toBe(new Date(now).toISOString())
  })
  it('writes once a month that it works, and every time that it does not', async () => {
    await call()
    now += 86400_000
    await call()
    expect(mails.map((m) => m.subject)).toEqual(['NEVORA Field: the daily copies work (2026-06-15)'])
    now += 86400_000
    await call({ copies: { ...good.copies!, write: down } })
    expect(mails[1].subject).toContain('needs you')
    expect(mails[1].text).toContain('There is no copy of today: copy')
    expect((await call({ copies: { ...good.copies!, write: down }, tell: down })).status).toBe(500)
  })
  it('puts no name or value in its answer, its log or its email', async () => {
    const said = [await call(), await call({ copies: { ...good.copies!, list: down } })]
    now += 86400_000
    said.push(await call({ copies: { ...good.copies!, write: down } }))
    const words = JSON.stringify([said, mails, log.mock.calls])
    const { rows } = await pool.query('select name from places union select name from people union select title from orders union select email from people where email is not null union select key from links')
    for (const { name } of rows) if (name) expect(words).not.toContain(name)
  })
  it('says when the storage is almost full', async () => {
    await pool.query(`insert into photos (company, id, visit, size, key, stored) values ('main', 'big', 'v3', $1, 'x', now())`, [MAX_STORE * 0.95])
    const { status, said } = await call()
    expect([status, said.wrong, copies.size]).toEqual([500, ['almost no space left'], 1])
  })
})

describe('the copies that stay', () => {
  const day = (n: number) => new Date(Date.parse('2026-01-10') + n * 86400_000).toISOString().slice(0, 10)
  it('are the last 14 days and the first of each month for 6 months, after a whole year', () => {
    let names: string[] = []
    for (let n = 0; n < 400; n++) {
      // Some days nothing ran, the first of March among them.
      if (n % 17 !== 5 && day(n) !== '2026-03-01') names.push(nameOf(day(n)))
      const old = oldCopies(names, day(n))
      names = names.filter((x) => !old.includes(x))
      expect(names.length).toBeLessThanOrEqual(21)
      if (day(n) === '2026-07-31') expect(names.filter((x) => x < nameOf('2026-07-18'))).toEqual(['01-10', '02-02', '03-02', '04-01', '05-01', '06-01', '07-01'].map((d) => nameOf(`2026-${d}`)))
    }
    expect(names.slice(-1)).toEqual([nameOf(day(399))])
  })
  it('never touches a name that is not exactly its own', () => {
    const others = ['copies/2020-01-01.jsonl.gz.old', 'copies/x2020-01-01.jsonl.gz', 'main/copies/2020-01-01.jsonl.gz', 'copies/2020-01-01.json', 'copies/before.jsonl.gz', 'main/photo-1.jpg', '2020-01-01.jsonl.gz', 'copies/2020-01-01.jsonl.gz\n']
    expect(oldCopies([...others, nameOf('2020-01-01'), nameOf('2020-01-02'), nameOf(today)], today)).toEqual([nameOf('2020-01-01'), nameOf('2020-01-02')])
  })
  it('all stay when the one of today failed or does not read back', async () => {
    const old = Array.from({ length: 40 }, (_, n) => nameOf(day(n)))
    for (const name of old) copies.set(name, Buffer.from('x'))
    copies.set('copies/mine.txt', Buffer.from('x'))
    const fails: Partial<NonNullable<Setup['copies']>>[] = [
      { write: down }, { write: async () => {} }, { read: down }, { list: down },
      { write: async (name, data) => void copies.set(name, data.subarray(0, data.length - 20)) },
      // Whole, and with other rows than it says.
      { write: async (name, data) => void copies.set(name, gzipSync(gunzipSync(data).toString().replace('"rows":2', '"rows":3'))) },
    ]
    for (const fail of fails) {
      const { status } = await call({ copies: { ...good.copies!, ...fail } })
      expect(status).toBe(500)
      for (const name of old) expect(copies.has(name)).toBe(true)
      copies.delete(nameOf(today))
    }
    expect((await call()).status).toBe(200)
    expect([...copies.keys()].sort()).toEqual([nameOf('2026-01-10'), nameOf('2026-02-01'), nameOf(today), 'copies/mine.txt'])
  })
})

describe('npm run db:restore', () => {
  const file = join(folder, 'copy.jsonl.gz')
  const run = async (url: string | undefined, ...args: string[]) => {
    try { return (await promisify(execFile)(process.execPath, ['server/setup.ts', 'restore', ...args], { env: { PATH: process.env.PATH, ...(url && { DATABASE_URL: url }) } })).stdout } catch (error) { return `failed: ${(error as { stderr: string }).stderr}` }
  }
  it('restores a file, and refuses the database after that', async () => {
    writeFileSync(file, await makeCopy(pool, now))
    expect(await run(undefined, file, '--look')).toMatch(/It is whole[^]*orders: \d+/)
    expect(await run(at('restored'), file)).toContain('every row is the same')
    expect(await load(empty, 'main')).toEqual(await load(pool, 'main'))
    for (const name of ['restored', 'copied']) expect(await run(at(name), file)).toMatch(/failed: .*not empty/)
    expect(await run(undefined, file)).toContain('DATABASE_URL is missing')
  })
  it('refuses a database with anything in it, also only a sign-in or the tables of something else', async () => {
    const data = await makeCopy(pool, now)
    await empty.query('create table other (id int)')
    await expect(using(empty, (db) => restore(db, data))).rejects.toThrow('not empty')
    await empty.query('drop table other')
    await using(empty, (db) => applyFiles(db))
    await empty.query(`insert into auth_users (id, name, email, "emailVerified") values ('u', 'x', 'x@example.com', true)`)
    await expect(using(empty, (db) => restore(db, data))).rejects.toThrow('not empty')
    await empty.query('delete from auth_users')
    await using(empty, (db) => restore(db, data))
  })
  it('refuses a copy that is cut or changed, and keeps nothing of it', async () => {
    const data = await makeCopy(pool, now), text = gunzipSync(data).toString()
    for (const bad of [data.subarray(0, 500), Buffer.from('hello'), gzipSync(text.replace('Example', 'Another')), gzipSync(text.slice(0, -70)), gzipSync('')]) await expect(using(empty, (db) => restore(db, bad))).rejects.toThrow(/copy/)
    expect((await empty.query(`select 1 from pg_tables where schemaname = 'public'`)).rowCount).toBe(0)
  })
  it('puts back a copy from before a file of db/, and then runs that file', async () => {
    const files = readdirSync('db').sort(), before = files.filter((f) => f < '011')
    await pool.end()
    pool = await open('copied')
    // The example needs the tables of today. Then they go back to that day.
    await using(pool, (db) => applyFiles(db))
    await fillExample(pool, now)
    await pool.query(`begin;
      drop trigger closed_stays on invoices; drop function closed_stays; drop table refunds; drop trigger papers_stay on invoices;
      alter table invoices drop column closed;
      create trigger papers_stay before update or delete on invoices for each row execute function papers_stay('{void}');
      drop trigger photos_leave on photos; drop function photos_leave; drop table strays; alter table photos drop column key, drop column stored;
      delete from applied where file >= '011'; commit`)
    const data = await makeCopy(pool, now)
    expect(readCopy(data).applied).toEqual(before)
    expect((await using(empty, (db) => restore(db, data))).ran).toEqual(files.filter((f) => f >= '011'))
    await empty.query('select key from strays')
    const rows = async (of: pg.Pool) => (await of.query('select * from orders order by company, id')).rows
    expect(await rows(empty)).toEqual(await rows(pool))
    expect((await load(empty, 'main')).invoices.every((i) => i.closed === null)).toBe(true)
  })
})
