import { maySee } from './files.ts'
import { forOwner } from './notes.ts'
import { zoneOf } from './time.ts'
import type { Company, Person, State, View } from './types.ts'

/**
 * What one person may see. The server sends this and nothing else.
 * The crew's copy is written field by field, so a new field stays hidden until somebody adds it here.
 */
export function viewFor(s: State, person: Person, { company, companies }: { company: string; companies: Company[] } = { company: 'main', companies: [] }): View {
  const owner = person.role === 'owner'
  const orders = owner ? s.orders : s.orders.filter((o) => o.crew.includes(person.id) && o.stage !== 'cancelled')
  const jobs = new Set(orders.map((o) => o.id))
  const visits = s.visits.filter((v) => jobs.has(v.job))
  const seen = new Set(visits.map((v) => v.id))
  const tasks = s.tasks.filter((t) => jobs.has(t.job))
  const notes = s.notes.filter((n) => jobs.has(n.job) && (owner || !forOwner(n)))
  const files = s.files.filter((f) => maySee(s, person, f))
  const names = new Set([
    person.id, ...orders.flatMap((o) => o.crew), ...visits.flatMap((v) => v.people), ...tasks.flatMap((t) => [t.doneBy, t.who]), ...files.map((f) => f.by),
    ...notes.flatMap((n) => [n.by, ...(n.data?.code === 'crew' ? [...n.data.added, ...n.data.removed] : [])]),
  ])
  const places = new Set(orders.map((o) => o.place))
  return {
    me: { id: person.id, name: person.name, role: person.role },
    company: s.settings[0]?.company ?? '',
    companyId: company,
    companies: companies.map(({ id, name }) => ({ id, name })),
    zone: zoneOf(s),
    people: s.people.filter((p) => owner || names.has(p.id)).map((p) => ({ id: p.id, name: p.name })),
    places: s.places.filter((p) => owner || places.has(p.id)).map(({ id, name, town, state, zip, address, contact, phone, active }) => ({ id, name, town, state, zip, address, contact, phone, active })),
    orders: orders.map(({ id, number, place, title, about, issued, days, crew, quote, started, begun, stage, closed, hold, urgent }) => ({ id, number, place, title, about, issued, days, crew, quote, started, begun, stage, closed, hold, urgent })),
    tasks: tasks.map(({ id, job, position, what, done, doneBy, who, due }) => ({ id, job, position, what, done, doneBy, who, due })),
    visits: visits.map(({ id, job, day, time, people, plan, report, by }) => ({ id, job, day, time, people, plan, report, by })),
    photos: s.photos.filter((p) => seen.has(p.visit)).map(({ id, visit }) => ({ id, visit })),
    notes: notes.map(({ id, job, by, at, kind, text, data, private: hidden }) => ({ id, job, by, at, kind, text, data, private: hidden })),
    files: files.map(({ id, job, folder, name, type, size, by, at, private: hidden, ready }) => ({ id, job, folder, name, type, size, by, at, private: hidden, ready })),
    owner: owner ? s : null,
  }
}
