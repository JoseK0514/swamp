import pg from 'pg'
import { act, type Action } from '../src/domain/actions.ts'
import { addDays, nowFor } from '../src/domain/time.ts'
import type { OlderQuery } from './input.ts'
import { RECENT, type Company, type Day, type Person, type Result, type State } from '../src/domain/types.ts'
import { endSessions } from './sessions.ts'

// Loads the state of one company, runs a rule from src/domain on it and saves the rows that changed.
// Every query here names the company. server/api.check.ts fails when one does not.

pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v)
pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number)

/** The fields of each list, parents first. A field's column has the same name in snake_case. Every table also has `company`. */
const TABLES = {
  settings: ['id', 'company', 'contact', 'zone', 'state', 'taxName', 'taxRate', 'payDays', 'phone', 'legal', 'howToPay'],
  people: ['id', 'name', 'email', 'role', 'active'],
  places: ['id', 'name', 'town', 'state', 'zip', 'address', 'contact', 'phone', 'active', 'email', 'lang'],
  orders: ['id', 'number', 'place', 'title', 'about', 'issued', 'due', 'first', 'crew', 'quote', 'started', 'begun', 'stage', 'closed', 'hold', 'holdWhy', 'holdCheck', 'urgent', 'limit', 'note', 'settled'],
  tasks: ['id', 'job', 'position', 'what', 'done', 'doneBy', 'who', 'due', 'by'],
  visits: ['id', 'job', 'day', 'time', 'people', 'plan', 'report', 'by', 'was', 'minutes', 'coming'],
  photos: ['id', 'visit'],
  estimates: ['id', 'job', 'number', 'what', 'amount', 'taxRate', 'sent', 'answer', 'answered', 'who', 'until', 'deposit', 'replaces', 'said', 'linkAt', 'unseen', 'paper'],
  invoices: ['id', 'job', 'number', 'what', 'amount', 'taxRate', 'sent', 'due', 'void', 'closed', 'kind', 'paper'],
  payments: ['id', 'invoice', 'day', 'amount', 'how'],
  refunds: ['id', 'invoice', 'day', 'amount', 'how'],
  links: ['id', 'key', 'estimate', 'invoice', 'shared', 'opened', 'off'],
  notes: ['id', 'job', 'by', 'at', 'kind', 'text', 'data', 'private', 'unseen'],
  files: ['id', 'job', 'folder', 'name', 'type', 'size', 'by', 'at', 'private', 'ready'],
} satisfies { [K in keyof Required<Omit<State, 'rest'>>]: (keyof State[K][number])[] }
type Name = keyof typeof TABLES
const NAMES = Object.keys(TABLES) as Name[]
/** The name of the business is the only exception: in the table, `company` says whose row it is. */
const column = (field: string) => (field === 'company' ? 'name' : `"${field.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}"`)
type Db = pg.ClientBase | pg.Pool

const list = (name: Name, only = '') => `(select coalesce(json_agg(row order by seq), '[]') from (select seq, ${TABLES[name].map((f) => `${column(f)} as "${f}"`).join(', ')} from ${name} where company = $1${only}) as row) as ${name}`
const READ = `select ${NAMES.map((name) => list(name)).join(', ')}`
/** What `paperOf` needs, and nothing else of the company. */
const READ_JOB = `select ${list('settings')}, ${list('estimates', ' and job = $2')}, ${list('invoices', ' and job = $2')}, ${(['payments', 'refunds'] as const).map((name) => list(name, ' and invoice in (select id from invoices where company = $1 and job = $2)')).join(', ')}`

function readable(lists: Partial<Record<Name, Record<string, unknown>[]>>) {
  for (const row of Object.values(lists).flat()) {
    delete row.seq
    // The moment of a note, a file, a link or an answer reads the same as in the browser.
    for (const moment of ['at', 'linkAt', 'shared', 'opened']) if (row[moment]) row[moment] = new Date(row[moment] as string).toISOString()
  }
  return lists as unknown
}
/** Everything of one company, in one trip and from one moment. A request uses `loadFor`, which reads only what it needs. */
export const load = async (db: Db, company: string) => readable((await db.query(READ, [company])).rows[0]) as State
/** The papers, payments and refunds of one job, for its customer. */
export const loadJob = async (db: Db, company: string, job: string) => readable((await db.query(READ_JOB, [company, job])).rows[0]) as Pick<State, 'settings' | 'estimates' | 'invoices' | 'payments' | 'refunds'>

