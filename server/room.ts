import type pg from 'pg'
import { MAX_COMPANY, MAX_INSIDE, MAX_STORE, type Room } from '../src/domain/files.ts'

// How much the photos and files take. The storage is one for all companies, so this is the only place that adds up all of them. Nothing but the sizes comes out.

/** Uploads in 30 days, all companies together. The free plan of the storage closes everything for 30 days after 2,000, so from here on a photo waits in the database, as all did before. */
export const MAX_MONTH = 1800
export const monthBefore = (at: number) => new Date(at - 30 * 86400_000)

export interface Rooms extends Room {
  /** All companies together. */
  total: number
  /** The pictures of this company in the database. */
  inside: number
  /** What went to the storage in 30 days, from all companies. */
  month: number
}
export async function roomOf(db: pg.ClientBase | pg.Pool, company: string, storage: boolean, at: number): Promise<Rooms> {
  const { rows: [r] } = await db.query<{ mine: number; total: number; inside: number; month: number }>(
    `select coalesce(sum(size) filter (where company = $1), 0)::float8 as mine, coalesce(sum(size), 0)::float8 as total,
      coalesce(sum(size) filter (where company = $1 and here), 0)::float8 as inside, count(*) filter (where stored > $2)::int as month
    from (select company, size, data is not null as here, stored from photos union all select company, size, false, at from files) as kept`, [company, monthBefore(at)])
  const { mine: used, total, inside, month } = r
  return storage ? { used, limit: Math.max(used, Math.min(MAX_COMPANY, MAX_STORE - (total - used))), total, inside, month } : { used: inside, limit: MAX_INSIDE, total, inside, month }
}
