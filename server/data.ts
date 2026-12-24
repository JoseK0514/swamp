import pg from 'pg'
import { act, type Action, type Result } from '../src/domain/actions.ts'
import type { Day, Person, State } from '../src/domain/types.ts'

// Loads the state, runs a rule from src/domain on it and saves the rows that changed.

pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v)
pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number)

/** The fields of each list, parents first. A field's column has the same name in snake_case. */
const TABLES = {
  settings: ['id', 'company', 'contact', 'taxRate', 'payDays'],
  people: ['id', 'name', 'email', 'role', 'active'],
  places: ['id', 'name', 'town', 'address', 'contact', 'phone', 'active'],
  orders: ['id', 'number', 'place', 'title', 'about', 'issued', 'days', 'crew', 'quote', 'started', 'stage', 'closed', 'limit', 'note'],
  tasks: ['id', 'job', 'position', 'what', 'done', 'doneBy'],
  visits: ['id', 'job', 'day', 'time', 'people', 'plan', 'report', 'by'],
  photos: ['id', 'visit'],
  estimates: ['id', 'job', 'number', 'what', 'amount', 'taxRate', 'sent', 'answer', 'answered', 'who'],
  invoices: ['id', 'job', 'number', 'what', 'amount', 'taxRate', 'sent', 'due', 'void'],
  payments: ['id', 'invoice', 'day', 'amount', 'how'],
} satisfies { [K in keyof State]: (keyof State[K][number])[] }
type Name = keyof typeof TABLES
const NAMES = Object.keys(TABLES) as Name[]
const column = (field: string) => `"${field.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}"`

const READ = NAMES.map((name) => `select ${TABLES[name].map((f) => `${column(f)} as "${f}"`).join(', ')} from ${name} order by seq`).join(';')

/** Every list in one trip. `locked` already keeps others from writing. Outside it, all lists must come from the same moment. */
export async function load(db: pg.ClientBase | pg.Pool): Promise<State> {
  const alone = db instanceof pg.Pool
  const answers = (await db.query(alone ? `begin isolation level repeatable read read only;${READ};commit` : READ)) as unknown as pg.QueryResult[]
  return Object.fromEntries(NAMES.map((name, i) => [name, answers[alone ? i + 1 : i].rows])) as unknown as State
}

type Row = Record<string, unknown> & { id: string }

/** Rules never change a row in place, so a row that is still the same object needs no saving. */
export async function save(db: pg.ClientBase, before: State, after: State) {
  const rows = (s: State, name: Name) => s[name] as unknown as Row[]
  for (const name of [...NAMES].reverse()) {
    const kept = new Set(rows(after, name).map((r) => r.id))
    const gone = rows(before, name).filter((r) => !kept.has(r.id)).map((r) => r.id)
    if (gone.length) await db.query(`delete from ${name} where id = any($1)`, [gone])
  }
  for (const name of NAMES) {
    if (name === 'photos') continue // The photo address saves the picture itself.
    const old = new Set(rows(before, name))
    const fields = TABLES[name]
    const sql = `insert into ${name} (${fields.map(column).join(', ')}) values (${fields.map((_, i) => `$${i + 1}`).join(', ')}) on conflict (id) do update set ${fields.slice(1).map((f) => `${column(f)} = excluded.${column(f)}`).join(', ')}`
    for (const row of rows(after, name)) if (!old.has(row)) await db.query(sql, fields.map((f) => row[f]))
  }
}

/** One change at a time, so two people never overwrite each other or take the same invoice number. */
export async function locked<T>(pool: pg.Pool, work: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect()
  try {
    await db.query('begin')
    await db.query('select pg_advisory_xact_lock(1)')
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

/** `who` is found again inside the lock: somebody who was just taken out cannot save. */
export const change = (pool: pg.Pool, who: (s: State) => Person | null, action: Action, today: Day): Promise<{ me: Person; result: Result; state: State } | null> =>
  locked(pool, async (db) => {
    const before = await load(db)
    const me = who(before)
    if (!me) return null
    const result = act(before, me, action, today)
    if (result.ok) await save(db, before, result.state)
    return { me, result, state: result.ok ? result.state : before }
  })