// Most requests read only some jobs, always whole: with everything that belongs to them. $1 is the company, $2 the first day that is recent and $3 the ids that somebody named.
// `past`, `left` and `asked` are the ones of Rest in src/domain/types.ts. When in doubt a job counts as left, so it is here.

/** Jobs that closed before $2, without a visit since then and without a comment that nobody in the office read. */
const PAST = `past as materialized (select id from orders o where company = $1 and closed < $2 and not exists (select from visits v where v.company = $1 and v.job = o.id and v.report is not null and v.day >= $2) and not exists (select from notes n where n.company = $1 and n.job = o.id and n.unseen))`
/** The ones of them where an owner still has something to do about money, or where something happened since $2. It says the same as toBill, balanceOf, openDeposits, gapsOf and approvedNow in src/domain/money.ts, and server/older.check.ts compares them. */
const LEFT = `${PAST},
  paid as materialized (select invoice, sum(amount) as amount from payments where company = $1 group by invoice),
  back as materialized (select invoice, sum(amount) as amount from refunds where company = $1 group by invoice),
  used as materialized (select c ->> 'invoice' as invoice, sum((c ->> 'amount')::numeric) as amount from invoices i, jsonb_array_elements(i.paper -> 'credits') as c where i.company = $1 and not i.void and i.kind = 'work' and i.job in (select id from past) group by 1),
  bills as materialized (
    select job, bool_or(sent is null or (total - less <= coalesce(paid.amount, 0)) is not true) as open, bool_or(kind = 'deposit' and (total <= coalesce(used.amount, 0) + coalesce(back.amount, 0)) is not true) as deposit,
      bool_or(kind = 'work') as work, coalesce(sum(i.amount) filter (where kind = 'work'), 0) as billed
    from (select id, job, kind, amount, sent, (paper ->> 'total')::numeric as total, coalesce((select sum((c ->> 'amount')::numeric) from jsonb_array_elements(paper -> 'credits') as c), 0) as less from invoices where company = $1 and not void and job in (select id from past)) as i left join paid on paid.invoice = i.id left join back on back.invoice = i.id left join used on used.invoice = i.id group by job),
  agreed as materialized (select job, sum(amount) as amount from estimates e where company = $1 and answer = 'approved' and not exists (select from estimates x where x.company = $1 and x.job = e.job and x.answer = 'approved' and e.id = any(x.replaces)) group by job),
  missing as materialized (select i.job from invoices i join used on used.invoice = i.id left join paid on paid.invoice = i.id where i.company = $1 and i.closed is not null and used.amount > coalesce(paid.amount, 0)),
  waits as materialized (
    select o.id from orders o left join bills b on b.job = o.id left join agreed a on a.job = o.id where o.company = $1 and o.id in (select id from past) and (
      o.settled >= $2 or b.open or b.deposit or (o.stage = 'done' and o.settled is null and (b.work is not true or a.amount > b.billed or o.id in (select job from missing)))
      or o.id in (select job from estimates where company = $1 and (unseen or sent is null or (answer is null and (until is null or until >= $2))))
      or o.id in (select job from notes where company = $1 and at >= $2)))`
/** The jobs that $3 names, by their own id or by the one of anything in them. */
const NAMED = `named as materialized (
    select id from orders where company = $1 and id = any($3)
    ${['tasks', 'visits', 'estimates', 'invoices', 'notes', 'files'].map((name) => `union select job from ${name} where company = $1 and id = any($3) and job is not null`).join('\n    ')}
    union select v.job from photos p join visits v on v.company = $1 and v.id = p.visit where p.company = $1 and p.id = any($3)
    union select i.job from payments p join invoices i on i.company = $1 and i.id = p.invoice where p.company = $1 and p.id = any($3)
    union select i.job from refunds r join invoices i on i.company = $1 and i.id = r.invoice where r.company = $1 and r.id = any($3)
    union select coalesce(e.job, i.job) from links l left join estimates e on e.company = $1 and e.id = l.estimate left join invoices i on i.company = $1 and i.id = l.invoice where l.company = $1 and l.id = any($3))`
