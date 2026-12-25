import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'
import { loadEnv, type Connect, type Plugin } from 'vite'
import { createWorkApi } from './api.ts'
import { createCopyApi, siteCopy } from './copies.ts'
import { createExportApi } from './export.ts'
import { createFileApi } from './files.ts'
import { createPaperApi } from './paper.ts'
import { createPhotoApi } from './photos.ts'
import { fillExample, startPostgres } from './postgres.ts'
import { createAuthApi, siteAuth, sitePaper } from './site.ts'
import { blobStorage, diskStorage } from './storage.ts'

/** Uses DATABASE_URL from .env.local. Without it, starts a temporary database with example data. */
async function open(mode: string) {
  const url = process.env.DATABASE_URL ?? loadEnv(mode, process.cwd(), '').DATABASE_URL
  if (url) return new pg.Pool({ connectionString: url })
  const temporary = await startPostgres()
  process.once('exit', temporary.stop)
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => process.exit())
  const pool = new pg.Pool({ connectionString: temporary.url })
  pool.on('error', () => {}) // The database stops before the pool when the server closes.
  await fillExample(pool, Date.now())
  console.log('\n  Temporary database with example data. Sign in as elena@example.com (owner), dana@example.com (manager) or marta@example.com (crew). The link appears here.\n')
  return pool
}

type Api = (r: Request) => Promise<Response>

/** Files for the temporary database, in a folder that goes away with it. */
function temporaryFiles() {
  const folder = mkdtempSync(join(tmpdir(), 'nevora-field-files-'))
  process.once('exit', () => rmSync(folder, { recursive: true, force: true }))
  return diskStorage(folder, '/api/disk', randomBytes(32).toString('hex'))
}

/** The same addresses that Vercel serves from api/, and /api/disk in place of the live storage. */
async function start(mode: string, host: string): Promise<Record<string, Api>> {
  const pool = await open(mode)
  const env: Record<string, string | undefined> = { SITE_URL: `http://${host}`, AUTH_SECRET: randomBytes(32).toString('hex'), ...loadEnv(mode, process.cwd(), ''), ...process.env }
  const auth = siteAuth(pool, env)
  const disk = env.DATABASE_URL ? null : temporaryFiles()
  const storage = disk ?? blobStorage(env)
  return { work: createWorkApi(pool, auth, Date.now, storage), photo: createPhotoApi(pool, auth, Date.now, storage), file: createFileApi(pool, auth, storage), paper: createPaperApi(pool, sitePaper(env)), export: createExportApi(pool, auth), copy: createCopyApi(pool, siteCopy(env)), auth: createAuthApi(auth), ...(disk && { disk: disk.open }) }
}

async function answer(api: Api, req: Connect.IncomingMessage, res: ServerResponse) {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk)
  const headers = Object.entries(req.headers).filter((h): h is [string, string] => typeof h[1] === 'string')
  const response = await api(new Request(`http://${req.headers.host}${req.originalUrl}`, { method: req.method, headers, ...(chunks.length && { body: Buffer.concat(chunks) }) }))
  res.writeHead(response.status, { ...Object.fromEntries(response.headers), 'set-cookie': response.headers.getSetCookie() })
  res.end(Buffer.from(await response.arrayBuffer()))
}

/** The headers that Vercel adds to every page, so `npm run preview` refuses the same things as the real site. */
const onlineHeaders = () => (JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { headers: { key: string; value: string }[] }[] }).headers.flatMap((h) => h.headers)

/** Runs the server inside `npm run dev`, and inside `npm run preview` with the built site. */
export function workApi(): Plugin {
  let apis: Promise<Record<string, Api>> | undefined
  let mode = ''
  const serve = (middlewares: Connect.Server) => {
    for (const name of ['work', 'photo', 'file', 'disk', 'export', 'paper', 'copy', 'auth'])
      middlewares.use(`/api/${name}`, (req, res, next) => {
        apis ??= start(mode, req.headers.host!)
        apis.then((all) => (all[name] ? answer(all[name], req, res) : next())).catch(next)
      })
  }
  return {
    name: 'work-api',
    configResolved: (config) => { mode = config.mode },
    configureServer: ({ middlewares }) => serve(middlewares),
    configurePreviewServer: ({ middlewares }) => {
      const headers = onlineHeaders()
      middlewares.use((_, res, next) => { for (const { key, value } of headers) res.setHeader(key, value); next() })
      serve(middlewares)
    },
  }
}
