import pg from 'pg'
import { act, type Action } from '../src/domain/actions.ts'
import { nowFor } from '../src/domain/time.ts'
import type { Company, Person, Result, State } from '../src/domain/types.ts'
import { endSessions } from './sessions.ts'

// Loads the state of one company, runs a rule from src/domain on it and saves the rows that changed.
// Every query here names the company. server/api.check.ts fails when one does not.

pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v)
pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number)

/** The fields of each list, parents first. A field's column has the same name in snake_case. Every table also has `company`. */
const TABLES = {
  settings: ['id', 'company', 'contact', 'zone', 'state', 'taxName', 'taxRate', 'payDays', 'phone', 'legal', 'howToPay'],
  people: ['id', 'name', 'email', 'role', 'active'],
  places: ['id', 'name', 'town', 'state', 'zip', 'address', 'contact', 'phone', 'active', 'email', 'lang'],
  orders: ['id', 'number', 'place', 'title', 'about', 'issued', 'due', 'first', 'crew', 'quote', 'started', 'begun', 'stage', 'closed', 'hold', 'holdWhy', 'holdCheck', 'urgent', 'limit', 'note', 'settled'],
  tasks: ['id', 'job', 'position', 'what', 'done', 'doneBy', 'who', 'due', 'by'],
  visits: ['id', 'job', 'day', 'time', 'people', 'plan', 'report', 'by', 'was', 'minutes', 'coming'],
  photos: ['id', 'visit'],
  estimates: ['id', 'job', 'number', 'what', 'amount', 'taxRate', 'sent', 'answer', 'answered', 'who', 'until', 'deposit', 'replaces', 'said', 'linkAt', 'unseen', 'paper'],
  invoices: ['id', 'job', 'number', 'what', 'amount', 'taxRate', 'sent', 'due', 'void', 'closed', 'kind', 'paper'],
  payments: ['id', 'invoice', 'day', 'amount', 'how'],
  refunds: ['id', 'invoice', 'day', 'amount', 'how'],
  links: ['id', 'key', 'estimate', 'invoice', 'shared', 'opened', 'off'],
  notes: ['id', 'job', 'by', 'at', 'kind', 'text', 'data', 'private', 'unseen'],
  files: ['id', 'job', 'folder', 'name', 'type', 'size', 'by', 'at', 'private', 'ready'],
} satisfies { [K in keyof State]: (keyof State[K][number])[] }
type Name = keyof typeof TABLES
const NAMES = Object.keys(TABLES) as Name[]
/** The name of the business is the only exception: in the table, `company` says whose row it is. */
const column = (field: string) => (field === 'company' ? 'name' : `"${field.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}"`)
type Db = pg.ClientBase | pg.Pool

const list = (name: Name, only = '') => `(select coalesce(json_agg(row order by seq), '[]') from (select seq, ${TABLES[name].map((f) => `${column(f)} as "${f}"`).join(', ')} from ${name} where company = $1${only}) as row) as ${name}`
const READ = `select ${NAMES.map((name) => list(name)).join(', ')}`
/** What `paperOf` needs, and nothing else of the company. */
const READ_JOB = `select ${list('settings')}, ${list('estimates', ' and job = $2')}, ${list('invoices', ' and job = $2')}, ${(['payments', 'refunds'] as const).map((name) => list(name, ' and invoice in (select id from invoices where company = $1 and job = $2)')).join(', ')}`

/** What `viewFor` needs to say who opens one photo. */
const READ_PHOTO = `select ${list('settings')}, ${list('people')}, ${list('photos', ' and id = $2')}, ${list('visits', ' and id = (select visit from photos where company = $1 and id = $2)')}, ${list('orders', ' and id = (select v.job from photos p join visits v on v.company = p.company and v.id = p.visit where p.company = $1 and p.id = $2)')}`

function readable(lists: Partial<Record<Name, Record<string, unknown>[]>>) {
  for (const row of Object.values(lists).flat()) {
    delete row.seq
    // The moment of a note, a file, a link or an answer reads the same as in the browser.
    for (const moment of ['at', 'linkAt', 'shared', 'opened']) if (row[moment]) row[moment] = new Date(row[moment] as string).toISOString()
  }
  return lists as unknown
}
/** Every list of one company in one trip and from one moment. */
export const load = async (db: Db, company: string) => readable((await db.query(READ, [company])).rows[0]) as State
/** The papers, payments and refunds of one job, for its customer. */
export const loadJob = async (db: Db, company: string, job: string) => readable((await db.query(READ_JOB, [company, job])).rows[0]) as Pick<State, 'settings' | 'estimates' | 'invoices' | 'payments' | 'refunds'>

