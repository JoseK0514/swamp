import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { dayOf } from '../src/domain/time.ts'
import { applyFiles } from './apply.ts'
import { change } from './data.ts'
import { BadInput, readAction } from './input.ts'

// The commands that prepare a database: npm run db:apply and npm run db:owner. README.md explains both.

const HELP = 'npm run db:apply [-- --from 003]\nnpm run db:owner -- "Name" name@example.com'

/** An owner adds the other people in the software. The first one has nobody to add them. */
async function addOwner(pool: pg.Pool, name: string, email: string) {
  const action = readAction({ do: 'savePerson', id: randomUUID(), person: { name, email, role: 'owner', active: true } })
  const command = { id: 'command', name: '', email: null, role: 'owner', active: true } as const
  const done = await change(pool, () => command, action, dayOf(Date.now()))
  if (!done!.result.ok) throw new Error('Somebody already has that email.')
}

async function main([command, ...rest]: string[]) {
  const apply = command === 'apply' && (!rest.length || (rest.length === 2 && rest[0] === '--from'))
  if (!apply && !(command === 'owner' && rest.length === 2)) throw new Error(HELP)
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
      await addOwner(pool, rest[0], rest[1])
      console.log('Owner added. They can sign in with that email.')
    }
  } finally { await pool.end() }
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error instanceof BadInput ? 'That name or email is not valid.' : error instanceof Error ? error.message || 'No connection to the database.' : error)
  process.exitCode = 1
})
