import { attachDatabasePool } from '@vercel/functions'
import pg from 'pg'

/** One pool per function on Vercel. Closes idle connections before Vercel pauses the server, so the database can sleep. */
export function vercelPool() {
  if (!process.env.DATABASE_URL) throw new Error('nevora-field: missing DATABASE_URL')
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 10_000 })
  // The database may close an idle connection first. Without this line that stops the whole server.
  pool.on('error', (error) => console.error('nevora-field: idle connection closed:', error.message))
  attachDatabasePool(pool)
  return pool
}