/** One photo with its visit and its job, and every other list empty. */
export const loadPhoto = async (db: Db, company: string, photo: string): Promise<State> => ({ ...(Object.fromEntries(NAMES.map((name) => [name, []])) as unknown as State), ...(readable((await db.query(READ_PHOTO, [company, photo])).rows[0]) as Partial<State>) })

/** A link that works, by its key. It is the only thing that says which company and job somebody without a session may see. */
export interface Opened { company: string; id: string; estimate: string | null; invoice: string | null; job: string }
export const findLink = async (db: Db, key: string): Promise<Opened | null> =>
  (await db.query(`select l.company, l.id, l.estimate, l.invoice, coalesce(e.job, i.job) as job from links l left join estimates e on e.company = l.company and e.id = l.estimate left join invoices i on i.company = l.company and i.id = l.invoice where l.key = $1 and not l.off`, [key])).rows[0] ?? null

type Row = Record<string, unknown> & { id: string }

/** Rules never change a row in place, so a row that is still the same object needs no saving. */
export async function save(db: pg.ClientBase, company: string, before: State, after: State) {
  const rows = (s: State, name: Name) => s[name] as unknown as Row[]
  for (const name of [...NAMES].reverse()) {
    const kept = new Set(rows(after, name).map((r) => r.id))
    const gone = rows(before, name).filter((r) => !kept.has(r.id)).map((r) => r.id)
    if (gone.length) await db.query(`delete from ${name} where company = $1 and id = any($2)`, [company, gone])
  }
  for (const name of NAMES) {
    if (name === 'photos') continue // server/photos.ts saves them.
    const old = new Set(rows(before, name))
    const fields = TABLES[name]
    const sql = `insert into ${name} (company, ${fields.map(column).join(', ')}) values ($1, ${fields.map((_, i) => `$${i + 2}`).join(', ')}) on conflict (company, id) do update set ${fields.slice(1).map((f) => `${column(f)} = excluded.${column(f)}`).join(', ')}`
    for (const row of rows(after, name)) if (!old.has(row)) await db.query(sql, [company, ...fields.map((f) => row[f])])
  }
}

/** One change at a time in each company, so two people never overwrite each other or take the same invoice number. */
export async function locked<T>(pool: pg.Pool, company: string, work: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect()
  try {
    await db.query('begin')
    const { rowCount } = await db.query('select 1 from companies where id = $1 for no key update', [company])
    if (!rowCount) throw new Error('no such company')
    const answer = await work(db)
    await db.query('commit')
    return answer
  } catch (error) {
    await db.query('rollback').catch(() => {})
    throw error
  } finally {
    db.release()
  }
}

/** Saves nothing when the company is already there. */
export const addCompany = (db: Db, { id, name }: Company) => db.query('insert into companies (id, name) values ($1, $2) on conflict (id) do nothing', [id, name])

/** The companies where this email may work, oldest first. */
export async function companiesOf(db: Db, email: string): Promise<Company[]> {
  return (await db.query(`select c.id, coalesce(s.name, c.name) as name from people p join companies c on c.id = p.company left join settings s on s.company = c.id where p.email = $1 and p.active order by c.created, c.id`, [email])).rows
}

/** Somebody who is asking, in one of their companies. `me` finds them in a state of that company, or null once they were taken out. */
export interface Caller { company: string; companies: Company[]; me: (s: State) => Person | null }

/** `asked` is the company that the request names. Without it, the first one. One that is not theirs gives null. */
export async function findCaller(db: Db, email: string, asked: string | null): Promise<Caller | null> {
  const companies = await companiesOf(db, email)
  const company = asked === null ? companies[0] : companies.find((c) => c.id === asked)
  return company ? { company: company.id, companies, me: (s) => s.people.find((p) => p.active && p.email === email) ?? null } : null
}

/** The person is found again inside the lock: somebody who was just taken out cannot save. `at` becomes the day of this company. */
export const change = (pool: pg.Pool, { company, me: find }: Pick<Caller, 'company' | 'me'>, action: Action, at: number): Promise<{ me: Person; result: Result; state: State } | null> =>
  locked(pool, company, async (db) => {
    const before = await load(db, company)
    const me = find(before)
    if (!me) return null
    const result = act(before, me, action, nowFor(before, at))
    if (result.ok) {
      await save(db, company, before, result.state)
      await endSessions(db, before, result.state, action)
    }
    return { me, result, state: result.ok ? result.state : before }
  })
