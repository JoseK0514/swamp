import type pg from 'pg'
import { finishFile, startFile, type Room } from '../src/domain/files.ts'
import { nowFor } from '../src/domain/time.ts'
import type { Now, Person, Problem, Result, State } from '../src/domain/types.ts'
import { viewFor } from '../src/domain/view.ts'
import { bodyOf, enter, guard, left, Refused, reply, sameSite, type Session } from './api.ts'
import { loadFor, loadNamed, locked, save } from './data.ts'
import { BadInput, id, readFile } from './input.ts'
import { roomOf } from './room.ts'
import type { Storage, Upload } from './storage.ts'

// The address for files. The row is saved first, the phone sends the file to the storage, and then it says so here.
// Removing one is the action removeFile in server/api.ts. No storage is ever asked while a company is locked.

/** The answer to the first step. Nothing was saved when there is a problem. `upload` is null when the file had already arrived. */
export interface Started { upload: Upload | null; problem?: Problem }

const DAY = 86400_000

/** Forgets the files that never arrived. By then their upload addresses no longer work. */
async function clearUnfinished(pool: pg.Pool, storage: Storage, company: string, before: string) {
  const { rows } = await pool.query<{ id: string }>('select id from files where company = $1 and not ready and at < $2 limit 20', [company, before])
  // One that cannot be removed keeps its row, and is tried again next time.
  await Promise.all(rows.map(async (file) => {
    if (await storage.remove(`${company}/${file.id}`).then(() => true, () => false)) await pool.query('delete from files where company = $1 and id = $2 and not ready and at < $3', [company, file.id, before])
  }))
}

/** GET opens a file, or without an id says if files can be stored. POST begins to add one. PUT says that it arrived. */
export const createFileApi = (pool: pg.Pool, auth: Session, storage: Storage | null, clock = Date.now) =>
  guard(async (request) => {
    const caller = await enter(pool, auth, request)
    const { company } = caller
    const key = (file: string) => `${company}/${file}`
    const at = clock()
    const yesterday = new Date(at - DAY).toISOString()
    const change = (read: (db: pg.PoolClient) => Promise<State>, rule: (s: State, me: Person, now: Now, room: Room) => Result) =>
      locked(pool, company, async (db) => {
        const before = await read(db)
        const me = caller.me(before) ?? left()
        const result = rule(before, me, nowFor(before, at), await roomOf(db, company, storage !== null, at))
        if (result.ok) await save(db, company, before, result.state)
        return { me, state: result.ok ? result.state : before, problem: result.ok ? undefined : result.problem }
      })
    const read = <T>(check: (v: unknown) => T, v: unknown): T => {
      try { return check(v) } catch (error) { throw error instanceof BadInput ? new Refused(400, 'input') : error }
    }
    const asked = new URL(request.url).searchParams.get('id')

    if (request.method === 'GET') {
      if (asked === null) return { on: storage !== null }
      const file = read(id, asked)
      const state = await loadNamed(pool, company, [file])
      const seen = viewFor(state, caller.me(state) ?? left(), caller).files.find((f) => f.id === file)
      if (!seen) throw new Refused(404, 'file')
      if (!storage) throw new Refused(503, 'storage')
      return new Response(null, { status: 302, headers: { location: await storage.downloadUrl(key(file), seen.name, seen.type), 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } })
    }

    if (request.method !== 'POST' && request.method !== 'PUT') throw new Refused(405, 'method')
    sameSite(auth, request)
    if (!storage) throw new Refused(503, 'storage')

    if (request.method === 'POST') {
      const wanted = read(readFile, await bodyOf(request))
      await clearUnfinished(pool, storage, company, yesterday)
      const { state, problem } = await change((db) => loadNamed(db, company, [wanted.id, wanted.job ?? '']), (s, me, now, room) => startFile(s, me, wanted, now, room))
      if (problem) return { upload: null, problem } satisfies Started
      const file = state.files.find((f) => f.id === wanted.id)!
      return { upload: file.ready ? null : await storage.uploadUrl(key(file.id), file.type, file.size) } satisfies Started
    }

    const file = read(id, asked)
    const state = await loadFor(pool, caller, at, [file])
    const me = caller.me(state) ?? left()
    const row = state.files.find((f) => f.id === file && f.by === me.id)
    // An old one may be on its way out.
    if (!row || (!row.ready && row.at < yesterday)) return reply(at, state, me, caller, 'gone')
    if (!row.ready) {
      const size = await storage.exists(key(file), row.type)
      // Half a file is no file. It goes, so the same upload can begin again.
      if (size !== null && size !== row.size) await storage.remove(key(file))
      if (size !== row.size) throw new Refused(409, 'missing')
    }
    const done = await change((db) => loadFor(db, caller, at, [file]), (s, who, now) => finishFile(s, who, file, now))
    return reply(at, done.state, done.me, caller, done.problem)
  })
