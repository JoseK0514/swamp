import type pg from 'pg'
import { dayOf } from '../src/domain/time.ts'
import type { Day, Problem, State, View } from '../src/domain/types.ts'
import { viewFor } from '../src/domain/view.ts'
import type { Auth } from './auth.ts'
import { change, load, locked } from './data.ts'
import { BadInput, id, readAction } from './input.ts'

// The two addresses of the software. Each one finds the person first, and answers only with viewFor.

/** "problem" means that nothing was saved. */
export interface Reply { today: Day; view: View; problem?: Problem }

const MAX_BODY = 60_000
/** Phones send about half a megabyte. Vercel stops at 4.5. */
const MAX_PHOTO = 3_000_000
/** All photos together, so they never fill the free database. */
const MAX_PHOTOS_SIZE = 300_000_000
const MAX_PER_VISIT = 12

class Refused extends Error {
  status: number
  constructor(status: number, reason: string) { super(reason); this.status = status }
}
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

const guard = (work: (request: Request) => Promise<Reply | Response>) => async (request: Request): Promise<Response> => {
  try {
    const answer = await work(request)
    return answer instanceof Response ? answer : json(answer)
  } catch (error) {
    if (error instanceof Refused) return json({ error: error.message }, error.status)
    // The message only. Database errors can carry private details in other fields.
    console.error('swamp:', error instanceof Error ? error.message : 'unknown error')
    return json({ error: 'server' }, 500)
  }
}

const personIn = (email: string) => (s: State) => s.people.find((p) => p.active && p.email === email) ?? null
async function emailFrom(auth: Pick<Auth, 'emailOf'>, request: Request) {
  const email = await auth.emailOf(request.headers)
  if (!email) throw new Refused(401, 'signed-out')
  return email
}
const signedOut = (): never => { throw new Refused(401, 'signed-out') }
/** Browsers name the page that sends a change. Another website is refused, whatever cookie comes with it. */
function sameSite(auth: Pick<Auth, 'site'>, request: Request) {
  const from = request.headers.get('origin')
  if (from !== null && from !== auth.site) throw new Refused(403, 'origin')
}

/** GET reads. POST does one action from src/domain/actions.ts. */
export const createWorkApi = (pool: pg.Pool, auth: Pick<Auth, 'emailOf' | 'site'>, clock = Date.now) =>
  guard(async (request) => {
    const today = dayOf(clock())
    const who = personIn(await emailFrom(auth, request))
    if (request.method === 'GET') {
      const state = await load(pool)
      return { today, view: viewFor(state, who(state) ?? signedOut()) }
    }
    if (request.method !== 'POST') throw new Refused(405, 'method')
    sameSite(auth, request)
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new Refused(415, 'type')
    const body = await request.text()
    if (body.length > MAX_BODY) throw new Refused(413, 'size')
    let action
    try { action = readAction(JSON.parse(body)) } catch (error) {
      if (error instanceof BadInput || error instanceof SyntaxError) throw new Refused(400, 'input')
      throw error
    }
    const done = (await change(pool, who, action, today)) ?? signedOut()
    return { today, view: viewFor(done.state, done.me), ...(!done.result.ok && { problem: done.result.problem }) }
  })

/** GET opens a photo. POST adds one to a visit. Both only for somebody who can see that visit. */
export const createPhotoApi = (pool: pg.Pool, auth: Pick<Auth, 'emailOf' | 'site'>, clock = Date.now) =>
  guard(async (request) => {
    const who = personIn(await emailFrom(auth, request))
    const url = new URL(request.url)
    const read = (name: string) => { try { return id(url.searchParams.get(name)) } catch { throw new Refused(400, 'input') } }
    const photo = read('id')

    if (request.method === 'GET') {
      const state = await load(pool)
      const seen = viewFor(state, who(state) ?? signedOut())
      if (!seen.photos.some((p) => p.id === photo)) throw new Refused(404, 'photo')
      const { rows } = await pool.query('select data from photos where id = $1', [photo])
      return new Response(new Uint8Array(rows[0].data), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' } })
    }
    if (request.method !== 'POST') throw new Refused(405, 'method')
    sameSite(auth, request)
    const visit = read('visit')
    if (Number(request.headers.get('content-length')) > MAX_PHOTO) throw new Refused(413, 'size')
    const data = Buffer.from(await request.arrayBuffer())
    if (data.length > MAX_PHOTO) throw new Refused(413, 'size')
    // The start of every JPEG. Nothing else is kept or served.
    if (request.headers.get('content-type') !== 'image/jpeg' || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) throw new Refused(415, 'type')
    return locked(pool, async (db) => {
      const before = await load(db)
      const me = who(before) ?? signedOut()
      const seen = viewFor(before, me)
      const v = seen.visits.find((x) => x.id === visit)
      if (!v) throw new Refused(404, 'visit')
      if (me.role !== 'owner' && seen.orders.find((o) => o.id === v.job)!.stage === 'done') throw new Refused(409, 'locked')
      if (!before.photos.some((p) => p.id === photo)) {
        const { rows } = await db.query('select coalesce(sum(size), 0)::float8 as total from photos')
        if (rows[0].total + data.length > MAX_PHOTOS_SIZE || before.photos.filter((p) => p.visit === visit).length >= MAX_PER_VISIT) throw new Refused(507, 'full')
        await db.query('insert into photos (id, visit, size, data) values ($1, $2, $3, $4)', [photo, visit, data.length, data])
      }
      return { today: dayOf(clock()), view: viewFor(await load(db), me) }
    })
  })
