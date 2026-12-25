import type pg from 'pg'
import { nowFor } from '../src/domain/time.ts'
import { exportZip, MAX_EXPORT, type ExportCheck } from '../src/export.ts'
import { enter, guard, left, Refused, type Session } from './api.ts'
import { load } from './data.ts'

/** GET downloads everything that the company has, for its owner only. `year` is four digits, or without it everything. With `check` it only says if the download will work, so the page can wait and tell what failed. */
export const createExportApi = (pool: pg.Pool, auth: Session, clock = Date.now, max = MAX_EXPORT) =>
  guard(async (request) => {
    if (request.method !== 'GET') throw new Refused(405, 'method')
    const caller = await enter(pool, auth, request)
    const asked = new URL(request.url).searchParams, year = asked.get('year'), lang = asked.get('lang') === 'es' ? 'es' : 'en'
    // Everything, always: not only the jobs that a screen shows.
    const state = await load(pool, caller.company)
    if ((caller.me(state) ?? left()).role !== 'owner') throw new Refused(403, 'notAllowed')
    if (year !== null && !/^\d{4}$/.test(year)) throw new Refused(400, 'input')
    const { name, data } = await exportZip(state, year, nowFor(state, clock()).today, lang), fits = data.length <= max
    if (asked.has('check')) return { name, fits } satisfies ExportCheck
    if (!fits) throw new Refused(413, 'size')
    return new Response(data, { headers: { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } })
  })
