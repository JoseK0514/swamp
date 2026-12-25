import { readdirSync, readFileSync } from 'node:fs'
import type pg from 'pg'
import { load } from './data.ts'

/**
 * Runs the files of db/ that this database does not have yet, in order, and writes down their names.
 * All of it happens or none of it. `from` is for a database whose first files were run by hand: the ones before it are only written down.
 * `only` is for server/copy.ts, which puts rows back in the tables of another day.
 */
export async function applyFiles(db: pg.ClientBase, from?: string, only?: string[]) {
  const here = readdirSync('db').filter((f) => f.endsWith('.sql')).sort(), files = only ?? here
  if (only?.some((f) => !here.includes(f))) throw new Error('This needs a newer version of the software: db/ does not have all of its files.')
  await db.query('begin')
  try {
    await db.query('select pg_advisory_xact_lock(1)')
    const used = (await db.query(`select to_regclass('settings') is not null as used`)).rows[0].used as boolean
    await db.query('create table if not exists applied (file text primary key, at timestamptz not null default now())')
    const known = (await db.query('select file from applied')).rows.map((r) => r.file as string)
    if (from) {
      if (known.length) throw new Error('This database already has its record. Leave out --from.')
      if (!used) throw new Error('This database is empty. Leave out --from.')
      if (files.filter((f) => f.startsWith(from)).length !== 1) throw new Error(`--from needs the number of one file: ${files.join(', ')}`)
    } else if (used && !known.length) throw new Error('This database has tables but no record of its files. Say which file is the first one missing, for example: npm run db:apply -- --from 003')
    const noted = from ? files.filter((f) => f < from) : []
    const ran = files.filter((f) => !known.includes(f) && !noted.includes(f))
    for (const file of ran) await db.query(readFileSync(`db/${file}`, 'utf8'))
    for (const file of [...noted, ...ran]) await db.query('insert into applied (file) values ($1)', [file])
    // Reads every column that the software uses, so a wrong --from fails here and changes nothing.
    if (!only) await load(db, 'main')
    await db.query('commit')
    return { noted, ran }
  } catch (error) {
    await db.query('rollback').catch(() => {})
    throw error
  }
}
