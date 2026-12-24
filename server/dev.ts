import { randomBytes } from 'node:crypto'
import type { ServerResponse } from 'node:http'
import pg from 'pg'
import { loadEnv, type Connect, type Plugin } from 'vite'
import { seed } from '../src/domain/seed.ts'
import { dayOf } from '../src/domain/time.ts'
import { createPhotoApi, createWorkApi } from './api.ts'
import { load, locked, save } from './data.ts'
import { startPostgres } from './postgres.ts'
import { createAuthApi, siteAuth } from './site.ts'

/** Uses DATABASE_URL from .env.local. Without it, starts a temporary database with example data. */
async function open(mode: string) {
  const url = process.env.DATABASE_URL ?? loadEnv(mode, process.cwd(), '').DATABASE_URL
  if (url) return new pg.Pool({ connectionString: url })
  const temporary = await startPostgres()
  process.once('exit', temporary.stop)
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => process.exit())
  const pool = new pg.Pool({ connectionString: temporary.url })
  pool.on('error', () => {}) // The database stops before the pool when the server closes.
  await locked(pool, async (db) => save(db, await load(db), seed(dayOf(Date.now()))))
  console.log('\n  Temporary database with example data. Sign in as elena@example.com (owner) or marta@example.com (crew). The link appears here.\n')
  return pool
}

type Api = (r: Request) => Promise<Response>

/** The same addresses that Vercel serves from api/. */
async function start(mode: string, host: string): Promise<Record<string, Api>> {
  const pool = await open(mode)
  const auth = siteAuth(pool, { SITE_URL: `http://${host}`, AUTH_SECRET: randomBytes(32).toString('hex'), ...loadEnv(mode, process.cwd(), ''), ...process.env })
  return { work: createWorkApi(pool, auth), photo: createPhotoApi(pool, auth), auth: createAuthApi(auth) }
}

async function answer(api: Api, req: Connect.IncomingMessage, res: ServerResponse) {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk)
  const headers = Object.entries(req.headers).filter((h): h is [string, string] => typeof h[1] === 'string')
  const response = await api(new Request(`http://${req.headers.host}${req.originalUrl}`, { method: req.method, headers, ...(chunks.length && { body: Buffer.concat(chunks) }) }))
  res.writeHead(response.status, { ...Object.fromEntries(response.headers), 'set-cookie': response.headers.getSetCookie() })
  res.end(Buffer.from(await response.arrayBuffer()))
}

/** Runs the server inside `npm run dev`. */
export function workApi(): Plugin {
  let apis: Promise<Record<string, Api>> | undefined
  let mode = ''
  return {
    name: 'work-api',
    configResolved: (config) => { mode = config.mode },
    configureServer: ({ middlewares }) => {
      for (const name of ['work', 'photo', 'auth'])
        middlewares.use(`/api/${name}`, (req, res, next) => {
          apis ??= start(mode, req.headers.host!)
          apis.then((all) => answer(all[name], req, res)).catch(next)
        })
    },
  }
}