/** What each list keeps when only the jobs of `picked` are here. */
const own = (from: string) => `(select id from ${from} where company = $1 and job in (select id from picked))`
const PICKED: Record<Name, string> = {
  settings: '', people: '', places: ' and id in (select place from orders where company = $1 and id in (select id from picked))', orders: ' and id in (select id from picked)', tasks: ' and (job in (select id from picked) or (job is null and id = any($3)))',
  visits: ' and job in (select id from picked)', photos: ` and visit in ${own('visits')}`, estimates: ' and job in (select id from picked)', invoices: ' and job in (select id from picked)', payments: ` and invoice in ${own('invoices')}`, refunds: ` and invoice in ${own('invoices')}`,
  links: ` and (estimate in ${own('estimates')} or invoice in ${own('invoices')})`, notes: ' and job in (select id from picked)', files: ' and (job in (select id from picked) or (job is null and id = any($3)))',
}
const lists = (names: Name[], only: Partial<Record<Name, string>> = PICKED) => names.map((name) => list(name, only[name])).join(',\n  ')

const READ_NAMED = `with ${NAMED}, picked as (select id from named)\nselect ${lists(NAMES)}`.replaceAll('$3', '$2')
/** The current jobs, and the named ones. One with the same number as a named one, or a number that somebody is giving, comes too: the rule about repeated numbers has to see it. */
const READ_CURRENT = `with ${LEFT}, ${NAMED},
  numbers as materialized (select lower(trim(n)) as number from unnest($3::text[]) as n union select lower(trim(number)) from orders where company = $1 and id in (select id from named)),
  asked as materialized (select id from named union select id from orders where company = $1 and trim(number) <> '' and lower(trim(number)) in (select number from numbers)),
  picked as materialized (select id from orders where company = $1 and (id not in (select id from past) or id in (select id from waits) or id in (select id from asked)))
select ${lists(NAMES, { ...PICKED, places: '', tasks: ' and (job in (select id from picked) or (job is null and (done is null or done >= $2 or id = any($3))))', files: ' and (job is null or job in (select id from picked))' })},
  json_build_object(
    'numbers', (select coalesce(json_agg(number), '[]') from (select distinct on (split_part(number, '-', 1)) number from (select number from estimates where company = $1 and number is not null union all select number from invoices where company = $1 and number is not null) as n order by split_part(number, '-', 1), length(number) desc, number desc) as n),
    'job', coalesce((select number from orders where company = $1 and number ~ '[0-9]$' order by substring(number from '[0-9]+$')::numeric desc, seq desc limit 1), ''),
    'paid', (select coalesce(json_object_agg(year, amount), '{}') from (select to_char(p.day, 'YYYY') as year, sum(p.amount) as amount from payments p join invoices i on i.company = $1 and i.id = p.invoice where p.company = $1 and i.job not in (select id from picked) group by 1) as p),
    'back', (select coalesce(json_object_agg(year, amount), '{}') from (select to_char(r.day, 'YYYY') as year, sum(r.amount) as amount from refunds r join invoices i on i.company = $1 and i.id = r.invoice where r.company = $1 and i.job not in (select id from picked) group by 1) as r),
    'bills', (select count(*) from invoices where company = $1 and sent is not null and job in (select id from past) and job not in (select id from waits)),
    'older', json_build_object('owner', (select count(*) from past where id not in (select id from waits)), 'manager', (select count(*) from past),
      'crew', (select coalesce(json_object_agg(person, jobs), '{}') from (select person, count(distinct id) as jobs from orders, unnest(crew) as person where company = $1 and stage <> 'cancelled' and id in (select id from past) group by person) as c)),
    'asked', (select coalesce(json_agg(id), '[]') from asked where id in (select id from past)),
    'left', (select coalesce(json_agg(id), '[]') from waits)) as rest`

