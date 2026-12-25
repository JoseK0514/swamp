import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import pg from 'pg'
import { examples } from '../src/domain/seed.ts'
import { applyFiles } from './apply.ts'
import { addCompany, load, locked, save } from './data.ts'

// A temporary Postgres for tests and for trying the software on this computer.

function binaries() {
  const debian = '/usr/lib/postgresql'
  const folders = [...(existsSync(debian) ? readdirSync(debian).sort((a, b) => Number(b) - Number(a)).map((v) => join(debian, v, 'bin')) : []), ...(process.env.PATH ?? '').split(delimiter)]
  const found = folders.find((f) => existsSync(join(f, 'initdb')))
  if (!found) throw new Error('This needs Postgres 15 or later installed on this computer, or DATABASE_URL in .env.local.')
  return found
}

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number }
      server.close(() => resolve(port))
    })
  })

/** Starts an empty database with the tables from db/. stop() removes it. */
export async function startPostgres() {
  const bin = binaries()
  const folder = mkdtempSync(join(tmpdir(), 'nevora-field-db-'))
  const port = await freePort()
  // Postgres refuses to run as root.
  const root = process.getuid?.() === 0
  const run = (name: string, ...args: string[]) =>
    root ? execFileSync('runuser', ['-u', 'postgres', '--', join(bin, name), ...args], { stdio: 'ignore', cwd: '/' }) : execFileSync(join(bin, name), args, { stdio: 'ignore' })
  if (root) chmodSync(folder, 0o777)
  const data = join(folder, 'data')
  run('initdb', '-D', data, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-sync')
  run('pg_ctl', '-D', data, '-w', '-l', join(folder, 'log'), '-o', `-p ${port} -k ${folder} -c listen_addresses=127.0.0.1 -c fsync=off`, 'start')
  const url = `postgres://postgres@127.0.0.1:${port}/postgres`
  const db = new pg.Client(url)
  await db.connect()
  await applyFiles(db)
  await db.end()
  return {
    url,
    stop() {
      run('pg_ctl', '-D', data, '-m', 'immediate', 'stop')
      rmSync(folder, { recursive: true, force: true })
    },
  }
}

/** Two made-up companies. Elena owns both, and their rows repeat ids and numbers. */
export async function fillExample(pool: pg.Pool, at: number) {
  for (const [id, state] of Object.entries(examples(at))) {
    await addCompany(pool, { id, name: id })
    await locked(pool, id, async (db) => save(db, id, await load(db, id), state))
  }
}
