import type pg from 'pg'
import type { Room } from '../src/domain/files.ts'
import { nowFor } from '../src/domain/time.ts'
import type { Day, Person, Problem, State, View } from '../src/domain/types.ts'
import { pack, viewFor, type Sent } from '../src/domain/view.ts'
import { hadSession, type Auth } from './auth.ts'
import { change, findCaller, loadFor, loadNamed, loadOlder, type Caller } from './data.ts'
import { BadInput, readAction, readOlder } from './input.ts'
import { roomOf } from './room.ts'
import type { Storage } from './storage.ts'

// The address for work, and the first steps of server/photos.ts and server/files.ts: each one finds the person and the company first, and answers only with viewFor.

/** "problem" means that nothing was saved. The page gets `view` as `pack` leaves it. */
export interface Reply { today: Day; /** The time here, because the clock of a phone can be wrong. */ at: number; view: View; problem?: Problem; /** For an owner who reads: the room of the photos and files. */ room?: Room }
/** Some of the older jobs, the last ones that closed first, without their notes, tasks and links. `total` is how many there are. */
export interface OlderReply { view: View; total: number }

const MAX_BODY = 60_000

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
/** That company does not have them any more, or their phones were signed out. The page takes everything away. Only that person learns it. */
export const left = (): never => { throw new Refused(401, 'left') }
/** Who asks, and in which company. A picture or a download cannot send a header, so its address names the company. */
export async function enter(pool: pg.Pool, auth: Session, request: Request): Promise<Caller> {
  const email = await auth.emailOf(request.headers)
  const asked = request.headers.get('x-company') ?? new URL(request.url).searchParams.get('company')
  const caller = email ? (await findCaller(pool, email, asked)) ?? left() : hadSession(request.headers) ? left() : signedOut(), open = request.headers.get('x-jobs')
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
        // How many there are would already say which ones were billed.
        if (asked.paid && me.role !== 'owner') throw new Refused(400, 'input')
        const { state, total } = await loadOlder(pool, caller.company, at, me, asked)
        return { view: pack(viewFor(state, me, caller)), total }
      }
      const state = await loadFor(pool, caller, at)
      const me = caller.me(state) ?? left(), room = me.role === 'owner' ? await roomOf(pool, caller.company, storage !== null, at) : null
      return { ...reply(at, state, me, caller), ...(room && { room: { used: room.used, limit: room.limit } }) }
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