/** Without the clock of the company, which is not known yet: a day more never hurts. */
const recent = (at: number): Day => addDays(new Date(at).toISOString().slice(0, 10), -RECENT - 1)
/** Only the jobs that these ids name, whole, with the settings and the people. For a question about one thing. */
export const loadNamed = async (db: Db, company: string, ids: string[]) => readable((await db.query(READ_NAMED, [company, ids])).rows[0]) as State
/** The current jobs of a company and the ones that `ids` name, with what the rules and the totals need from the others (`rest`). An id can be of a job or of anything in it. */
export async function loadCurrent(db: Db, company: string, at: number, ids: string[]): Promise<State> {
  const { rest, ...rows } = (await db.query(READ_CURRENT, [company, recent(at), ids])).rows[0]
  return { ...(readable(rows) as State), rest }
}
// The letters without their accents, as `search` in src/screens/Jobs.tsx does it.
const plain = (text: string) => `lower(regexp_replace(normalize(${text}, nfd), '[\\u0300-\\u036f]', '', 'g'))`
/** Each one of `words` is somewhere in the text. `digits` has the ones of a word that can be a phone, or ''. */
const has = (text: string, words: string, digits: string) => `not exists (select from unnest(${words}::text[], ${digits}::text[]) as q (word, digits) where position(word in ${text}) = 0 and (digits = '' or position(digits in regexp_replace(${text}, '[^0-9]', '', 'g')) = 0))`
/** How many older jobs come at once. A week has no more than its visits. */
const PAGE = 50
/** Some of the older jobs of one person, the last ones that closed first. It has only what a list shows, and only for that person (viewFor checks it again). For somebody who never sees money, a job with something left to pay is one more older job. */
export async function loadOlder(db: Db, company: string, at: number, me: Pick<Person, 'id' | 'role'>, { words = [], names, place, who, week, paid, skip = 0 }: OlderQuery): Promise<{ state: State; total: number }> {
  const owner = me.role === 'owner'
  const values: unknown[] = [company, recent(at)]
  const put = (v: unknown) => `$${values.push(v)}`
  const visited = week === undefined ? '' : `report is not null and day between ${put(week)} and ${put(addDays(week, 6))}`
  const looked = () => {
    const all = put(words.map((w) => w.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase())), digits = put(words.map((w) => (/^[\d().+-]{4,}$/.test(w) ? w.replace(/\D/g, '') : '')))
    const said = has('t.said', all, digits)
    return names ? said : `(${said} or exists (select from files f, lateral (select ${plain('f.name')} as said) as t where f.company = $1 and f.job = o.id and f.ready ${owner ? '' : 'and not f.private '}and ${has('t.said', all, digits)}))`
  }
  const where = [
    owner && 'o.id not in (select id from waits)',
    me.role === 'crew' && `${put(me.id)} = any(o.crew) and o.stage <> 'cancelled'`,
    place !== undefined && `o.place = ${put(place)}`, who !== undefined && `${put(who)} = any(o.crew)`,
    week !== undefined && `o.id in (select job from visits where company = $1 and ${visited})`,
    paid && 'o.id in (select job from invoices where company = $1 and sent is not null)',
    words.length > 0 && looked(),
  ].filter(Boolean)
  const wanted: Name[] = ['settings', 'people', 'places', 'orders', 'visits', 'photos', 'files', ...(owner ? ['estimates', 'invoices', 'payments', 'refunds'] as const : [])]
  const only = { ...PICKED, visits: week === undefined ? ' and false' : `${PICKED.visits} and ${visited}`, photos: week === undefined ? ' and false' : PICKED.photos, files: words.length && !names ? PICKED.visits : ' and false' }
  const { total, ...rows } = (await db.query(`with ${owner ? LEFT : PAST},
  found as materialized (select o.id, o.closed, o.seq from orders o join places p on p.company = $1 and p.id = o.place, lateral (select ${plain(names ? `concat_ws(' ', o.number, o.title, p.name)` : `concat_ws(' ', o.number, o.title, p.name, concat_ws(', ', nullif(p.address, ''), nullif(p.town, ''), nullif(concat_ws(' ', nullif(p.state, ''), nullif(p.zip, '')), '')), p.phone)`)} as said) as t where o.company = $1 and o.id in (select id from past)${where.map((w) => ` and ${w}`).join('')}),
  picked as materialized (select id from found order by closed desc, seq desc limit ${week === undefined ? PAGE : 500} offset ${put(skip)})
select ${lists(wanted, only)}, (select count(*)::int from found) as total`, values)).rows[0]
  const none = Object.fromEntries(NAMES.map((name) => [name, []]))
  return { state: { ...none, ...(readable(rows) as Partial<State>) } as State, total }
}
/** Every short text of an action: its ids and also a number that it gives to a job. One that names nothing changes nothing, so a new action needs nothing here. */
const namesIn = (v: unknown): string[] => (typeof v === 'string' ? (v && v.length <= 40 ? [v] : []) : typeof v === 'object' && v ? Object.values(v).flatMap(namesIn) : [])
/** What a request needs. `about` is the action, or the ids that it is about. A page from before `x-jobs` cannot ask for an older job, so it still gets everything. For this release only. */
export const loadFor = (db: Db, { company, jobs }: Pick<Caller, 'company' | 'jobs'>, at: number, about?: unknown): Promise<State> =>
  jobs ? loadCurrent(db, company, at, [...jobs, ...namesIn(about)]) : load(db, company)

