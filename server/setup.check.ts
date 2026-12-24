import { execFile } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { promisify } from 'node:util'
import pg from 'pg'
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest'
import { DEFAULTS } from '../src/domain/types.ts'
import { load } from './data.ts'
import { createAuthApi, siteAuth } from './site.ts'

const admin = new pg.Pool({ connectionString: inject('url') })
const url = inject('url').replace(/\/postgres$/, '/setup')
const files = readdirSync('db').sort()
/** The real commands, against an empty database of their own. */
const run = async (...args: string[]) => {
  try { return (await promisify(execFile)(process.execPath, ['server/setup.ts', ...args], { env: { PATH: process.env.PATH, DATABASE_URL: url } })).stdout } catch (error) { return `failed: ${(error as { stderr: string }).stderr}` }
}
const query = async (sql: string) => {
  const db = new pg.Client(url)
  await db.connect()
  try { return (await db.query(sql)).rows } finally { await db.end() }
}
const byHand = async (...names: string[]) => { for (const f of names) await query(readFileSync(`db/${f}`, 'utf8')) }
const record = () => query('select file from applied order by file').then((rows) => rows.map((r) => r.file))

beforeEach(async () => {
  await admin.query('drop database if exists setup')
  await admin.query('create database setup')
})
afterAll(() => admin.end())

describe('npm run db:apply', () => {
  it('runs each file once', async () => {
    expect(await run('apply')).toContain(files.at(-1))
    expect(await run('apply')).toContain('Nothing to apply')
    expect(await record()).toEqual(files)
  })
  it('stops when the first files were run by hand, until somebody says where to begin', async () => {
    await byHand(files[0], files[1])
    expect(await run('apply')).toMatch(/failed: .*--from/)
    expect(await run('apply', '--from', '003')).toContain(`already there: ${files[0]}, ${files[1]}`)
    expect(await record()).toEqual(files)
    expect(await run('apply', '--from', '003')).toMatch(/failed/)
  })
  it.each(['002', '004', '9', '0'])('changes nothing after a wrong --from %s', async (from) => {
    await byHand(files[0], files[1])
    expect(await run('apply', '--from', from)).toMatch(/failed/)
    expect(await query(`select to_regclass('applied') as t, to_regclass('estimates') as e`)).toEqual([{ t: null, e: null }])
  })
  it('gives the rows from before to one company, and loses nothing', async () => {
    await byHand(...files.slice(0, 3))
    await query(`
      insert into settings (id, company, tax_rate, pay_days) values ('main', 'Taller Ejemplo', 11.5, 30);
      insert into people (id, name, email, role, active) values ('e', 'Elena', 'elena@example.com', 'owner', true), ('m', 'Marta', null, 'crew', true);
      insert into places (id, name, town, address, contact, phone, active) values ('p', 'Faro', '', '', '', '', true);
      insert into orders (id, number, place, title, about, issued, crew, stage, closed, note, quote, started) values
        ('todo', 'A-1', 'p', '', '', '2026-05-01', '{m}', 'open', null, '', false, null), ('task', 'A-2', 'p', '', '', '2026-05-01', '{}', 'open', null, '', false, null),
        ('visit', 'A-3', 'p', '', '', '2026-05-01', '{}', 'done', '2026-05-20', 'nota', false, null), ('look', 'A-4', 'p', '', '', '2026-05-01', '{}', 'open', null, '', true, '2026-05-10'), ('quote', 'A-5', 'p', '', '', '2026-05-01', '{}', 'open', null, '', true, null);
      insert into tasks (id, job, position, what, done, done_by) values ('t1', 'task', 0, 'Una', '2026-05-09', 'm'), ('t2', 'task', 1, 'Dos', null, null);
      insert into visits (id, job, day, "time", people, plan, report, by) values ('v1', 'visit', '2026-05-12', null, '{m}', '', 'Listo', 'm'), ('v2', 'look', '2026-05-05', null, '{m}', '', 'Medidas', 'm'), ('v3', 'quote', '2026-05-05', null, '{m}', '', 'Medidas', 'm'), ('v4', 'todo', '2026-05-05', null, '{m}', 'Ir', null, null);
      insert into photos (id, visit, size, data) values ('f', 'v1', 1, 'x');
      insert into estimates (id, job, number, what, amount, sent, who) values ('s', 'quote', 'E2026-001', 'x', 1, '2026-05-02', '');
      insert into invoices (id, job, number, what, amount, sent, due, void) values ('i', 'visit', '2026-001', 'x', 5, '2026-05-21', '2026-06-20', false);
      insert into payments (id, invoice, day, amount, how) values ('y', 'i', '2026-05-22', 5, '')`)
    expect(await run('apply', '--from', '004')).toContain('Applied: 004')
    expect(await query('select id, name from companies')).toEqual([{ id: 'main', name: 'Taller Ejemplo' }])
    const db = new pg.Pool({ connectionString: url })
    const s = await load(db, 'main')
    await db.end()
    expect(Object.fromEntries(Object.entries(s).map(([name, rows]) => [name, rows.length]))).toEqual({ settings: 1, people: 2, places: 1, orders: 5, tasks: 2, visits: 4, photos: 1, estimates: 1, invoices: 1, payments: 1, notes: 0, files: 0 })
    expect(s.settings[0]).toEqual({ id: 'main', ...DEFAULTS, company: 'Taller Ejemplo', taxRate: 11.5 })
    expect(s.places[0]).toMatchObject({ state: '', zip: '' })
    expect(Object.fromEntries(s.orders.map((o) => [o.id, o.begun]))).toEqual({ todo: null, task: '2026-05-09', visit: '2026-05-12', look: null, quote: null })
    expect(s.orders.find((o) => o.id === 'visit')).toMatchObject({ note: 'nota', closed: '2026-05-20', hold: '', urgent: false })
  })
  it('refuses --from on an empty database', async () => expect(await run('apply', '--from', '003')).toMatch(/failed: .*empty/))
})

