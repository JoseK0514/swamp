import { maySee } from './files.ts'
import { forOwner } from './notes.ts'
import { zoneOf } from './time.ts'
import { runs, type Company, type Order, type Person, type State, type Task, type View, type Visit } from './types.ts'
import { isOpen } from './work.ts'

/** A to-do is for whoever made it and whoever has it. Owners see all of them, except one that another owner keeps while that person works here. A task of a job goes with its job. */
export function seesTask(s: Pick<State, 'people'>, me: Pick<Person, 'id' | 'role'>, t: Task): boolean {
  if (t.job || t.by === me.id || t.who === me.id) return true
  return me.role === 'owner' && !(t.by === t.who && s.people.some((p) => p.id === t.by && p.role === 'owner' && p.active))
}

/** The crew learns of its own changes, not who has not looked yet. */
const own = (was: Visit['was'], me: string): Visit['was'] => (was[me] ? { [me]: was[me] } : {})

/**
 * What one person may see. The server sends this and nothing else.
 * The copy of a manager and of the crew is written field by field, so a new field stays hidden until somebody adds it here.
 * A manager gets every job. Neither one gets prices, papers, private things, emails of people or files of the business. The email and the language of a customer go to a manager and not to the crew.
 */
export function viewFor(s: State, person: Person, { company, companies }: { company: string; companies: Company[] } = { company: 'main', companies: [] }): View {
  const owner = person.role === 'owner', all = runs(person)
  // A job that is here only because it has something left to bill or to pay says so by being here.
  const { rest } = s, kept = owner || !rest ? s.orders : s.orders.filter((o) => !rest.left.includes(o.id) || rest.asked.includes(o.id))
  const orders = all ? kept : kept.filter((o) => o.crew.includes(person.id) && o.stage !== 'cancelled')
  const jobs = new Set(orders.map((o) => o.id))
  const visits = s.visits.filter((v) => jobs.has(v.job))
  const seen = new Set(visits.map((v) => v.id))
  const tasks = s.tasks.filter((t) => seesTask(s, person, t) && (t.job === null || jobs.has(t.job)))
  const notes = s.notes.filter((n) => jobs.has(n.job) && (owner || !forOwner(n)))
  const files = s.files.filter((f) => maySee(s, person, f) && (f.job === null || jobs.has(f.job)))
  const names = new Set([
    person.id, ...orders.flatMap((o) => o.crew), ...visits.flatMap((v) => v.people), ...tasks.flatMap((t) => [t.doneBy, t.who, t.by]), ...files.map((f) => f.by),
    ...notes.flatMap((n) => [n.by, ...(n.data?.code === 'crew' ? [...n.data.added, ...n.data.removed] : n.data?.code === 'off' ? n.data.people : [])]),
  ])
  const places = new Set(orders.map((o) => o.place))
  return {
    me: { id: person.id, name: person.name, role: person.role },
    company: s.settings[0]?.company ?? '',
    companyId: company,
    companies: companies.map(({ id, name }) => ({ id, name })),
    zone: zoneOf(s),
    people: s.people.filter((p) => all || names.has(p.id)).map(({ id, name, active }) => ({ id, name, active })),
    places: s.places.filter((p) => all || places.has(p.id)).map(({ id, name, town, state, zip, address, contact, phone, active, email, lang }) => ({ id, name, town, state, zip, address, contact, phone, active, ...(all && { email, lang }) })),
    orders: orders.map(({ id, number, place, title, about, issued, due, first, crew, quote, started, begun, stage, closed, hold, holdWhy, holdCheck, urgent }) => ({ id, number, place, title, about, issued, due, first, crew, quote, started, begun, stage, closed, hold, holdWhy, holdCheck, urgent })),
    tasks: tasks.map(({ id, job, position, what, done, doneBy, who, due, by }) => ({ id, job, position, what, done, doneBy, who, due, by })),
    visits: visits.map(({ id, job, day, time, people, plan, report, by, was, minutes, coming }) => ({ id, job, day, time, people, plan, report, by, was: all ? was : own(was, person.id), minutes, coming })),
    photos: s.photos.filter((p) => seen.has(p.visit)).map(({ id, visit }) => ({ id, visit })),
    notes: notes.map(({ id, job, by, at, kind, text, data, private: hidden, unseen }) => ({ id, job, by, at, kind, text, data, private: hidden, unseen: all && unseen })),
    files: files.map(({ id, job, folder, name, type, size, by, at, private: hidden, ready }) => ({ id, job, folder, name, type, size, by, at, private: hidden, ready })),
    owner: owner ? (tasks.length < s.tasks.length ? { ...s, tasks } : s) : null,
    ...(rest && { older: olderOf(orders, rest, person) }),
  }
}

function olderOf(orders: Order[], rest: NonNullable<State['rest']>, person: Person): View['older'] {
  const { older, asked, left, job } = rest, owner = person.role === 'owner'
  const were = orders.filter((o) => asked.includes(o.id) && !(owner && left.includes(o.id)))
  // One that somebody just opened again is not old any more.
  const here = were.filter((o) => !isOpen(o)).map((o) => o.id)
  return { jobs: (owner ? older.owner : runs(person) ? older.manager : older.crew[person.id] ?? 0) - were.length + here.length, here, number: runs(person) ? job : '', who: runs(person) ? Object.keys(older.crew).sort() : [] }
}

type Twice = Pick<State, 'places' | 'tasks' | 'visits' | 'photos' | 'notes' | 'files'>
/** A view on its way to the page, with nothing twice: `owner` has only what the other lists do not say. */
export type Sent = Omit<View, 'owner'> & { owner: (Omit<State, keyof Twice | 'people' | 'orders'> & { people: Pick<Person, 'id' | 'email' | 'role'>[]; orders: Pick<Order, 'id' | 'limit' | 'note' | 'settled'>[] }) | null }
export function pack({ owner, ...view }: View): Sent {
  if (!owner) return { ...view, owner }
  const { places: _, tasks: _t, visits: _v, photos: _p, notes: _n, files: _f, ...own } = owner
  return { ...view, owner: { ...own, people: own.people.map(({ id, email, role }) => ({ id, email, role })), orders: own.orders.map(({ id, limit, note, settled }) => ({ id, limit, note, settled })) } }
}
/** The same view again, in the page. A server from before `pack` sends it whole. */
export function unpack({ owner, ...view }: Sent | View): View {
  if (!owner || 'places' in owner) return { ...view, owner }
  const { places, tasks, visits, photos, notes, files } = view
  const over = <A extends { id: string }, B extends { id: string }>(rows: A[], more: B[]) => { const by = new Map(more.map((m) => [m.id, m])); return rows.map((r) => ({ ...r, ...by.get(r.id)! })) }
  return { ...view, owner: { ...owner, people: over(view.people, owner.people), orders: over(view.orders, owner.orders), places: places as State['places'], tasks, visits, photos, notes, files } }
}
