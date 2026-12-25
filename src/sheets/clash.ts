import { clashes } from '../domain/attention.ts'
import type { CrewOrder, Day, View, Visit } from '../domain/types.ts'
import { alone } from '../domain/work.ts'

type Draft = Pick<Visit, 'id' | 'job' | 'day' | 'people'> & { time: string; minutes?: number | null }
/** Who is already somewhere else at the time of a visit in a form. The same rule as on Today, with this visit as if it were saved, and for any day to come. `place` is for a job that does not exist yet. */
export function clashesWith(v: View, visit: Draft, today: Day, place = '') {
  if (!visit.day || !visit.time || visit.day < today) return []
  const one = alone(v)
  const planned: Visit = { ...visit, people: !visit.people.length && one ? [one] : visit.people, plan: '', report: null, by: null, was: {}, minutes: visit.minutes ?? null, coming: [] }
  const orders = v.orders.some((o) => o.id === visit.job) ? v.orders : [...v.orders, { id: visit.job, place, stage: 'open' } as CrewOrder]
  return clashes({ ...v, orders, visits: [...v.visits.filter((x) => x.id !== visit.id), planned] }, visit.day).filter((c) => c.day === visit.day && c.visits.includes(visit.id))
}
