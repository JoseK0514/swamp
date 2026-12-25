import { execFile } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { promisify } from 'node:util'
import pg from 'pg'
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest'
import { moneyOf, totalOf } from '../src/domain/money.ts'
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
    expect(Object.fromEntries(Object.entries(s).map(([name, rows]) => [name, rows.length]))).toEqual({ settings: 1, people: 2, places: 1, orders: 5, tasks: 2, visits: 4, photos: 1, estimates: 1, invoices: 1, payments: 1, refunds: 0, links: 0, notes: 0, files: 0 })
    expect(s.settings[0]).toEqual({ id: 'main', ...DEFAULTS, company: 'Taller Ejemplo', taxRate: 11.5 })
    expect(s.places[0]).toMatchObject({ state: '', zip: '' })
    expect(Object.fromEntries(s.orders.map((o) => [o.id, o.begun]))).toEqual({ todo: null, task: '2026-05-09', visit: '2026-05-12', look: null, quote: null })
    expect(s.orders.find((o) => o.id === 'visit')).toMatchObject({ note: 'nota', closed: '2026-05-20', hold: '', urgent: false })
  })
  it('turns days into a due date and old holds into ones with a reason, and loses nothing', async () => {
    await byHand(...files.slice(0, 7))
    await query(`
      insert into companies (id, name) values ('main', 'Uno'), ('dos', 'Dos');
      insert into people (company, id, name, email, role, active) values ('main', 'm', 'Marta', null, 'crew', true), ('dos', 'm', 'Pablo', null, 'crew', true);
      insert into places (company, id, name, town, address, contact, phone, active) values ('main', 'p', 'Faro', '', '', '', '', true), ('main', 'q', 'Norte', '', '', '', '', true), ('dos', 'p', 'Faro', '', '', '', '', true);
      insert into orders (company, id, number, place, title, about, issued, days, crew, stage, closed, note, quote, started, hold, settled) values
        ('main', 'plain', 'A-1', 'p', '', '', '2026-02-20', 10, '{m}', 'open', null, '', false, null, '', null), ('main', 'none', 'A-2', 'p', '', '', '2026-05-01', null, '{}', 'open', null, '', false, null, 'Falta la pieza', null),
        ('main', 'yes', 'A-3', 'p', '', '', '2026-05-01', 20, '{}', 'open', null, '', true, '2026-05-10', '', null), ('main', 'waits', 'A-4', 'p', '', '', '2026-05-01', 20, '{}', 'open', null, '', true, null, '', null), ('main', 'told', 'A-6', 'p', '', '', '2026-05-01', 1, '{}', 'cancelled', '2026-05-03', 'Call first', true, null, '', null), ('main', 'asks', 'A-7', 'p', '', '', '2026-05-01', null, '{}', 'open', null, '', true, null, '', null),
        ('main', 'done', 'A-5', 'p', '', '', '2026-05-01', 3, '{}', 'done', '2026-05-20', 'nota', false, null, '', '2026-05-21'), ('dos', 'plain', 'A-1', 'p', '', '', '2026-12-31', 1, '{m}', 'open', null, '', false, null, 'x', null);
      insert into tasks (company, id, job, position, what, who, due) values ('main', 't', 'plain', 0, 'Una', 'm', '2026-03-01');
      insert into visits (company, id, job, day, people, plan) values ('main', 'v', 'plain', '2026-03-01', '{m}', '');
      insert into estimates (company, id, job, number, what, amount, sent, who) values ('main', 'e', 'waits', 'E2026-001', 'x', 1, '2026-05-02', '');
      insert into notes (company, id, job, by, at, kind, text, data, private) values ('main', 'n', 'none', 'm', now(), 'event', '', '{"code":"hold","hold":"Falta la pieza"}', false)`)
    expect(await run('apply', '--from', '008')).toContain('Applied: 008')
    const db = new pg.Pool({ connectionString: url })
    const [s, other] = [await load(db, 'main'), await load(db, 'dos')]
    await db.end()
    expect(Object.fromEntries(s.orders.map((o) => [o.id, o.due]))).toEqual({ plain: '2026-03-02', none: null, yes: '2026-05-30', waits: null, told: null, asks: null, done: '2026-05-04' })
    // The days agreed for a job that still waits are not lost.
    expect(Object.fromEntries(s.orders.map((o) => [o.id, o.note]))).toEqual({ plain: '', none: '', yes: '', waits: 'Agreed: 20 days after approval', told: 'Call first\nAgreed: 1 day after approval', asks: '', done: 'nota' })
    for (const o of [...s.orders, ...other.orders]) expect(o.first).toBe(o.due)
    expect(s.orders.find((o) => o.id === 'none')).toMatchObject({ hold: 'Falta la pieza', holdWhy: 'other', holdCheck: null })
    expect(s.orders.find((o) => o.id === 'done')).toMatchObject({ number: 'A-5', closed: '2026-05-20', note: 'nota', hold: '', holdWhy: null, settled: '2026-05-21' })
    expect(other.orders).toMatchObject([{ due: '2027-01-01', holdWhy: 'other' }])
    expect([s.tasks, s.visits, s.estimates, s.notes].map((rows) => rows.length)).toEqual([1, 1, 1, 1])
    expect([s.tasks[0], s.visits[0]]).toMatchObject([{ job: 'plain', who: 'm', due: '2026-03-01', by: null }, { was: {} }])
    // What the new rules allow, and what they still refuse.
    await query(`update people set role = 'manager' where company = 'main'; insert into tasks (company, id, position, what, who, by) values ('main', 'todo', 0, 'x', 'm', 'm'); insert into orders (company, id, number, place, title, about, issued, crew, stage, note) values ('main', 'a', 'A-1', 'q', '', '', '2026-05-01', '{}', 'open', ''), ('main', 'b', '', 'p', '', '', '2026-05-01', '{}', 'open', ''), ('main', 'c', '', 'p', '', '', '2026-05-01', '{}', 'open', '')`)
    for (const sql of [`update people set role = 'boss'`, `insert into tasks (company, id, position, what) values ('main', 'x', 0, 'x')`, `update orders set number = ' a-1' where id = 'done'`, `update orders set hold = 'x' where id = 'done'`, `update orders set hold_why = 'lazy' where id = 'done'`]) await expect(query(sql)).rejects.toThrow()
  })
  it('lets the version from before 008 go on reading and saving until the new one answers', async () => {
    await byHand(...files.slice(0, 7))
    await query(`
      insert into companies (id, name) values ('main', 'Uno');
      insert into places (company, id, name, town, address, contact, phone, active) values ('main', 'p', 'Faro', '', '', '', '', true);
      insert into orders (company, id, number, place, title, about, issued, days, crew, stage, closed, note, quote, started, hold) values
        ('main', 'a', 'A-1', 'p', '', '', '2026-05-01', 10, '{}', 'open', null, '', false, null, ''), ('main', 'held', 'A-2', 'p', '', '', '2026-05-01', null, '{}', 'open', null, '', false, null, 'Falta la pieza'),
        ('main', 'waits', 'A-3', 'p', '', '', '2026-05-01', 20, '{}', 'open', null, '', true, null, '')`)
    expect(await run('apply', '--from', '008')).toContain('Applied: 008')
    const db = new pg.Pool({ connectionString: url })
    // Its own list of columns and the same statement that its server sends for every job that changed.
    const columns = ['id', 'number', 'place', 'title', 'about', 'issued', 'days', 'crew', 'quote', 'started', 'begun', 'stage', 'closed', 'hold', 'urgent', 'limit', 'note', 'settled'].map((c) => `"${c}"`)
    const before = async (id: string, change: Record<string, unknown>) => {
      const found = (await db.query(`select ${columns.join(', ')} from orders where company = 'main' and id = $1`, [id])).rows[0] ?? { id, number: id, place: 'p', title: '', about: '', issued: '2026-05-01', days: null, crew: [], quote: false, started: null, begun: null, stage: 'open', closed: null, hold: '', urgent: false, limit: null, note: '', settled: null }
      const row = { ...found, ...change }
      await db.query(`insert into orders (company, ${columns.join(', ')}) values ('main', ${columns.map((_, i) => `$${i + 1}`).join(', ')}) on conflict (company, id) do update set ${columns.slice(1).map((c) => `${c} = excluded.${c}`).join(', ')}`, columns.map((c) => row[c.replaceAll('"', '')]))
      const { due, first, hold, holdWhy, holdCheck } = (await load(db, 'main')).orders.find((o) => o.id === id)!
      return [due, first, hold, holdWhy, holdCheck]
    }
    try {
      expect(await before('a', { title: 'Otro' })).toEqual(['2026-05-11', '2026-05-11', '', null, null])
      expect(await before('a', { hold: 'Lluvia' })).toEqual(['2026-05-11', '2026-05-11', 'Lluvia', 'other', null])
      expect(await before('a', { hold: '' })).toEqual(['2026-05-11', '2026-05-11', '', null, null])
      expect(await before('a', { days: 15 })).toEqual(['2026-05-16', '2026-05-16', '', null, null])
      expect(await before('held', { stage: 'done', closed: '2026-05-20', hold: '' })).toEqual([null, null, '', null, null])
      expect(await before('waits', { days: 30 })).toEqual([null, null, '', null, null])
      expect(await before('waits', { started: '2026-05-10' })).toEqual(['2026-06-09', '2026-06-09', '', null, null])
      expect(await before('new', { days: 5, hold: 'Permiso' })).toEqual(['2026-05-06', '2026-05-06', 'Permiso', 'other', null])
      expect(await before('new', { days: null })).toEqual([null, null, 'Permiso', 'other', null])
      // What the new version already chose stays, whatever the older one saves on the same job.
      await db.query(`update orders set due = '2026-08-01', hold = '', hold_why = 'permit', hold_check = '2026-07-01' where id = 'a'; insert into orders (company, id, number, place, title, about, issued, due, first, crew, stage, note, quote) values ('main', 'fresh', '', 'p', '', '', '2026-05-01', '2026-07-07', '2026-07-07', '{}', 'open', '', true)`)
      expect(await before('a', { title: 'Tercero', issued: '2026-05-02' })).toEqual(['2026-08-01', '2026-05-16', '', 'permit', '2026-07-01'])
      expect(await before('a', { stage: 'done', closed: '2026-05-20' })).toEqual(['2026-08-01', '2026-05-16', '', null, null])
      expect(await before('fresh', { started: '2026-05-12' })).toEqual(['2026-07-07', '2026-07-07', '', null, null])
    } finally { await db.end() }
  })
  it('gives each finished paper from before its own copy, and never lets one change', async () => {
    await byHand(...files.slice(0, 8))
    await query(`
      insert into companies (id, name) values ('main', 'Uno');
      insert into settings (company, id, name, contact, zone, state, tax_name, tax_rate, pay_days) values ('main', 'main', 'Example Repair Co.', '1 Example St', 'America/Chicago', 'MO', 'Sales tax', 4.225, 30);
      insert into places (company, id, name, town, address, contact, phone, active, state, zip) values ('main', 'p', 'Sample Bakery', 'Kansas City', '14 Example St', '', '', true, 'MO', '64108');
      insert into orders (company, id, number, place, title, about, issued, crew, stage, note) values ('main', 'j', 'A-1', 'p', 'Tiles', '', '2026-05-01', '{}', 'open', '');
      insert into estimates (company, id, job, number, what, amount, tax_rate, sent, answer, answered, who) values ('main', 'e', 'j', 'E2026-001', 'Six tiles', 60, 4.225, '2026-05-02', 'approved', '2026-05-03', 'Rose'), ('main', 'draft', 'j', null, 'More', 10, null, null, null, null, '');
      insert into invoices (company, id, job, number, what, amount, tax_rate, sent, due, void) values ('main', 'i', 'j', '2026-001', 'Six tiles', 60, 4.225, '2026-05-21', '2026-06-20', false), ('main', 'free', 'j', '2026-002', 'More', 10, null, '2026-05-21', '2026-06-20', false), ('main', 'open', 'j', null, 'Later', 5, null, null, null, false)`)
    expect(await run('apply', '--from', '009')).toContain('Applied: 009')
    const db = new pg.Pool({ connectionString: url })
    try {
      const s = await load(db, 'main'), e = s.estimates.find((x) => x.id === 'e')!, i = s.invoices.find((x) => x.id === 'i')!
      // Half a cent went down in the version before, and that is the total that the customer has.
      expect(e.paper).toEqual({
        lang: 'en', company: 'Example Repair Co.', contact: '1 Example St', phone: '', legal: '', howToPay: '', customer: 'Sample Bakery', address: '14 Example St\nKansas City, MO 64108', job: { number: 'A-1', title: 'Tiles' },
        lines: [{ what: 'Six tiles', qty: 1, unit: '', price: 60, taxed: true, amount: 60 }], subtotal: 60, tax: { name: 'Sales tax', rate: 4.225, amount: 2.53 }, total: 62.53, before: null, credits: [],
      })
      expect([totalOf(e), totalOf(i), i.paper!.total, e.until, e.replaces]).toEqual([62.53, 62.53, 62.53, null, []])
      expect([s.invoices.find((x) => x.id === 'free')!.paper, s.estimates.find((x) => x.id === 'draft')!.paper, s.invoices.find((x) => x.id === 'open')!.paper]).toMatchObject([{ tax: null, total: 10 }, null, null])
      expect(s.links).toEqual([])
      // The version before finishes one and takes an answer back, without the new columns.
      await db.query(`update invoices set number = '2026-003', sent = '2026-06-01', due = '2026-07-01' where id = 'open'; update estimates set answer = null, answered = null, who = '' where id = 'e'; insert into invoices (company, id, job, number, what, amount, sent, due, void) values ('main', 'n', 'j', '2026-004', 'x', 7, '2026-06-01', '2026-07-01', false)`)
      const next = await load(db, 'main')
      expect(['open', 'n'].map((id) => next.invoices.find((x) => x.id === id)!.paper!.total)).toEqual([5, 7])
      for (const change of [`number = 'E2026-009'`, `job = 'x'`, `what = 'x'`, `amount = 1`, `tax_rate = 1`, `sent = '2026-05-01'`, `sent = null`, `until = '2026-05-01'`, `deposit = 1`, `replaces = '{x}'`, `paper = paper || '{"total": 1}'`]) await expect(query(`update estimates set ${change} where id = 'e'`)).rejects.toThrow('finished paper')
      for (const change of [`number = '2026-009'`, `what = 'x'`, `amount = 1`, `tax_rate = null`, `sent = '2026-05-01'`, `due = '2027-01-01'`, `kind = 'deposit'`, `paper = paper || '{"total": 1}'`]) await expect(query(`update invoices set ${change} where id = 'i'`)).rejects.toThrow('finished paper')
      for (const table of ['estimates', 'invoices']) await expect(query(`delete from ${table} where id in ('e', 'i')`)).rejects.toThrow('finished paper')
      await query(`update invoices set void = true where id = 'i'; delete from estimates where id = 'draft'`)
      await expect(query(`update invoices set void = false where id = 'i'`)).rejects.toThrow('stays voided')
      await query(`update estimates set answer = 'declined', answered = '2026-06-01' where id = 'e'`)
      await expect(query(`update estimates set answer = 'approved' where id = 'e'`)).rejects.toThrow('taken back')
      // One working address for each paper, and a stopped one stays.
      const key = (n: number) => String(n).padStart(32, '0')
      await query(`insert into links (company, id, key, estimate, off) values ('main', 'a', '${key(1)}', 'e', true), ('main', 'b', '${key(2)}', 'e', false)`)
      for (const [id, k, of] of [['c', key(3), `'e', null`], ['d', key(2), `null, 'n'`], ['f', key(4), `'e', 'n'`], ['g', 'short', `null, 'n'`]]) await expect(query(`insert into links (company, id, key, estimate, invoice) values ('main', '${id}', '${k}', ${of})`)).rejects.toThrow()
    } finally { await db.end() }
  })
  it('keeps the photos from before 011 as they were, and lets the version before it go on', async () => {
    await byHand(...files.filter((f) => f < '011'))
    await query(`insert into companies (id, name) values ('main', 'Example') on conflict (id) do nothing;
      insert into places (company, id, name, town, address, contact, phone, active) values ('main', 'p', 'Sample Bakery', '', '', '', '', true);
      insert into orders (company, id, number, place, title, about, issued, crew, stage, note) values ('main', 'j', '', 'p', 'Tiles', '', '2026-05-01', '{}', 'open', '');
      insert into visits (company, id, job, day, people, plan) values ('main', 'v1', 'j', '2026-06-01', '{}', '')`)
    const before = `insert into photos (company, id, visit, size, data) values ('main', $, 'v1', 4, decode('ffd8ff01', 'hex')) on conflict do nothing`
    await query(before.replace('$', `'old'`))
    const was = await query('select company, id, visit, size, data from photos')
    expect(await run('apply', '--from', '011')).toContain('Applied: 011')
    expect(await query('select company, id, visit, size, data from photos')).toEqual(was)
    await query(before.replace('$', `'during'`))
    expect(await query('select id, key, stored, length(data) as bytes from photos order by id')).toEqual(['during', 'old'].map((id) => ({ id, key: null, stored: null, bytes: 4 })))
    // A place and its hour go together.
    for (const set of [`key = 'x'`, `stored = now()`]) await expect(query(`update photos set ${set}`)).rejects.toThrow('check constraint')
    await query('delete from visits')
    expect(await query('select * from strays')).toEqual([])
  })
  it('lets the version from before 012 go on, and an invoice that closed asks for nothing there', async () => {
    const mine = files.findIndex((f) => f.startsWith('012'))
    await byHand(...files.slice(0, mine))
    await query(`
      insert into companies (id, name) values ('main', 'Uno');
      insert into places (company, id, name, town, address, contact, phone, active) values ('main', 'p', 'Sample Bakery', '', '', '', '', true);
      insert into orders (company, id, number, place, title, about, issued, crew, stage, note) values ('main', 'j', 'A-1', 'p', 'Tiles', '', '2026-05-01', '{}', 'open', '');
      insert into invoices (company, id, job, number, what, amount, sent, due, void) values ('main', 'part', 'j', '2026-001', 'x', 100, '2026-05-21', '2026-06-20', false), ('main', 'gone', 'j', '2026-002', 'x', 50, '2026-05-21', '2026-06-20', true), ('main', 'live', 'j', '2026-003', 'x', 30, '2026-05-21', '2026-06-20', false);
      insert into payments (company, id, invoice, day, amount, how) values ('main', 'y', 'part', '2026-05-22', 40, '')`)
    expect(await run('apply', '--from', '012')).toContain('Applied: 012')
    const db = new pg.Pool({ connectionString: url })
    try {
      const money = async () => { const s = await load(db, 'main'); return moneyOf(s, s.orders[0]) }
      expect(await money()).toMatchObject({ paid: 40, returned: 0, owed: 90 })
      // Its own list of columns, and the statement that its server sends for an invoice that changed.
      const columns = ['id', 'job', 'number', 'what', 'amount', 'tax_rate', 'sent', 'due', 'void', 'kind', 'paper']
      const before = async (id: string, change: Record<string, unknown>) => {
        const row = { ...(await db.query(`select ${columns.join(', ')} from invoices where company = 'main' and id = $1`, [id])).rows[0], ...change }
        await db.query(`insert into invoices (company, ${columns.join(', ')}) values ('main', ${columns.map((_, i) => `$${i + 1}`).join(', ')}) on conflict (company, id) do update set ${columns.slice(1).map((c) => `${c} = excluded.${c}`).join(', ')}`, columns.map((c) => row[c]))
        return (await load(db, 'main')).invoices.find((i) => i.id === id)!
      }
      expect(await before('live', { void: true })).toMatchObject({ void: true, closed: null })
      expect(await before('new', { id: 'new', job: 'j', number: '2026-004', what: 'x', amount: 5, sent: '2026-06-01', due: '2026-07-01', void: false, kind: 'work' })).toMatchObject({ closed: null, paper: { total: 5 } })
      await query(`update invoices set void = true, closed = '2026-06-02' where id = 'part'; insert into refunds (company, id, invoice, day, amount) values ('main', 'r', 'part', '2026-06-03', 15)`)
      // It knows only that it is void, so it asks for nothing. Saving it again there keeps the day.
      expect(await query(`select void from invoices where id = 'part'`)).toEqual([{ void: true }])
      expect(await before('part', {})).toMatchObject({ void: true, closed: '2026-06-02' })
      expect(await money()).toMatchObject({ paid: 40, returned: 15, owed: 5 })
      for (const wrong of [`closed = null where id = 'part'`, `closed = '2026-06-09' where id = 'part'`, `closed = '2026-06-09' where id = 'gone'`]) await expect(query(`update invoices set ${wrong}`)).rejects.toThrow('stays as it is')
      await expect(query(`update invoices set void = false where id = 'part'`)).rejects.toThrow('stays voided')
      await expect(query(`update invoices set closed = '2026-06-09' where id = 'new'`)).rejects.toThrow('check')
      await expect(query(`insert into refunds (company, id, invoice, day, amount) values ('main', 'z', 'part', '2026-06-03', 0)`)).rejects.toThrow('check')
    } finally { await db.end() }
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