/** A link that works, by its key. It is the only thing that says which company and job somebody without a session may see. */
export interface Opened { company: string; id: string; estimate: string | null; invoice: string | null; job: string }
export const findLink = async (db: Db, key: string): Promise<Opened | null> =>
  (await db.query(`select l.company, l.id, l.estimate, l.invoice, coalesce(e.job, i.job) as job from links l left join estimates e on e.company = l.company and e.id = l.estimate left join invoices i on i.company = l.company and i.id = l.invoice where l.key = $1 and not l.off`, [key])).rows[0] ?? null

type Row = Record<string, unknown> & { id: string }

/** Rules never change a row in place, so a row that is still the same object needs no saving. */
export async function save(db: pg.ClientBase, company: string, before: State, after: State) {
  const rows = (s: State, name: Name) => s[name] as unknown as Row[]
  for (const name of [...NAMES].reverse()) {
    const kept = new Set(rows(after, name).map((r) => r.id))
    const gone = rows(before, name).filter((r) => !kept.has(r.id)).map((r) => r.id)
    if (gone.length) await db.query(`delete from ${name} where company = $1 and id = any($2)`, [company, gone])
  }
  for (const name of NAMES) {
    if (name === 'photos') continue // server/photos.ts saves them.
    const old = new Set(rows(before, name))
    const fields = TABLES[name]
    const sql = `insert into ${name} (company, ${fields.map(column).join(', ')}) values ($1, ${fields.map((_, i) => `$${i + 2}`).join(', ')}) on conflict (company, id) do update set ${fields.slice(1).map((f) => `${column(f)} = excluded.${column(f)}`).join(', ')}`
    for (const row of rows(after, name)) if (!old.has(row)) await db.query(sql, [company, ...fields.map((f) => row[f])])
  }
}

/** One change at a time in each company, so two people never overwrite each other or take the same invoice number. */
export async function locked<T>(pool: pg.Pool, company: string, work: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect()
  try {
    await db.query('begin')
    const { rowCount } = await db.query('select 1 from companies where id = $1 for no key update', [company])
    if (!rowCount) throw new Error('no such company')
    const answer = await work(db)
    await db.query('commit')
    return answer
  } catch (error) {
    await db.query('rollback').catch(() => {})
    throw error
  } finally {
    db.release()
  }
}

/** Saves nothing when the company is already there. */
export const addCompany = (db: Db, { id, name }: Company) => db.query('insert into companies (id, name) values ($1, $2) on conflict (id) do nothing', [id, name])

/** The companies where this email may work, oldest first. */
export async function companiesOf(db: Db, email: string): Promise<Company[]> {
  return (await db.query(`select c.id, coalesce(s.name, c.name) as name from people p join companies c on c.id = p.company left join settings s on s.company = c.id where p.email = $1 and p.active order by c.created, c.id`, [email])).rows
}

/** Somebody who is asking, in one of their companies. `me` finds them in a state of that company, or null once they were taken out. */
export interface Caller { company: string; companies: Company[]; me: (s: State) => Person | null; /** The jobs that the page has open, which come even if they are older. Without it, the page is from before this. */ jobs?: string[] }

/** `asked` is the company that the request names. Without it, the first one. One that is not theirs gives null. */
export async function findCaller(db: Db, email: string, asked: string | null): Promise<Caller | null> {
  const companies = await companiesOf(db, email)
  const company = asked === null ? companies[0] : companies.find((c) => c.id === asked)
  return company ? { company: company.id, companies, me: (s) => s.people.find((p) => p.active && p.email === email) ?? null } : null
}

/** The person is found again inside the lock: somebody who was just taken out cannot save. `at` becomes the day of this company. */
export const change = (pool: pg.Pool, caller: Pick<Caller, 'company' | 'me' | 'jobs'>, action: Action, at: number): Promise<{ me: Person; result: Result; state: State } | null> =>
  locked(pool, caller.company, async (db) => {
    const { company } = caller, before = await loadFor(db, caller, at, action)
    const me = caller.me(before)
    if (!me) return null
    const result = act(before, me, action, nowFor(before, at))
    if (result.ok) {
      await save(db, company, before, result.state)
      await endSessions(db, before, result.state, action)
    }
    return { me, result, state: result.ok ? result.state : before }
  })
