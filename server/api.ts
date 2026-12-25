import type pg from 'pg'
import { MAX } from '../src/domain/actions.ts'
import { nowFor } from '../src/domain/time.ts'
import { runs, type Day, type Person, type Problem, type State, type View } from '../src/domain/types.ts'
import { pack, viewFor, type Sent } from '../src/domain/view.ts'
import type { Auth } from './auth.ts'
import { change, findCaller, loadFor, loadNamed, loadOlder, locked, type Caller } from './data.ts'
import { BadInput, id, readAction, readOlder } from './input.ts'
import type { Storage } from './storage.ts'

// The addresses for work and photos. Each one finds the person and the company first, and answers only with viewFor.
// server/files.ts uses the same first steps for files.

/** "problem" means that nothing was saved. The page gets `view` as `pack` leaves it. */
export interface Reply { today: Day; /** The time here, because the clock of a phone can be wrong. */ at: number; view: View; problem?: Problem }
/** Some of the older jobs, the last ones that closed first, without their notes, tasks and links. `total` is how many there are. */
export interface OlderReply { view: View; total: number }

const MAX_BODY = 60_000
/** Phones send about half a megabyte. Vercel stops at 4.5. */
const MAX_PHOTO = 3_000_000
/** All photos of a company together, so they never fill the database. */
const MAX_PHOTOS_SIZE = 300_000_000

/** Older jobs that a page can have open at once. */
const MAX_OPEN = 20

/** Ends a request with this status. */
export class Refused extends Error {
  status: number
  constructor(status: number, reason: string) { super(reason); this.status = status }
}
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } })

export const guard = (work: (request: Request) => Promise<object>) => async (request: Request): Promise<Response> => {
  try {
    const answer = await work(request)
    return answer instanceof Response ? answer : json(answer)
  } catch (error) {
    if (error instanceof Refused) return json({ error: error.message }, error.status)
    // The message only. Database errors can carry private details in other fields.
    console.error('nevora-field:', error instanceof Error ? error.message : 'unknown error')
    return json({ error: 'server' }, 500)
  }
}

export type Session = Pick<Auth, 'emailOf' | 'site'>
export const signedOut = (): never => { throw new Refused(401, 'signed-out') }
/** They are signed in, and that company does not have them any more. Only that person learns it. */
export const left = (): never => { throw new Refused(401, 'left') }
/** Who asks, and in which company. A picture or a download cannot send a header, so its address names the company. */
export async function enter(pool: pg.Pool, auth: Session, request: Request): Promise<Caller> {
  const email = await auth.emailOf(request.headers)
  const asked = request.headers.get('x-company') ?? new URL(request.url).searchParams.get('company')
  const caller = email ? (await findCaller(pool, email, asked)) ?? left() : signedOut(), open = request.headers.get('x-jobs')
  return open === null ? caller : { ...caller, jobs: open.split(',').filter((x) => /^[\w-]{1,40}$/.test(x)).slice(0, MAX_OPEN) }
}
/** Browsers name the page that sends a change. Another website is refused, whatever cookie comes with it. */
export function sameSite(auth: Pick<Session, 'site'>, request: Request) {
  const from = request.headers.get('origin')
  if (from !== null && from !== auth.site) throw new Refused(403, 'origin')
}
/** The body of a change, already parsed. */
export async function bodyOf(request: Request, max = MAX_BODY): Promise<unknown> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new Refused(415, 'type')
  const body = await request.text()
  if (body.length > max) throw new Refused(413, 'size')
  try { return JSON.parse(body) } catch { throw new Refused(400, 'input') }
}
/** What a person receives after any request. The day is the one of this company. */
export const reply = (at: number, state: State, me: Person, caller: Caller, problem?: Problem): Omit<Reply, 'view'> & { view: View | Sent } => {
  const view = viewFor(state, me, caller)
  return { today: nowFor(state, at).today, at, view: caller.jobs ? pack(view) : view, ...(problem && { problem }) }
}

/** A page from before 009_papers.sql finishes a paper with only its id and day. It gets "gone", so it asks to load again, and nothing is saved. For this release only. */
const isOld = (body: unknown) => {
  const { do: name, ...rest } = (typeof body === 'object' && body ? body : {}) as Record<string, unknown>
  return (name === 'sendEstimate' || name === 'sendInvoice') && Object.keys(rest).sort().join() === 'day,id'
}

