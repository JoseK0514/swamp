import { daysBetween } from './time.ts'
import type { CrewOrder, Day, Person, Phase, Task, View, Visit } from './types.ts'

// Where the work stands. It never looks at invoices: a job can be billed and unfinished, or finished and not billed.

type Work = { tasks: Task[]; visits: Visit[] }
export const PHASES: Phase[] = ['quote', 'todo', 'working', 'review', 'done', 'cancelled']
export type { Phase }

export const tasksOf = (s: Pick<Work, 'tasks'>, job: string) => s.tasks.filter((t) => t.job === job).sort((a, b) => a.position - b.position)
export const visitsOf = (s: Pick<Work, 'visits'>, job: string) => s.visits.filter((v) => v.job === job).sort((a, b) => (a.day + (a.time ?? '')).localeCompare(b.day + (b.time ?? '')))

/** With its day, because a visit can end after midnight. */
const minute = (day: Day, time: string) => Date.parse(day) / 60_000 + Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
/** Two visits at the same time: the same moment, or each one starts before the other ends. Without a length nobody knows when one ends. It only warns, and no action looks at it. */
export function overlaps(a: Pick<Visit, 'day' | 'time' | 'minutes'>, b: Pick<Visit, 'day' | 'time' | 'minutes'>): boolean {
  if (!a.time || !b.time) return false
  const from = minute(a.day, a.time), to = minute(b.day, b.time)
  if (from === to) return true
  return a.minutes !== null && b.minutes !== null && from < to + b.minutes && to < from + a.minutes
}

type Start = Pick<CrewOrder, 'stage' | 'quote' | 'started'>
/** Nobody works on it yet, because the client has not approved it. */
export const waiting = (o: Start) => o.stage === 'open' && o.quote && !o.started

/** The place of a card. Nobody types a percent, and nothing is guessed: `begun` says that the work started. */
export function phaseOf(o: Start & Pick<CrewOrder, 'begun'>): Phase {
  if (o.stage !== 'open') return o.stage
  return waiting(o) ? 'quote' : o.begun ? 'working' : 'todo'
}
/** Somebody can work on it, or could if it were not on hold. */
export const isLive = (o: Start) => o.stage === 'open' && !waiting(o)
export const held = (o: Pick<CrewOrder, 'holdWhy'>) => o.holdWhy !== null
export const isOpen = (o: Pick<CrewOrder, 'stage'>) => o.stage === 'open' || o.stage === 'review'

type Dated = Start & Pick<CrewOrder, 'id' | 'due' | 'closed'>
/** Calendar days after the due date, 0 until it passes. It stops counting the day the job closes. The customer's wish before the approval never passes. */
export const daysPast = (o: Dated, today: Day) => (o.due && !waiting(o) ? Math.max(0, daysBetween(o.due, o.closed ?? today)) : 0)
/** Days after a due date in which a visit without its report leaves the job as not known, instead of late. They cover a weekend. */
const GRACE = 3
/** The last visit before today that nobody wrote about. */
export const missingOf = (s: Pick<Work, 'visits'>, job: string, today: Day, until = today): Visit | undefined => visitsOf(s, job).filter((v) => v.report === null && v.day < today && v.day <= until).at(-1)
/** The visit that keeps anybody from knowing if the work was finished in time, or null when the date did not pass or it is plainly late. */
export function unknownBy(s: Pick<Work, 'visits'>, o: Dated, today: Day): Visit | null {
  const days = daysPast(o, today)
  return isLive(o) && days > 0 && days <= GRACE ? missingOf(s, o.id, today, o.due!) ?? null : null
}
/** How many days late a job is, for everything that says it in red. 0 while nobody knows. */
export const lateBy = (s: Pick<Work, 'visits'>, o: Dated, today: Day) => (unknownBy(s, o, today) ? 0 : daysPast(o, today))

/** The order of every column and list: urgent first, then the nearest due date. Without a date, the oldest first. */
export const byNeed = (a: CrewOrder, b: CrewOrder) =>
  Number(b.urgent) - Number(a.urgent) || (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.issued.localeCompare(b.issued)
/** What one person still has to do, the nearest date first: tasks of jobs, and to-dos without one. Nothing of a job that waits for its approval. */
export const tasksFor = (s: { tasks: Task[]; orders: CrewOrder[] }, person: string) =>
  s.tasks.filter((t) => t.who === person && !t.done && (t.job === null || s.orders.some((o) => o.id === t.job && isOpen(o) && !waiting(o)))).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))

type People = { people: Pick<Person, 'id' | 'active'>[] }
export const isActive = (s: People, id: string) => s.people.some((p) => p.id === id && p.active)
/** The only active person of a company of one, or null. Then nothing has to be assigned. */
export const alone = (s: People): string | null => { const here = s.people.filter((p) => p.active); return here.length === 1 ? here[0].id : null }
/** Whoever was chosen. In a company of one it is always that person, also when only people who left were chosen. */
export const orAlone = (s: People, ids: string[]) => { const one = alone(s); return one && !ids.includes(one) ? [one] : ids }
/** Who enters the crew of a job when these people go on a visit. */
export const joining = (s: People, o: Pick<CrewOrder, 'crew'>, people: string[]) => people.filter((id) => !o.crew.includes(id) && isActive(s, id))
/** The number after the highest one of all the jobs, also the older ones, with the same letters: A-1056 gives A-1057. The first job is 1001. */
export function nextJob(v: { orders: Pick<CrewOrder, 'number'>[]; older?: View['older'] }) {
  const last = [...v.orders.map((o) => o.number), v.older?.number ?? ''].map((n) => n.match(/^(.*?)(\d+)$/)).filter((m) => m !== null).sort((a, b) => Number(a[2]) - Number(b[2])).at(-1)
  return last ? `${last[1]}${String(Number(last[2]) + 1).padStart(last[2].length, '0')}` : '1001'
}
