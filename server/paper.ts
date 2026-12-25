import { createHmac } from 'node:crypto'
import type pg from 'pg'
import { answerByLink, paperOf, type PaperReply, type PaperRequest } from '../src/domain/paper.ts'
import { nowFor } from '../src/domain/time.ts'
import type { Estimate, State } from '../src/domain/types.ts'
import { bodyOf, guard, Refused, sameSite } from './api.ts'
import { findLink, loadJob, loadNamed, locked, save } from './data.ts'
import { BadInput, readPaper } from './input.ts'
import type { Mail } from './mail.ts'

// The address of the customer's page. The key of a link is the only thing that opens it, and it opens one paper.
// The key travels in a header, never in the address, and nothing here writes it, the name or the words in the log.

const PER_MINUTE = 60
const MAX_BODY = 8000

/** Counts this visitor, by a mark that nobody can turn back into an address. True when there are too many. */
async function tooMany(pool: pg.Pool, secret: string, request: Request, at: number): Promise<boolean> {
  const bucket = createHmac('sha256', secret).update(request.headers.get('x-real-ip') ?? 'local').digest('hex'), now = new Date(at)
  const { rows } = await pool.query(`insert into tries as t (bucket, count, until) values ($1, 1, $2::timestamptz + interval '1 minute') on conflict (bucket) do update set count = case when t.until <= $2 then 1 else t.count + 1 end, until = case when t.until <= $2 then excluded.until else t.until end returning count`, [bucket, now])
  if (rows[0].count === 1) await pool.query(`delete from tries where until < $1::timestamptz - interval '1 hour'`, [now])
  return rows[0].count > PER_MINUTE
}

const SAID = {
  approved: { subject: 'approved / aprobado', en: 'approved', es: 'aprobó' },
  changes: { subject: 'changes requested / piden un cambio', en: 'asked for a change to', es: 'pidió un cambio en' },
  declined: { subject: 'declined / no aprobado', en: 'declined', es: 'no aprobó' },
}
/** Says that there is an answer and nothing about it. An email can be read by anybody. */
function newsOf(s: State, e: Estimate, site: string): Mail | null {
  const to = s.people.flatMap((p) => (p.role === 'owner' && p.active && p.email ? [p.email] : [])), said = SAID[e.answer as keyof typeof SAID]
  return to.length ? {
    to, subject: `NEVORA Field: ${e.number} ${said.subject}`,
    text: `The customer ${said.en} estimate ${e.number}.\nEl cliente ${said.es} el estimado ${e.number}.\n\nSign in to see it: ${site}\nEntra para verlo: ${site}`,
  } : null
}

interface Site { site: string; secret: string; tell: (mail: Mail) => void | Promise<void> }
const gone = (): never => { throw new Refused(404, 'link') }

/** GET reads one paper and changes nothing. POST says that somebody opened it, or brings the customer's answer. */
export const createPaperApi = (pool: pg.Pool, { site, secret, tell }: Site, clock = Date.now) =>
  guard(async (request) => {
    const at = clock()
    if (request.method !== 'GET' && request.method !== 'POST') throw new Refused(405, 'method')
    if (request.method === 'POST') sameSite({ site }, request)
    if (await tooMany(pool, secret, request, at)) return Response.json({ error: 'slow' }, { status: 429, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'retry-after': '60' } })
    const key = request.headers.get('x-paper-key') ?? ''
    const link = (/^[0-9a-f]{32}$/.test(key) && (await findLink(pool, key))) || gone()
    const seen = async (db: Parameters<typeof loadJob>[0]): Promise<PaperReply> => {
      const s = await loadJob(db, link.company, link.job)
      return { paper: paperOf(s, link, nowFor(s, at).today) ?? gone() }
    }
    if (request.method === 'GET') return seen(pool)

    let ask: PaperRequest
    try { ask = readPaper(await bodyOf(request, MAX_BODY)) } catch (error) {
      if (error instanceof BadInput) throw new Refused(400, 'input')
      throw error
    }
    if (ask.do === 'open') return locked(pool, link.company, async (db) => {
      const { rowCount } = await db.query('update links set opened = coalesce(opened, $3) where company = $1 and id = $2 and not off', [link.company, link.id, new Date(at)])
      return rowCount ? seen(db) : gone()
    })
    if (!link.estimate) throw new Refused(400, 'input')
    const { reply, news } = await locked(pool, link.company, async (db) => {
      // An owner may have stopped it while this waited.
      if (!(await findLink(db, key))) gone()
      const before = await loadNamed(db, link.company, [link.job, ask.id]), now = nowFor(before, at), result = answerByLink(before, link, ask, now)
      if (!result.ok && result.problem === 'missing') throw new Refused(400, 'input')
      const after = result.ok ? result.state : before
      if (after !== before) await save(db, link.company, before, after)
      const reply: PaperReply = { paper: paperOf(after, link, now.today) ?? gone(), ...(!result.ok && result.problem !== 'missing' && { problem: result.problem }) }
      return { reply, news: after !== before ? newsOf(after, after.estimates.find((e) => e.id === link.estimate)!, site) : null }
    })
    // The answer is saved. Whatever happens to the email, the customer reads that it arrived.
    if (news) try { await tell(news) } catch (error) { console.error('nevora-field: an email about an answer was not sent:', error instanceof Error ? error.message : 'unknown error') }
    return reply
  })
