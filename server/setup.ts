import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import pg from 'pg'
import { DEFAULTS, type Company } from '../src/domain/types.ts'
import type { Action } from '../src/domain/actions.ts'
import { applyFiles } from './apply.ts'
import { readCopy, restore } from './copy.ts'
import { addCompany, change } from './data.ts'
import { BadInput, companyName, readAction } from './input.ts'

// The commands that prepare a database: npm run db:apply, npm run db:owner and npm run db:restore. README.md explains them.

const HELP = 'npm run db:apply [-- --from 003]\nnpm run db:owner -- "Name" name@example.com ["Company"]\nnpm run db:restore -- 2026-12-24.jsonl.gz [--look]'

const command = { id: 'command', name: '', email: null, role: 'owner', active: true } as const
/** The same rules as in the site, but nobody has to be there yet. */
async function run(pool: pg.Pool, company: string, action: Action) {
  const done = await change(pool, { company, me: () => command }, action, Date.now())
  return done!.result.ok
}

/**
 * The id of the company with this name, or of a new one. Nobody can make one from the site.
 * Without a name it is the only company, or the first one.
 */
async function companyFor(pool: pg.Pool, name?: string) {
  const { rows } = await pool.query<Company>('select c.id, coalesce(s.name, c.name) as name from companies c left join settings s on s.company = c.id order by c.created')
  const id = randomUUID()
  if (name === undefined) {
    if (rows.length > 1) throw new Error(`Say which company, after the email: ${rows.map((r) => `"${r.name}"`).join(', ')}. Another name makes a new one.`)
    if (!rows.length) await addCompany(pool, { id: 'main', name: 'Main' })
    return rows[0]?.id ?? 'main'
  }
  const same = rows.filter((r) => r.name.toLowerCase() === name.toLowerCase())
  if (same.length > 1) throw new Error('Two companies have that name. Change one in its settings first.')
  if (same.length) return same[0].id
  await addCompany(pool, { id, name })
  await run(pool, id, { do: 'saveSettings', company: name, ...DEFAULTS })
  console.log(`New company: ${name}`)
  return id
}

/** An owner adds the other people in the software. The first one has nobody to add them. */
async function addOwner(pool: pg.Pool, name: string, email: string, company?: string) {
  const action = readAction({ do: 'savePerson', id: randomUUID(), person: { name, email, role: 'owner', active: true } })
  if (!(await run(pool, await companyFor(pool, company === undefined ? company : companyName(company)), action))) throw new Error('Somebody already has that email.')
}

async function main([command, ...rest]: string[]) {
  const apply = command === 'apply' && (!rest.length || (rest.length === 2 && rest[0] === '--from'))
  const back = command === 'restore' && rest[0] && (rest.length === 1 || (rest.length === 2 && rest[1] === '--look'))
  if (back) {
    const data = readFileSync(rest[0]), { at, tables } = readCopy(data)
    console.log(`Copy of ${at}. It is whole.\n${tables.map((t) => `  ${t.name}: ${t.rows}`).join('\n')}`)
    if (rest[1]) return
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is missing. Put the address of the empty database before the command.')
    const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15_000 })
    await db.connect()
    try {
      const { ran, lost } = await restore(db, data)
      console.log(`Restored, and every row is the same as in the copy.${ran.length ? ` Then applied: ${ran.join(', ')}` : ''}`)
      if (lost) console.log(`${lost} photos had their picture only in the old database, and it is not here.`)
    } finally { await db.end() }
    return
  }
  if (!apply && !(command === 'owner' && (rest.length === 2 || rest.length === 3))) throw new Error(HELP)
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is missing. Put it in .env.local or before the command.')
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1, connectionTimeoutMillis: 15_000 })
  try {
    if (apply) {
      const db = await pool.connect()
      try {
        const { noted, ran } = await applyFiles(db, rest[1])
        if (noted.length) console.log(`Written down as already there: ${noted.join(', ')}`)
        console.log(ran.length ? `Applied: ${ran.join(', ')}` : 'Nothing to apply.')
      } finally { db.release() }
    } else {
      await addOwner(pool, rest[0], rest[1], rest[2])
      console.log('Owner added. They can sign in with that email.')
    }
  } finally { await pool.end() }
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error instanceof BadInput ? 'That name or email is not valid.' : error instanceof Error ? error.message || 'No connection to the database.' : error)
  process.exitCode = 1
})
