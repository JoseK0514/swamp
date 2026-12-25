import pg from 'pg'
import { afterAll, afterEach, beforeEach, describe, expect, inject, it, vi } from 'vitest'
import { MAX_COMPANY, MAX_INSIDE, MAX_STORE } from '../src/domain/files.ts'
import type { Action } from '../src/domain/actions.ts'
import { createWorkApi, type Reply } from './api.ts'
import { load, locked } from './data.ts'
import { createPhotoApi, sweep, type Pictures } from './photos.ts'
import { fillExample } from './postgres.ts'
import { MAX_MONTH } from './room.ts'
import { companyTables, watchedPool } from './test-db.ts'

const admin = new pg.Pool({ connectionString: inject('url') })
const pool = watchedPool(inject('url'), await companyTables(admin))
const site = 'http://localhost:5173', start = Date.parse('2026-06-15T16:00:00Z'), today = '2026-06-15'
const auth = { site, emailOf: async (h: Headers) => h.get('x-email') }
const elena = 'elena@example.com', marta = 'marta@example.com', ivan = 'ivan@example.com', dana = 'dana@example.com'
let now = start

/** The storage, in memory. A test replaces a step to make it fail. */
const kept = new Map<string, Buffer>()
const good: Pictures = {
  write: async (key, _type, data) => void kept.set(key, data),
  read: async (key) => kept.get(key) ?? null,
  remove: async (key) => void kept.delete(key),
}
const storage = { ...good }
const down = () => Promise.reject(new Error('the storage is down'))
const photo = createPhotoApi(pool, auth, () => now, storage), inside = createPhotoApi(pool, auth, () => now)
const work = createWorkApi(pool, auth, () => now, { remove: async () => {} })

const picture = (n: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, n])
const add = (email: string, visit: string, { id = 'f1', n = 1, api = photo, company = 'main' } = {}) => api(new Request(`${site}/api/photo?id=${id}&visit=${visit}`, { method: 'POST', headers: { 'x-email': email, 'x-company': company, 'content-type': 'image/jpeg' }, body: new Uint8Array(picture(n)) }))
const see = (email: string, id = 'f1', api = photo, company = 'main') => api(new Request(`${site}/api/photo?id=${id}&company=${company}`, { headers: { 'x-email': email } }))
const bytes = async (r: Response) => Buffer.from(await r.arrayBuffer())
const send = async (email: string, action: Action) => (await (await work(new Request(`${site}/api/work`, { method: 'POST', headers: { 'x-email': email, 'content-type': 'application/json' }, body: JSON.stringify(action) }))).json()) as Reply
const rows = async () => (await admin.query('select company, id, visit, data, key from photos order by company, id')).rows
const strays = async () => (await admin.query('select key from strays')).rows.map((r) => r.key as string)

let log: ReturnType<typeof vi.spyOn>
beforeEach(async () => {
  now = start
  kept.clear()
  Object.assign(storage, good)
  log = vi.spyOn(console, 'error').mockImplementation(() => {})
  await admin.query('truncate companies cascade')
  await fillExample(pool, start)
})
afterEach(() => { vi.restoreAllMocks() })
afterAll(() => Promise.all([pool.end(), admin.end()]))

