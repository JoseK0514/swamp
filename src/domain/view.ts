import type { Person, State, View } from './types.ts'

/**
 * What one person may see. The server sends this and nothing else.
 * The crew's copy is written field by field, so a new field stays hidden until somebody adds it here.
 */
export function viewFor(s: State, person: Person): View {
  const owner = person.role === 'owner'
  const orders = owner ? s.orders : s.orders.filter((o) => o.crew.includes(person.id) && o.stage !== 'cancelled')
  const jobs = new Set(orders.map((o) => o.id))
  const visits = s.visits.filter((v) => jobs.has(v.job))
  const seen = new Set(visits.map((v) => v.id))
  const tasks = s.tasks.filter((t) => jobs.has(t.job))
  const names = new Set([person.id, ...orders.flatMap((o) => o.crew), ...visits.flatMap((v) => v.people), ...tasks.map((t) => t.doneBy)])
  const places = new Set(orders.map((o) => o.place))
  return {
    me: { id: person.id, name: person.name, role: person.role },
    company: s.settings[0]?.company ?? '',
    people: s.people.filter((p) => owner || names.has(p.id)).map((p) => ({ id: p.id, name: p.name })),
    places: s.places.filter((p) => owner || places.has(p.id)).map(({ id, name, town, address, contact, phone, active }) => ({ id, name, town, address, contact, phone, active })),
    orders: orders.map(({ id, number, place, title, about, issued, days, crew, quote, started, stage, closed }) => ({ id, number, place, title, about, issued, days, crew, quote, started, stage, closed })),
    tasks: tasks.map(({ id, job, position, what, done, doneBy }) => ({ id, job, position, what, done, doneBy })),
    visits: visits.map(({ id, job, day, time, people, plan, report, by }) => ({ id, job, day, time, people, plan, report, by })),
    photos: s.photos.filter((p) => seen.has(p.visit)).map(({ id, visit }) => ({ id, visit })),
    owner: owner ? s : null,
  }
}
