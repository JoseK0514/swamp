import { addDays, dayOf } from './time.ts'
import type { CrewOrder, Day, Estimate, Event, Note, Zone } from './types.ts'
import { isOpen, waiting } from './work.ts'

// A due date is a promise to a customer. It can move, with a reason, and the job keeps the first one.

type Moved = Extract<Event, { code: 'due' }>
type Past = { notes: Note[] }
const movesOf = (s: Past, job: string) =>
  s.notes.flatMap((n) => (n.job === job && n.data?.code === 'due' ? [{ ...n, data: n.data as Moved }] : [])).sort((a, b) => a.at.localeCompare(b.at))

/** The day of the first promise, or null when nobody knows, such as a job from before due dates. And every change since then. */
function setDays(s: Past, zone: Zone, o: CrewOrder): { first: Day | null; moves: (Moved & { day: Day })[] } {
  const day = (at: string) => dayOf(Date.parse(at), zone)
  const made = s.notes.find((n) => n.job === o.id && n.data?.code === 'created')
  // The approval is the promise. What moved before it was only a wish.
  const start = o.started ?? (made ? day(made.at) : null)
  const moves = movesOf(s, o.id).map((n) => ({ ...n.data, day: day(n.at) })).filter((m) => m.day >= (o.started ?? ''))
  // A date that was there from the start has no line of its own.
  return { first: moves[0]?.from === null ? moves[0].day : start, moves }
}

/** If moving the date to `to` needs a reason: only when it goes away, or later than it was when the day began. Never while it is only a wish, or on the day of the first promise, because that corrects a mistake. One reason is enough for a day. */
export function asksWhy(s: Past, zone: Zone, o: CrewOrder, to: Day | null, today: Day): boolean {
  if (!o.due || waiting(o) || (to !== null && to <= o.due)) return false
  const now = setDays(s, zone, o).moves.filter((m) => m.day === today)
  if (now.some((m) => m.why) || setDays(s, zone, o).first === today) return false
  const from = now.length ? now[0].from : o.due
  return from !== null && (to === null || to > from)
}
/** The first promise after this change. It follows the date while nothing was promised, and on the day of the first promise. */
export const firstAfter = (s: Past, zone: Zone, o: CrewOrder, to: Day | null, today: Day): Day | null =>
  waiting(o) || setDays(s, zone, o).first === today ? to : o.first ?? to
/** The line that this change takes back: the last one, of the same person and day, when the date goes back to where it was. Then it is an undo, and needs no reason. */
export function undoes(s: Past, zone: Zone, o: CrewOrder, to: Day | null, by: string, today: Day): string | null {
  const last = movesOf(s, o.id).at(-1)
  return last && last.by === by && last.data.from === to && last.data.to === o.due && dayOf(Date.parse(last.at), zone) === today ? last.id : null
}
/** The change of date that came with the approval of this estimate, or null when it is not approved, no date moved, the job is closed or somebody moved the date again. */
export function approvalMove(s: Past, o: CrewOrder, e: Pick<Estimate, 'number' | 'answer'>): { line: string; from: Day | null } | null {
  if (e.answer !== 'approved') return null
  const yes = s.notes.filter((n) => n.job === o.id && n.data?.code === 'answer' && n.data.number === e.number && n.data.answer === 'approved').sort((a, b) => a.at.localeCompare(b.at)).at(-1)
  const last = movesOf(s, o.id).at(-1)
  return yes && last && last.at === yes.at && last.by === yes.by && last.data.to === o.due && isOpen(o) ? { line: last.id, from: last.data.from } : null
}

/** When to look again at a job on hold, before anybody chooses: in three days, or on the Monday after when that is a weekend. */
export function checkDay(today: Day): Day {
  const day = addDays(today, 3), week = new Date(Date.parse(day)).getUTCDay()
  return addDays(day, week === 6 ? 2 : week === 0 ? 1 : 0)
}
/** The days that a hold accepts. */
export const checkRange = (today: Day): { min: Day; max: Day } => ({ min: addDays(today, 1), max: addDays(today, 365) })
/** Putting back a hold that was just taken away keeps its day, even one that passed or an old one without a day. */
export function mayCheck(s: Past, o: CrewOrder, check: Day | null, today: Day): boolean {
  const { min, max } = checkRange(today)
  if (check !== null && check >= min && check <= max) return true
  const last = s.notes.filter((n) => n.job === o.id && n.data?.code === 'hold' && (n.data.why || n.data.hold)).sort((a, b) => a.at.localeCompare(b.at)).at(-1)?.data as Extract<Event, { code: 'hold' }> | undefined
  return (last !== undefined && (last.check ?? null) === check) || (o.holdWhy !== null && o.holdCheck === check)
}
