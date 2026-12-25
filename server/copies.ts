import { createHash, timingSafeEqual } from 'node:crypto'
import type pg from 'pg'
import { MAX_STORE } from '../src/domain/files.ts'
import { makeCopy, readCopy } from './copy.ts'
import { resend, type Mail } from './mail.ts'
import { JPEG, newKey, sweep, writeDown, type Pictures } from './photos.ts'
import { MAX_MONTH, monthBefore } from './room.ts'
import { blobCopies, blobStorage, type Copies } from './storage.ts'

// The daily copy of the database, in the private storage. Vercel asks for it once a day (vercel.json), and `npm run db:restore` puts one in an empty database (server/copy.ts).
// The pictures that are still in the database get a second place in the storage first, because a copy has no bytes of any.

// Which copies stay

const NAME = /^copies\/(20\d\d)-(\d\d)-(\d\d)\.jsonl\.gz$/
export const nameOf = (day: string) => `copies/${day}.jsonl.gz`
const DAYS = 14, MONTHS = 6

/** The names that go: neither of the last 14 days nor the first one of its month in the last 6. A name that is not exactly one of ours never goes. */
export function oldCopies(names: string[], today: string): string[] {
  const ours = names.filter((n) => NAME.test(n)).sort(), dayOf = (n: string) => n.slice(7, 17), months = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7))
  const since = new Date(Date.parse(today) - (DAYS - 1) * 86400_000).toISOString().slice(0, 10)
  return ours.filter((n) => {
    const day = dayOf(n), first = ours.find((o) => dayOf(o).slice(0, 7) === day.slice(0, 7)) === n
    return day < since && !(first && months(today) - months(day) <= MONTHS)
  })
}

// The address that Vercel calls

const why = (error: unknown) => (error instanceof Error ? error.message : 'unknown error')
const answer = (body: object, status: number) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } })
const digest = (text: string) => createHash('sha256').update(text).digest()

/** Gives the pictures that are only in the database a second place in the storage, some each day. They stay in the database. The answer is how many still wait. */
async function copyPictures(pool: pg.Pool, storage: Pictures, at: number, most = 200): Promise<number> {
  // The uploads of the crews go first, so these never take the last ones of the month or of the space.
  const { rows: [{ month, size }] } = await pool.query<{ month: number; size: number }>(`select count(*) filter (where at > $1)::int as month, coalesce(sum(size), 0)::float8 as size
    from (select company, size, stored as at from photos where key is not null union all select company, size, at from files) as kept`, [monthBefore(at)])
  const { rows } = await pool.query<{ company: string; id: string; size: number; wait: number }>('select company, id, size, count(*) over ()::int as wait from photos where key is null and data is not null order by seq limit $1', [Math.max(1, Math.min(most, MAX_MONTH - 600 - month))])
  let left = rows[0]?.wait ?? 0, taken = size
  if (month >= MAX_MONTH - 600) return left
  for (let i = 0; i < rows.length; i += 5) {
    const some = rows.slice(i, i + 5)
    taken += some.reduce((n, p) => n + p.size, 0)
    if (taken > MAX_STORE) break
    await Promise.all(some.map(async ({ company, id }) => {
      const { rows: [row] } = await pool.query<{ data: Buffer }>('select data from photos where company = $1 and id = $2', [company, id])
      if (!row) return
      const key = newKey(company)
      await writeDown(pool, company, key, at)
      await storage.write(key, JPEG, row.data)
      // Deleted meanwhile, it stays on the list of what has to go.
      await pool.query('with kept as (update photos set key = $3, stored = $4 where company = $1 and id = $2 and key is null returning 1) delete from strays where company = $1 and key = $3 and exists (select from kept)', [company, id, key, new Date(at)])
      left--
    }))
  }
  return left
}

