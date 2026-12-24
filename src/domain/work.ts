import { addDays, daysBetween } from './time.ts'
import type { CrewOrder, Day, Task, Visit } from './types.ts'

// Where the work stands. It never looks at invoices: a job can be billed and unfinished, or finished and not billed.

type Work = { tasks: Task[]; visits: Visit[] }
export type Phase = 'quote' | 'todo' | 'working' | 'review' | 'done' | 'cancelled'
export const PHASES: Phase[] = ['quote', 'todo', 'working', 'review', 'done', 'cancelled']

export const tasksOf = (s: Pick<Work, 'tasks'>, job: string) => s.tasks.filter((t) => t.job === job).sort((a, b) => a.position - b.position)
export const visitsOf = (s: Pick<Work, 'visits'>, job: string) => s.visits.filter((v) => v.job === job).sort((a, b) => (a.day + (a.time ?? '')).localeCompare(b.day + (b.time ?? '')))

type Start = Pick<CrewOrder, 'stage' | 'quote' | 'started'>
/** Nobody works on it yet, because the client has not approved it. */
export const waiting = (o: Start) => o.stage === 'open' && o.quote && !o.started

/** Work has started when somebody finished a task or wrote down a visit. A visit before the approval was only to look. Nobody types a percent. */
export function phaseOf(s: Work, o: Start & { id: string }): Phase {
  if (o.stage !== 'open') return o.stage
  if (waiting(o)) return 'quote'
  return s.tasks.some((t) => t.job === o.id && t.done) || s.visits.some((v) => v.job === o.id && v.report !== null && v.day >= (o.started ?? '')) ? 'working' : 'todo'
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
