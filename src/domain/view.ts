import { maySee } from './files.ts'
import { forOwner } from './notes.ts'
import { zoneOf } from './time.ts'
import { runs, type Company, type Person, type State, type Task, type View, type Visit } from './types.ts'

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
  const orders = all ? s.orders : s.orders.filter((o) => o.crew.includes(person.id) && o.stage !== 'cancelled')
  const jobs = new Set(orders.map((o) => o.id))
  const visits = s.visits.filter((v) => jobs.has(v.job))
  const seen = new Set(visits.map((v) => v.id))
  const tasks = s.tasks.filter((t) => seesTask(s, person, t) && (t.job === null || jobs.has(t.job)))
  const notes = s.notes.filter((n) => jobs.has(n.job) && (owner || !forOwner(n)))
  const files = s.files.filter((f) => maySee(s, person, f))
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
  }
}