export interface Setup {
  secret: string | undefined
  storage: Pictures | null
  copies: Copies | null
  /** Tells the person who runs the software. */
  tell: (mail: Pick<Mail, 'subject' | 'text'>) => Promise<void>
}
/** GET makes the copy of today, once. Everything that went wrong is in the answer, in the log and in an email, without a name or a value of any company. */
export const createCopyApi = (pool: pg.Pool, { secret, storage, copies, tell }: Setup, clock = Date.now) => async (request: Request): Promise<Response> => {
  if (!secret || !copies || !storage) {
    const missing = [!secret && 'CRON_SECRET', !copies && 'BLOB_STORE_ID'].filter(Boolean)
    console.error('nevora-field: there is no daily copy. Missing:', missing.join(', '))
    return answer({ copy: 'off', missing }, 503)
  }
  if (!timingSafeEqual(digest(request.headers.get('authorization') ?? ''), digest(`Bearer ${secret}`))) return answer({ error: 'secret' }, 401)
  if (request.method !== 'GET') return answer({ error: 'method' }, 405)

  const at = clock(), day = new Date(at).toISOString().slice(0, 10), name = nameOf(day), wrong: string[] = []
  const step = async <T>(what: string, work: () => Promise<T>): Promise<T | null> => {
    try { return await work() } catch (error) {
      console.error(`nevora-field: the daily copy, ${what}:`, why(error))
      wrong.push(what)
      return null
    }
  }
  const waiting = await step('pictures', () => copyPictures(pool, storage, at))
  /** What the storage really has for today, read back. */
  const there = async () => { const data = await copies.read(name); return data && { copy: readCopy(data), size: data.length } }
  const made = await step('copy', async () => {
    // Vercel may call twice. A good one of today stays, and one that is not whole is written again.
    const before = await there().catch(() => null)
    if (before?.copy.at.startsWith(day)) return { ...before, again: true }
    const data = await makeCopy(pool, at)
    await copies.write(name, data)
    const saved = await there()
    if (!saved?.copy.at.startsWith(day)) throw new Error('it is not there')
    return { ...saved, again: false }
  })
  // Without a good one of today, every older one stays.
  const kept = made && await step('old copies', async () => {
    const all = await copies.list(), old = oldCopies(all.map((c) => c.name), day)
    if (old.length) await copies.remove(old)
    return all.filter((c) => NAME.test(c.name) && !old.includes(c.name))
  })
  const swept = await step('pictures without a photo', () => sweep(pool, storage, at, null, 200))
  if (swept) wrong.push('pictures without a photo')
  const used = await step('space', async () => {
    const { rows: [{ size }] } = await pool.query<{ size: number }>('select coalesce(sum(size), 0)::float8 as size from (select company, size from photos union all select company, size from files) as kept')
    return size + (kept?.reduce((n, c) => n + c.size, 0) ?? 0)
  })
  if (used !== null && used > MAX_STORE * 0.9) wrong.push('almost no space left')

  const said = { ok: !wrong.length, day, wrong, rows: made?.copy.tables.reduce((n, t) => n + t.rows, 0) ?? null, size: made?.size ?? null, copies: kept?.length ?? null, waiting, usedMB: used === null ? null : Math.round(used / 1e6) }
  const first = made && !made.again && kept?.filter((c) => c.name.slice(7, 14) === day.slice(0, 7)).length === 1
  if (wrong.length || first) {
    const text = wrong.length ? `${made ? 'The copy of today is there, but something needs you' : 'There is no copy of today'}: ${wrong.join(', ')}.\n\nThe log of /api/copy in Vercel says more. README.md explains what to do.` : `The daily copies work. There are ${kept!.length}, and the one of today has ${said.rows} rows.${waiting ? ` ${waiting} photos are only in the database and wait for their second place.` : ''}\n\nThis arrives once a month. If a month goes by without it, look at the cron job in Vercel.`
    await tell({ subject: `NEVORA Field: ${wrong.length ? 'the daily copy needs you' : 'the daily copies work'} (${day})`, text }).catch((error) => console.error('nevora-field: an email about the daily copy was not sent:', why(error)))
  }
  if (!wrong.length) console.log('nevora-field: daily copy', JSON.stringify(said))
  return answer(said, wrong.length ? 500 : 200)
}

/** README.md lists the variables. */
export function siteCopy(env: Record<string, string | undefined>): Setup {
  return {
    secret: env.CRON_SECRET, storage: blobStorage(env), copies: blobCopies(env),
    tell: async (mail) => {
      const mailer = resend(env)
      if (mailer && env.COPY_EMAIL) await mailer.send({ to: [env.COPY_EMAIL], ...mail })
    },
  }
}