describe('photos in the storage', () => {
  it('keeps the picture there and only its place in the database', async () => {
    const reply = (await (await add(marta, 'v5')).json()) as Reply
    expect(reply.view.photos).toEqual([{ id: 'f1', visit: 'v5' }])
    expect(await rows()).toEqual([{ company: 'main', id: 'f1', visit: 'v5', data: null, key: [...kept.keys()][0] }])
    expect([...kept.keys()][0]).toMatch(/^main\/photo-[0-9a-f-]{36}$/)
    expect([await strays(), log.mock.calls]).toEqual([[], []])
  })
  it('opens for the same people as before, with the same answer', async () => {
    await add(marta, 'v5')
    for (const who of [marta, elena, dana]) {
      const r = await see(who)
      expect([r.status, r.headers.get('content-type'), r.headers.get('cache-control'), r.headers.get('x-content-type-options'), r.headers.get('location')]).toEqual([200, 'image/jpeg', 'private, max-age=86400', 'nosniff', null])
      expect(await bytes(r)).toEqual(picture(1))
    }
    expect([(await see(ivan)).status, (await see('')).status, (await see('x@example.com')).status, (await see(marta, 'zz')).status]).toEqual([404, 401, 401, 404])
    // Off the crew, and then a job that was cancelled.
    await send(elena, { do: 'editOrder', id: 'o3', set: { crew: ['noel'] } })
    const job = (await load(pool, 'main')).visits.find((v) => v.id === 'v5')!.job
    await admin.query(`update orders set crew = '{ivan}' where company = 'main' and id = $1`, [job])
    expect([(await see(marta)).status, (await see(ivan)).status]).toEqual([404, 200])
    await admin.query(`update orders set stage = 'cancelled', closed = '2026-06-15' where company = 'main' and id = $1`, [job])
    expect([(await see(ivan)).status, (await see(elena)).status]).toEqual([404, 200])
  })
  it('answers for every person and photo as the whole company would', async () => {
    const s = await load(pool, 'main')
    for (const v of s.visits) await add(elena, v.id, { id: `p-${v.id}` })
    for (const p of s.people.filter((x) => x.email && x.active)) {
      const view = ((await (await work(new Request(`${site}/api/work`, { headers: { 'x-email': p.email!, 'x-company': 'main' } }))).json()) as Reply).view
      for (const v of s.visits) expect([p.id, v.id, (await see(p.email!, `p-${v.id}`)).status]).toEqual([p.id, v.id, view.photos.some((x) => x.id === `p-${v.id}`) ? 200 : 404])
    }
  })
  it('keeps two companies apart, even with the same id', async () => {
    await admin.query(`insert into visits (company, id, job, day, people, plan) values ('other', 'v5', 'o1', '2026-06-15', '{}', '')`)
    await add(elena, 'v5', { n: 1 })
    await add(elena, 'v5', { n: 2, company: 'other' })
    expect([await bytes(await see(elena)), await bytes(await see(elena, 'f1', photo, 'other'))]).toEqual([picture(1), picture(2)])
    expect((await see('pablo@example.com', 'f1', photo, 'main')).status).toBe(401)
  })
  it('opens the photos from before from the database, with the storage on, off or down', async () => {
    await add(marta, 'v5', { api: inside })
    expect((await rows())[0]).toMatchObject({ data: picture(1), key: null })
    storage.read = down
    expect([await bytes(await see(marta)), await bytes(await see(marta, 'f1', inside))]).toEqual([picture(1), picture(1)])
  })
  it('lets the version from before 011 go on saving and opening its own', async () => {
    await admin.query(`insert into photos (company, id, visit, size, data) values ('main', 'f1', 'v5', 5, $1)`, [picture(3)])
    expect((await admin.query(`select data from photos where company = 'main' and id = 'f1'`)).rows[0].data).toEqual(picture(3))
    expect(await bytes(await see(marta))).toEqual(picture(3))
    await admin.query(`delete from visits where company = 'main' and id = 'v5'`)
    expect(await strays()).toEqual([])
  })
})

