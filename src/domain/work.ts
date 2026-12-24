import { addDays, daysBetween } from './time.ts'
import type { CrewOrder, Day, Phase, Task, Visit } from './types.ts'

// Where the work stands. It never looks at invoices: a job can be billed and unfinished, or finished and not billed.

type Work = { tasks: Task[]; visits: Visit[] }
export const PHASES: Phase[] = ['quote', 'todo', 'working', 'review', 'done', 'cancelled']
export type { Phase }

export const tasksOf = (s: Pick<Work, 'tasks'>, job: string) => s.tasks.filter((t) => t.job === job).sort((a, b) => a.position - b.position)
export const visitsOf = (s: Pick<Work, 'visits'>, job: string) => s.visits.filter((v) => v.job === job).sort((a, b) => (a.day + (a.time ?? '')).localeCompare(b.day + (b.time ?? '')))

type Start = Pick<CrewOrder, 'stage' | 'quote' | 'started'>
/** Nobody works on it yet, because the client has not approved it. */
export const waiting = (o: Start) => o.stage === 'open' && o.quote && !o.started

/** The place of a card. Nobody types a percent, and nothing is guessed: `begun` says that the work started. */
export function phaseOf(o: Start & Pick<CrewOrder, 'begun'>): Phase {
  if (o.stage !== 'open') return o.stage
  return waiting(o) ? 'quote' : o.begun ? 'working' : 'todo'
}
export const isOpen = (o: Pick<CrewOrder, 'stage'>) => o.stage === 'open' || o.stage === 'review'

export interface Clock { start: Day; day: number; days: number; end: Day; late: number }
/** Counts from the issue date, or from the approval when there was one. It stops the day the work closes. */
export function clockOf(o: Start & Pick<CrewOrder, 'issued' | 'days' | 'closed'>, today: Day): Clock | null {
  if (!o.days || (o.quote && !o.started)) return null
  const start = o.started ?? o.issued
  const day = Math.max(0, daysBetween(start, o.closed ?? today))
  return { start, day, days: o.days, end: addDays(start, o.days), late: Math.max(0, day - o.days) }
}

/** The order of every column and list: urgent first, then the nearest end date. Without a date, the oldest first. */
export function byNeed(a: CrewOrder, b: CrewOrder) {
  const end = (o: CrewOrder) => clockOf(o, o.issued)?.end ?? '9999'
  return Number(b.urgent) - Number(a.urgent) || end(a).localeCompare(end(b)) || a.issued.localeCompare(b.issued)
}
/** What one person still has to do, the nearest date first. Nothing of a job that waits for its approval. */
export const tasksFor = (s: { tasks: Task[]; orders: CrewOrder[] }, person: string) =>
  s.tasks.filter((t) => t.who === person && !t.done && s.orders.some((o) => o.id === t.job && isOpen(o) && !waiting(o))).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))