/** GET reads, or gives some of the older jobs that `x-older` describes: a header, because it can have the name of a customer and addresses go to the log. POST does one action from src/domain/actions.ts. Without `storage` the files stay where they are. */
export const createWorkApi = (pool: pg.Pool, auth: Session, clock = Date.now, storage: Pick<Storage, 'remove'> | null = null) =>
  guard(async (request) => {
    const at = clock()
    const caller = await enter(pool, auth, request)
    if (request.method === 'GET') {
      const older = request.headers.get('x-older')
      if (older !== null) {
        let asked
        try { asked = readOlder(JSON.parse(decodeURIComponent(older))) } catch { throw new Refused(400, 'input') }
        const me = caller.me(await loadNamed(pool, caller.company, [])) ?? left()
        const { state, total } = await loadOlder(pool, caller.company, at, me, asked)
        return { view: pack(viewFor(state, me, caller)), total }
      }
      const state = await loadFor(pool, caller, at)
      return reply(at, state, caller.me(state) ?? left(), caller)
    }
    if (request.method !== 'POST') throw new Refused(405, 'method')
    sameSite(auth, request)
    const body = await bodyOf(request)
    if (isOld(body)) {
      const state = await loadFor(pool, caller, at)
      return reply(at, state, caller.me(state) ?? left(), caller, 'gone')
    }
    let action
    try { action = readAction(body) } catch (error) {
      if (error instanceof BadInput) throw new Refused(400, 'input')
      throw error
    }
    const { me, result, state } = (await change(pool, caller, action, at)) ?? left()
    // Only after the row is gone for good. The person does not wait for a retry: sending it again removes it again.
    if (action.do === 'removeFile' && result.ok) await storage?.remove(`${caller.company}/${action.id}`).catch((error) => console.error('nevora-field: a removed file is still stored:', error instanceof Error ? error.message : 'unknown error'))
    return reply(at, state, me, caller, result.ok ? undefined : result.problem)
  })

/** GET opens a photo. POST adds one to a visit. Both only for somebody who can see that visit, or for a photo that this person announced in their report: then the job may be closed, or not theirs any more. */
export const createPhotoApi = (pool: pg.Pool, auth: Session, clock = Date.now) =>
  guard(async (request) => {
    const caller = await enter(pool, auth, request)
    const { company } = caller
    const url = new URL(request.url)
    const read = (name: string) => { try { return id(url.searchParams.get(name)) } catch { throw new Refused(400, 'input') } }
    const photo = read('id')

    if (request.method === 'GET') {
      const state = await loadNamed(pool, company, [photo])
      const seen = viewFor(state, caller.me(state) ?? left(), caller)
      if (!seen.photos.some((p) => p.id === photo)) throw new Refused(404, 'photo')
      const { rows } = await pool.query('select data from photos where company = $1 and id = $2', [company, photo])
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
    return locked(pool, company, async (db) => {
      const before = await loadNamed(db, company, [visit, photo])
      const me = caller.me(before) ?? left()
      const seen = viewFor(before, me, caller)
      const v = before.visits.find((x) => x.id === visit), coming = !!v?.coming.includes(photo)
      const announced = v?.by === me.id && (coming || before.photos.some((p) => p.id === photo && p.visit === visit))
      if (!v || !(announced || seen.visits.some((x) => x.id === visit))) throw new Refused(404, 'visit')
      if (!announced && !runs(me) && seen.orders.find((o) => o.id === v.job)!.stage === 'done') throw new Refused(409, 'locked')
      if (!before.photos.some((p) => p.id === photo)) {
        const { rows } = await db.query('select coalesce(sum(size), 0)::float8 as total from photos where company = $1', [company])
        if (rows[0].total + data.length > MAX_PHOTOS_SIZE || before.photos.filter((p) => p.visit === visit).length >= MAX.photos) throw new Refused(507, 'full')
        await db.query('insert into photos (company, id, visit, size, data) values ($1, $2, $3, $4, $5)', [company, photo, visit, data.length, data])
      }
      if (coming) await db.query('update visits set coming = array_remove(coming, $3) where company = $1 and id = $2', [company, visit, photo])
      return reply(clock(), await loadFor(db, caller, clock(), [visit]), me, caller)
    })
  })
