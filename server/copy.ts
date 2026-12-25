import { createHash } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'
import type pg from 'pg'
import { applyFiles } from './apply.ts'

// One file with the whole database, and how it goes back in an empty one. This is the only file whose queries do not name a company: it takes all of them. server/copies.ts says when.
// It works on the tables that the database has, so a new one is in the copy without doing anything. These are out: the sign-in, its counters and the list of files of db/, which goes in the first line.
// The bytes of a picture are never in the copy, only where they are.

const OUT = /^(auth_\w+|applied|tries)$/

// What a copy looks like: one line that says what is inside, one line for each row as Postgres writes it, and the checksum of all that. Postgres writes and reads the values, so none passes through a number of JavaScript.

interface Table { name: string; columns: string[]; rows: number }
interface Head { nevora: 1; at: string; applied: string[]; tables: Table[] }
export interface Copy extends Head { rowsOf: (table: string) => string[] }

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`
const sum = (text: string) => createHash('sha256').update(text).digest('hex')

/** The tables of a copy, each one after those that it points to. */
async function tablesOf(db: pg.ClientBase): Promise<Omit<Table, 'rows'>[]> {
  const { rows } = await db.query<{ name: string; columns: string[]; needs: string[] }>(`
    select c.relname as name, array(select attname::text from pg_attribute where attrelid = c.oid and attnum > 0 and not attisdropped order by attnum) as columns,
      array(select distinct f.confrelid::regclass::text from pg_constraint f where f.conrelid = c.oid and f.contype = 'f' and f.confrelid <> c.oid) as needs
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by c.relname`)
  const all = rows.filter((t) => !OUT.test(t.name)), done: typeof all = []
  while (done.length < all.length) {
    const next = all.filter((t) => !done.includes(t) && t.needs.every((n) => done.some((d) => d.name === n) || !all.some((d) => d.name === n)))
    if (!next.length) throw new Error('two tables point to each other')
    done.push(...next)
  }
  return done.map(({ name, columns }) => ({ name, columns: name === 'photos' ? columns.filter((c) => c !== 'data') : columns }))
}
/** In an order that does not depend on the database, so two readings of the same rows are the same text. */
const read = async (db: pg.ClientBase, { name, columns }: Omit<Table, 'rows'>) =>
  (await db.query<{ line: string }>(`select line from (select row_to_json(t)::text as line from (select ${columns.map(quote).join(', ')} from ${quote(name)}) as t) as lines order by line collate "C"`)).rows.map((r) => r.line)

/** Everything from one moment, whatever somebody saves meanwhile. */
export async function makeCopy(pool: pg.Pool, at: number): Promise<Buffer> {
  const db = await pool.connect()
  try {
    await db.query('begin transaction isolation level repeatable read, read only')
    await db.query(`set local timezone = 'UTC'`)
    const applied = (await db.query('select file from applied order by file')).rows.map((r) => r.file as string)
    const tables: Table[] = [], lines: string[] = []
    for (const table of await tablesOf(db)) {
      const rows = await read(db, table)
      tables.push({ ...table, rows: rows.length })
      for (const row of rows) lines.push(row)
    }
    const text = [JSON.stringify({ nevora: 1, at: new Date(at).toISOString(), applied, tables } satisfies Head), ...lines, ''].join('\n')
    return gzipSync(`${text}${sum(text)}\n`)
  } finally {
    await db.query('rollback').catch(() => {})
    db.release()
  }
}

/** Refuses one that is cut, changed or does not have the rows that it says. */
export function readCopy(data: Buffer): Copy {
  let text: string
  try { text = gunzipSync(data).toString('utf8') } catch { throw new Error('This file is not a copy, or it is not whole.') }
  const end = text.length - 65, lines = text.slice(0, end).split('\n')
  if (end < 1 || text.slice(end) !== `${sum(text.slice(0, end))}\n`) throw new Error('This copy is not whole: its checksum is another one.')
  const head = JSON.parse(lines[0]) as Head
  if (head.nevora !== 1) throw new Error('This copy is of another kind. Use the version of the software that made it.')
  // The first line and the empty one at the end.
  if (head.tables.reduce((n, t) => n + t.rows, 2) !== lines.length) throw new Error('This copy does not have the rows that it says.')
  return {
    ...head,
    rowsOf(name) {
      const i = head.tables.findIndex((t) => t.name === name), from = head.tables.slice(0, i).reduce((n, t) => n + t.rows, 1)
      return i < 0 ? [] : lines.slice(from, from + head.tables[i].rows)
    },
  }
}

/** Puts a copy in a database that has nothing. All its rows or none, and compared one by one before they stay. */
export async function restore(db: pg.ClientBase, data: Buffer) {
  const copy = readCopy(data)
  const there = (await db.query<{ name: string }>(`select tablename as name from pg_tables where schemaname = 'public'`)).rows.map((r) => r.name)
  const refuse = () => { throw new Error('This database is not empty, so nothing was changed. Make a new one, without tables, and put its address in DATABASE_URL.') }
  if (there.length && !there.includes('applied')) refuse()
  for (const name of there) if (name !== 'applied' && (await db.query(`select 1 from ${quote(name)} limit 1`)).rowCount) refuse()
  if (there.length) { const { rows } = await db.query<{ file: string }>('select file from applied'); if (rows.some((r) => !copy.applied.includes(r.file))) refuse() }

  // The tables as they were that day. The files of db/ that came later run after the rows are in, as they did in the real one.
  await applyFiles(db, undefined, copy.applied)
  await db.query('begin')
  try {
    await db.query(`set local timezone = 'UTC'`)
    for (const table of copy.tables) {
      const name = quote(table.name), columns = table.columns.map(quote).join(', '), rows = copy.rowsOf(table.name)
      // The rows are already as these functions left them.
      await db.query(`alter table ${name} disable trigger user`)
      for (let i = 0; i < rows.length; i += 500) await db.query(`insert into ${name} (${columns}) overriding system value select ${columns} from json_populate_recordset(null::${name}, $1::json)`, [`[${rows.slice(i, i + 500).join(',')}]`])
      const { rows: counted } = await db.query<{ column: string }>(`select attname as column from pg_attribute where attrelid = $1::regclass and attidentity <> ''`, [name])
      for (const { column } of counted) await db.query(`select setval(pg_get_serial_sequence($1, $2), coalesce(max(${quote(column)}), 0) + 1, false) from ${name}`, [name, column])
      await db.query(`alter table ${name} enable trigger user`)
      if ((await read(db, table)).join('\n') !== rows.join('\n')) throw new Error(`The rows of ${table.name} are not the same as in the copy, so nothing was kept.`)
    }
    await db.query('commit')
  } catch (error) {
    await db.query('rollback').catch(() => {})
    throw error
  }
  const { ran } = await applyFiles(db)
  const { rows: [{ lost }] } = await db.query<{ lost: number }>('select count(*)::int as lost from photos where data is null and key is null')
  return { at: copy.at, tables: copy.tables.map(({ name, rows }) => ({ name, rows })), ran, lost }
}