describe('npm run db:owner', () => {
  it('adds somebody who can sign in, and refuses the same email or a wrong one', async () => {
    await run('apply')
    expect(await run('owner', 'Elena Rosado', 'Elena@Example.com')).toContain('Owner added')
    expect(await query('select name, email, role, active from people')).toEqual([{ name: 'Elena Rosado', email: 'elena@example.com', role: 'owner', active: true }])
    expect(await run('owner', 'Otra', 'elena@example.com')).toMatch(/failed/)
    expect(await run('owner', 'Otra', 'no')).toMatch(/failed/)
    expect(await query('select 1 from people')).toHaveLength(1)
  })
})

describe('another company', () => {
  const people = () => query(`select s.name as company, p.name from people p join settings s using (company) order by p.seq`)
  it('is made with its first owner, once, and the same email may own both', async () => {
    await run('apply')
    expect(await run('owner', 'Elena', 'elena@example.com', 'Taller Ejemplo')).toMatch(/New company: Taller Ejemplo\nOwner added/)
    expect(await run('owner', 'Elena', 'elena@example.com', 'Pinturas Modelo')).toMatch(/New company: Pinturas Modelo\nOwner added/)
    expect(await run('owner', 'Elena', 'elena@example.com', 'pinturas modelo')).toMatch(/failed: .*already has that email/)
    expect(await run('owner', 'Pablo', 'pablo@example.com', 'pinturas modelo')).not.toContain('New company')
    expect(await people()).toEqual([{ company: 'Taller Ejemplo', name: 'Elena' }, { company: 'Pinturas Modelo', name: 'Elena' }, { company: 'Pinturas Modelo', name: 'Pablo' }])
    expect(await query('select 1 from companies')).toHaveLength(2)
    expect(await query('select distinct zone, state, tax_name, tax_rate, pay_days from settings')).toEqual([{ zone: 'America/New_York', state: '', tax_name: 'Sales tax', tax_rate: null, pay_days: 30 }])
  })
  it('asks which one when there are several, and refuses an empty name', async () => {
    await run('apply')
    for (const name of ['Uno', 'Dos']) await run('owner', 'Elena', 'elena@example.com', name)
    expect(await run('owner', 'Pablo', 'pablo@example.com')).toMatch(/failed: .*"Uno", "Dos"/)
    expect(await run('owner', 'Pablo', 'pablo@example.com', ' ')).toMatch(/failed/)
    expect(await query('select 1 from people')).toHaveLength(2)
  })
})

describe('settings on Vercel', () => {
  const env = { AUTH_SECRET: 'k3'.repeat(20), RESEND_API_KEY: 'x', EMAIL_FROM: 'x@example.com', VERCEL: '1', VERCEL_URL: 'one.example.com', VERCEL_BRANCH_URL: 'branch.example.com', VERCEL_PROJECT_PRODUCTION_URL: 'real.example.com' }
  it('finds its own address', () => {
    expect(siteAuth(admin, env).site).toBe('https://branch.example.com')
    expect(siteAuth(admin, { ...env, VERCEL_ENV: 'production' }).site).toBe('https://real.example.com')
    expect(siteAuth(admin, { ...env, SITE_URL: 'https://mine.example.com/' }).site).toBe('https://mine.example.com')
  })
  it('names what is missing', () => expect(() => siteAuth(admin, { VERCEL: '1', VERCEL_URL: 'one.example.com' })).toThrow('missing AUTH_SECRET, RESEND_API_KEY, EMAIL_FROM'))
  it('says nothing about a database that fails', async () => {
    const gone = new pg.Pool({ connectionString: 'postgres://user:SECRET@127.0.0.1:1/x' })
    const answer = await createAuthApi(siteAuth(gone, env))(new Request('https://branch.example.com/api/auth?path=sign-in/magic-link', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://branch.example.com', 'x-real-ip': '10.1.1.1' }, body: JSON.stringify({ email: 'elena@example.com' }) }))
    expect(answer.status).toBe(500)
    expect(await answer.text()).toBe('{"error":"server"}')
  })
})