describe('when something fails', () => {
  it('saves nothing when the storage is down, says it, and takes the next try', async () => {
    storage.write = down
    expect((await add(marta, 'v5')).status).toBe(503)
    expect([await rows(), (await strays()).length]).toEqual([[], 1])
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/marta|main|v5/)
    storage.write = good.write
    expect((await add(marta, 'v5')).status).toBe(200)
    expect(await bytes(await see(marta))).toEqual(picture(1))
  })
  it('saves once after a lost answer', async () => {
    await add(marta, 'v5')
    const first = await rows()
    expect((await add(marta, 'v5', { n: 2 })).status).toBe(200)
    expect([await rows(), kept.size, await strays()]).toEqual([first, 1, []])
  })
  it('keeps one picture when two arrive at once', async () => {
    const both = await Promise.all([add(marta, 'v5'), add(marta, 'v5')])
    expect(both.map((r) => r.status)).toEqual([200, 200])
    expect([(await rows()).map((r) => r.key), await strays()]).toEqual([[...kept.keys()], []])
  })
  it('removes after a day what was cut off between the storage and the row, and nothing before', async () => {
    // It arrived, and its answer did not.
    storage.write = async (key, type, data) => { await good.write(key, type, data); throw new Error('no answer') }
    await add(marta, 'v5')
    storage.write = good.write
    await add(marta, 'v5')
    const [{ key }] = await rows(), [stray] = await strays()
    expect(kept.size).toBe(2)
    now += 23 * 3600_000
    await add(marta, 'v5', { id: 'f2' })
    expect(kept.has(stray)).toBe(true)
    now += 2 * 3600_000
    // Down when its turn comes: it stays on the list.
    storage.remove = down
    await add(marta, 'v5', { id: 'f3' })
    expect(await strays()).toEqual([stray])
    storage.remove = good.remove
    await add(marta, 'v5', { id: 'f4' })
    expect([kept.has(stray), kept.has(key), kept.size, await strays()]).toEqual([false, true, 4, []])
  })
  it('removes the picture at once when the visit was deleted while it was on its way', async () => {
    storage.write = async (...all) => { await good.write(...all); await send(elena, { do: 'removeVisit', id: 'v5' }) }
    expect((await add(marta, 'v5')).status).toBe(404)
    expect([await rows(), kept.size, await strays()]).toEqual([[], 0, []])
  })
  it('does not remove the picture when nobody knows if it was saved', async () => {
    const key = () => [...kept.keys()][0]
    // The connection goes after the row is saved.
    const once = { connect: async () => { const db = await pool.connect(), query = db.query.bind(db); db.query = (async (...a: unknown[]) => { const r = await (query as (...a: unknown[]) => unknown)(...a); if (a[0] === 'commit') { db.query = query as typeof db.query; throw new Error('connection lost') } return r }) as typeof db.query; return db }, query: pool.query.bind(pool) } as unknown as pg.Pool
    expect((await add(marta, 'v5', { api: createPhotoApi(once, auth, () => now, storage) })).status).toBe(500)
    expect([(await rows()).map((r) => r.key), await strays()]).toEqual([[key()], []])
    expect((await add(marta, 'v5')).status).toBe(200)
    expect(await bytes(await see(marta))).toEqual(picture(1))
  })
  it('never writes over a picture that is gone from the list', async () => {
    storage.write = async (...all) => { await good.write(...all); await admin.query('delete from strays') }
    expect((await add(marta, 'v5')).status).toBe(503)
    expect(await rows()).toEqual([])
  })
  it('says that a picture did not open, and never gives half of one to keep', async () => {
    await add(marta, 'v5')
    const [key] = kept.keys()
    for (const read of [down, async () => null, async () => picture(1).subarray(0, 3)]) {
      storage.read = read
      const r = await see(marta)
      expect([r.status, r.headers.get('cache-control'), await r.text()]).toEqual([500, 'no-store', '{"error":"server"}'])
    }
    storage.read = good.read
    expect([(await see(marta)).status, kept.has(key)]).toEqual([200, true])
  })
  it('does not ask the storage while the company is locked', async () => {
    storage.write = async (...all) => { await good.write(...all); expect((await send(elena, { do: 'moveOrder', id: 'o4', to: 'working', day: today })).problem).toBeUndefined() }
    storage.remove = async (key) => { await locked(pool, 'main', async () => {}); await good.remove(key) }
    expect((await Promise.all([add(marta, 'v5'), add(marta, 'v5')])).map((r) => r.status)).toEqual([200, 200])
    expect(kept.size).toBe(1)
  })
  it('takes away the pictures of a visit or a job that somebody deletes', async () => {
    await add(marta, 'v5')
    await add(marta, 'v5', { id: 'f2' })
    await send(elena, { do: 'removeVisit', id: 'v5' })
    expect([await rows(), (await strays()).sort()]).toEqual([[], [...kept.keys()].sort()])
    expect(await sweep(pool, storage, Date.now() + 25 * 3600_000)).toBe(0)
    expect([kept.size, await strays()]).toEqual([0, []])
  })
})

