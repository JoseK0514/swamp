import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { MAX } from '../src/domain/actions.ts'
import { MAX_INSIDE } from '../src/domain/files.ts'
import { runs, type State } from '../src/domain/types.ts'
import { viewFor } from '../src/domain/view.ts'
import { enter, guard, left, Refused, reply, sameSite, type Session } from './api.ts'
import { loadFor, loadNamed, locked } from './data.ts'
import { id } from './input.ts'
import { MAX_MONTH, roomOf, type Rooms } from './room.ts'
import type { Storage } from './storage.ts'

// The address for the photos of visits. With a storage, a picture goes there and its row says where. Without one, and for the photos from before, it is in the row.
// A picture is written down in "strays" before it leaves for the storage, and comes off that list together with its row. So whatever is cut off in between is found and removed later.
// No storage is ever asked while a company is locked.

/** Phones send about half a megabyte. Vercel stops at 4.5. */
const MAX_PHOTO = 3_000_000
export const JPEG = 'image/jpeg'
const DAY = 86400_000
export type Pictures = Pick<Storage, 'write' | 'read' | 'remove'>
const why = (error: unknown) => (error instanceof Error ? error.message : 'unknown error')

/** A name that no file can have, and a new one for each try, so two of them never write over each other. */
export const newKey = (company: string) => `${company}/photo-${randomUUID()}`
/** Before the picture leaves. */
export const writeDown = (db: pg.Pool, company: string, key: string, at: number) => db.query('insert into strays (company, key, at) values ($1, $2, $3)', [company, key, new Date(at)])

/** One that cannot be removed now stays written down, and is tried again another day. */
async function drop(pool: pg.Pool, storage: Pictures, company: string, key: string) {
  try {
    await storage.remove(key)
    await pool.query('delete from strays where company = $1 and key = $2', [company, key])
    return true
  } catch (error) {
    console.error('nevora-field: a picture without its photo is still stored:', why(error))
    return false
  }
}
/** Removes the pictures without a photo for a day. By then no upload is still on its way. Without a company, those of all of them. */
export async function sweep(pool: pg.Pool, storage: Pictures, at: number, company: string | null = null, most = 20) {
  const { rows } = await pool.query<{ company: string; key: string }>('select company, key from strays where at < $1 and ($2::text is null or company = $2) order by at limit $3', [new Date(at - DAY), company, most])
  return (await Promise.all(rows.map((r) => drop(pool, storage, r.company, r.key)))).filter((gone) => !gone).length
}

/** GET opens a photo. POST adds one to a visit. Both only for somebody who can see that visit, or for a photo that this person announced in their report: then the job may be closed, or not theirs any more. */
export const createPhotoApi = (pool: pg.Pool, auth: Session, clock = Date.now, storage: Pictures | null = null) =>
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
      const { rows: [row] } = await pool.query<{ data: Buffer | null; key: string | null; size: number }>('select data, key, size from photos where company = $1 and id = $2', [company, photo])
      if (!row) throw new Refused(404, 'photo')
      const data = row.data ?? (row.key && storage ? await storage.read(row.key, JPEG) : null)
      // Half a picture would stay in the phone for a day.
      if (!data || (!row.data && data.length !== row.size)) throw new Error('a photo has no picture in the storage')
      return new Response(new Uint8Array(data), { headers: { 'content-type': JPEG, 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' } })
    }
    if (request.method !== 'POST') throw new Refused(405, 'method')
    sameSite(auth, request)
    const visit = read('visit')
    if (Number(request.headers.get('content-length')) > MAX_PHOTO) throw new Refused(413, 'size')
    const data = Buffer.from(await request.arrayBuffer())
    if (data.length > MAX_PHOTO) throw new Refused(413, 'size')
    // The start of every JPEG. Nothing else is kept or served.
    if (request.headers.get('content-type') !== JPEG || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) throw new Refused(415, 'type')

    /** Asked before the picture leaves, and again when it is saved: much can change in between. */
    const look = (s: State) => {
      const me = caller.me(s) ?? left()
      const seen = viewFor(s, me, caller)
      const v = s.visits.find((x) => x.id === visit), coming = !!v?.coming.includes(photo), there = s.photos.some((p) => p.id === photo)
      const announced = v?.by === me.id && (coming || s.photos.some((p) => p.id === photo && p.visit === visit))
      if (!v || !(announced || seen.visits.some((x) => x.id === visit))) throw new Refused(404, 'visit')
      if (!announced && !runs(me) && seen.orders.find((o) => o.id === v.job)!.stage === 'done') throw new Refused(409, 'locked')
      if (!there && s.photos.filter((p) => p.visit === visit).length >= MAX.photos) throw new Refused(507, 'full')
      return { me, there, coming }
    }
    const fits = ({ used, limit, inside }: Rooms, key: string | null) => { if (used + data.length > limit || (!key && inside + data.length > MAX_INSIDE)) throw new Refused(507, 'full') }

    let key: string | null = null
    if (storage && !look(await loadNamed(pool, company, [visit, photo])).there) {
      const room = await roomOf(pool, company, true, clock())
      if (room.month < MAX_MONTH) key = newKey(company)
      fits(room, key)
      await sweep(pool, storage, clock(), company)
      if (key) {
        await writeDown(pool, company, key, clock())
        // The phone says that it was not saved, and sends it again.
        try { await storage.write(key, JPEG, data) } catch (error) {
          console.error('nevora-field: a photo did not reach the storage:', why(error))
          throw new Refused(503, 'storage')
        }
      }
    }
    let kept = false
    const save = () => locked(pool, company, async (db) => {
      const { me, there, coming } = look(await loadNamed(db, company, [visit, photo]))
      if (!there) {
        fits(await roomOf(db, company, storage !== null, clock()), key)
        // Not there any more: it took a day to get here, and the picture is gone.
        if (key && !(await db.query('delete from strays where company = $1 and key = $2', [company, key])).rowCount) throw new Refused(503, 'storage')
        await db.query('insert into photos (company, id, visit, size, data, key, stored) values ($1, $2, $3, $4, $5, $6, $7)', [company, photo, visit, data.length, key ? null : data, key, key && new Date(clock())])
        kept = true
      }
      if (coming) await db.query('update visits set coming = array_remove(coming, $3) where company = $1 and id = $2', [company, visit, photo])
      return reply(clock(), await loadFor(db, caller, clock(), [visit]), me, caller)
    })
    try {
      const answer = await save()
      // The same photo arrived twice at once, and the other one stayed.
      if (key && !kept) await drop(pool, storage!, company, key)
      return answer
    } catch (error) {
      // Only when it is certain that nothing was saved. After a lost connection nobody knows, and the list decides in a day.
      if (key && error instanceof Refused) await drop(pool, storage!, company, key)
      throw error
    }
  })