describe('the room', () => {
  beforeEach(() => admin.query(`insert into visits (company, id, job, day, people, plan) values ('other', 'v3', 'o1', '2026-06-15', '{}', '')`))
  const size = (company: string, n: number, where = `'x', now()`) => admin.query(`insert into photos (company, id, visit, size, key, stored) values ('${company}', 'big', 'v3', $1, ${where})`, [n])
  const room = async (email: string, api = work) => ((await (await api(new Request(`${site}/api/work`, { headers: { 'x-email': email, 'x-company': 'main' } }))).json()) as Reply).room
  it('counts photos and files, for owners only', async () => {
    const { rows: [{ used }] } = await admin.query(`select sum(size)::int as used from files where company = 'main'`)
    expect(await room(elena)).toEqual({ used, limit: MAX_COMPANY })
    await add(marta, 'v5')
    expect(await room(elena)).toEqual({ used: used + 5, limit: MAX_COMPANY })
    expect([await room(marta), await room(dana)]).toEqual([undefined, undefined])
    expect(await room(elena, createWorkApi(pool, auth, () => now))).toEqual({ used: 0, limit: MAX_INSIDE })
  })
  it('refuses a photo when it is full, before it leaves for the storage', async () => {
    await admin.query('delete from files')
    await size('main', MAX_COMPANY - 7)
    expect([(await add(marta, 'v5')).status, (await add(marta, 'v5', { id: 'f2' })).status]).toEqual([200, 507])
    expect([kept.size, await strays()]).toEqual([1, []])
  })
  it('holds with two at once', async () => {
    await admin.query('delete from files')
    await size('main', MAX_COMPANY - 7)
    expect((await Promise.all([add(marta, 'v5'), add(marta, 'v5', { id: 'f2' })])).map((r) => r.status).sort()).toEqual([200, 507])
    expect([kept.size, await strays()]).toEqual([1, []])
  })
  it('is smaller when another company fills the storage, and nobody loses what they have', async () => {
    await admin.query('delete from files')
    await size('main', 100)
    await size('other', MAX_STORE - 50)
    expect(await room(elena)).toEqual({ used: 100, limit: 100 })
    expect((await add(marta, 'v5')).status).toBe(507)
  })
  it('keeps the photos in the database when the month has too many uploads', async () => {
    await admin.query(`insert into photos (company, id, visit, size, key, stored) select 'other', 'm' || n, 'v3', 1, 'k' || n, $2 from generate_series(1, $1::int) n`, [MAX_MONTH, new Date(now - 29 * 86400_000)])
    expect((await add(marta, 'v5')).status).toBe(200)
    expect([(await rows()).find((r) => r.id === 'f1'), kept.size]).toEqual([{ company: 'main', id: 'f1', visit: 'v5', data: picture(1), key: null }, 0])
    expect(await bytes(await see(marta))).toEqual(picture(1))
    now += 2 * 86400_000
    await add(marta, 'v5', { id: 'f2' })
    expect(kept.size).toBe(1)
  })
  it('holds the limit of the database when there is no storage', async () => {
    await admin.query(`insert into photos (company, id, visit, size, data) values ('main', 'big', 'v3', $1, 'x')`, [MAX_INSIDE - 7])
    expect([(await add(marta, 'v5', { api: inside })).status, (await add(marta, 'v5', { api: inside, id: 'f2' })).status]).toEqual([200, 507])
  })
})
