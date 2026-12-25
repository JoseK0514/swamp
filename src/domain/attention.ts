import { balanceOf, billingOf, depositDue, estimateState, finishedOf, invoiceState, isOwed, gapsOf, moneyOf, pendingOf, sum, toBill, totalOf } from './money.ts'
import { linkOf } from './paper.ts'
import { addDays, dayOf, daysBetween, zoneOf } from './time.ts'
import { runs, type CrewOrder, type Day, type Estimate, type State, type Task, type View, type Visit } from './types.ts'
import { alone, byNeed, daysPast, held, isActive, isLive, isOpen, missingOf, overlaps, phaseOf, tasksFor, tasksOf, unknownBy, visitsOf, waiting } from './work.ts'

// What Today says. Two lists: what has a date, and what waits for a decision. A job is in one of them, never in both.
// Every line is a code and its values. src/words.ts puts it in words, and the screens only draw it.

/** Days ahead that count as soon. They always include the next weekend and the Monday after it. */
export const SOON = 7
/** Days that a customer has before a quiet estimate becomes the owner's turn, and that a crew has after a report before somebody plans again. */
const PATIENCE = 3
/** From this many lines with one reason, they become one line. */
const MANY = 3
/** Lines that a list shows before "Show more". */
const SHOWN = 6
/** How many of them. A button in place of one line would hide it for nothing. */
export const shownOf = (lines: number) => (lines <= SHOWN + 1 ? lines : SHOWN)

/** Both a View and a State have it. */
export type Work = Pick<View, 'people' | 'orders' | 'tasks' | 'visits'>

/** The one thing that keeps a job from being on its way. The first that is true, in this order. */
export type Snag =
  | { why: 'noReport'; visit: string; day: Day }
  /** `now`: its day to look again came, or it has none. */
  | { why: 'hold'; now: boolean }
  | { why: 'nobody' }
  /** Or it has no tasks, and somebody was there in the last days. */
  | { why: 'tasksDone' }
  /** The next visit has only people who left. */
  | { why: 'noneGoing'; visit: string; day: Day }
  | { why: 'noVisit' }
  /** The next visit is after the due date. */
  | { why: 'visitLate'; visit: string; day: Day }
  | { why: 'lateTasks'; tasks: string[] }

/** A line of Due dates. `day` is the date that counts and `days` how long ago it passed, 0 until then. */
export type DueLine = { key: string; day: Day; days: number } & (
  /** late: red. unknown: it passed, but a visit until then has no report. `visit` is the next one, when nothing is wrong. */
  | { of: 'job'; state: 'late' | 'unknown' | 'soon'; job: string; snag: Snag | null; visit: { id: string; day: Day; time: string | null } | null }
  /** Tasks of one job whose date passed. */
  | { of: 'tasks'; state: 'late'; job: string; tasks: string[] }
  /** A task that nobody has. `one`: a company of one, so it is not said. */
  | { of: 'task'; state: 'soon'; job: string; task: string; one: boolean }
  /** Something to do without a job. */
  | { of: 'todo'; state: 'late' | 'soon'; job: null; task: string }
)
export interface DueList {
  lines: DueLine[]
  /** How many are late. Only these go in the title, in red. */
  late: number
  /** The last day it looks at. */
  until: Day
  /** Live jobs without a due date. */
  noDate: string[]
}

/** A line of Needs you. `draft`: there is one to finish. `by`: when the customer wants it. */
export type Need =
  /** A customer answered by link and no owner opened it yet. It comes before everything. */
  | { why: 'reply'; key: string; job: string; estimate: string; number: string; answer: NonNullable<Estimate['answer']>; who: string; said: string; total: number }
  /** What the crew wrote in a job, until an owner or a manager reads it. `note` is the last one. */
  | { why: 'comment'; key: string; job: string; note: string; by: string | null; text: string }
  | { why: 'clash'; key: string; job: string; jobs: [string, string]; visits: [string, string]; people: string[]; day: Day; /** They differ when the first one ends after midnight. */ days: [Day, Day]; times: [string, string]; minutes: [number | null, number | null] }
  /** One invoice has its `job` and `due`. Two or more have none, and open Money. */
  | { why: 'lateInvoices'; key: string; job: string | null; count: number; owed: number; due: Day; /** The day of a reminder after `due`, for one invoice. */ reminded: Day | null }
  /** `due` is its date, which still matters to the customer. */
  | { why: 'review'; key: string; job: string; due: Day | null }
  /** `since` is null on the day to look again, or without one. */
  | { why: 'hold'; key: string; job: string; since: Day | null }
  | { why: 'noReport'; key: string; job: string; visit: string; day: Day; people: string[] }
  | { why: 'nobody'; key: string; job: string }
  | { why: 'plan'; key: string; job: string; first: boolean }
  | { why: 'noneGoing'; key: string; job: string; visit: string; day: Day }
  | { why: 'tasksDone'; key: string; job: string }
  | { why: 'estimate'; key: string; job: string; draft: boolean; by: Day | null }
  /** The last price, by its number, needs another one. */
  | { why: 'changes' | 'declined' | 'expired'; key: string; job: string; estimate: string; number: string; by: Day | null }
  | { why: 'answer'; key: string; job: string; since: Day; by: Day | null }
  | { why: 'deposit'; key: string; job: string; draft: boolean; amount: number }
  /** `amount`: what no invoice asks for yet, with tax. 0 when nobody knows the price, or when the deposits cover it. */
  | { why: 'invoice'; key: string; job: string; draft: boolean; amount: number }
  /** Three or more with one reason. It opens Jobs with only these. */
  | { why: 'group'; key: string; job: null; of: Group; jobs: string[] }
/** The reasons that can become one line, in their order. A clash is never one of them. */
export const GROUPS = ['review', 'hold', 'noReport', 'nobody', 'plan', 'tasksDone', 'estimate', 'changes', 'declined', 'expired', 'answer', 'deposit', 'invoice'] as const
export type Group = (typeof GROUPS)[number]
/** Only an owner has these. */
const ABOUT_MONEY: Only[] = ['estimate', 'changes', 'declined', 'expired', 'answer', 'deposit', 'invoice']
export const mayOpen = (me: View['me'], only: Only) => runs(me) && (me.role === 'owner' || !ABOUT_MONEY.includes(only))
/** What Jobs can show alone. */
export type Only = Group | 'noDate'

/** A visit has somebody who can go: they work here and receive the job. In a company of one nobody has to be chosen. */
const goes = (s: Work, v: Visit) => {
  const one = alone(s)
  return one ? !v.people.length || v.people.includes(one) : v.people.some((p) => isActive(s, p) && s.orders.some((o) => o.id === v.job && o.crew.includes(p)))
}
const staffed = (s: Work, o: CrewOrder) => alone(s) !== null || o.crew.some((p) => isActive(s, p))
/** The earliest visit from today on that has no report and has somebody to go. */
export const nextVisit = (s: Work, job: string, today: Day): Visit | null => visitsOf(s, job).find((v) => v.report === null && v.day >= today && goes(s, v)) ?? null
const openTasks = (s: Work, job: string) => tasksOf(s, job).filter((t) => !t.done)
const lateTasks = (s: Work, job: string, today: Day) => openTasks(s, job).filter((t) => t.due && t.due < today)
/** The work of this job had a report in the last days. A visit from before the approval was only to look. */
const reported = (s: Work, o: CrewOrder, today: Day) => s.visits.some((v) => v.job === o.id && v.report !== null && v.day >= (o.started ?? '') && daysBetween(v.day, today) <= PATIENCE)
const visitToday = (s: Work, job: string, today: Day) => s.visits.some((v) => v.job === job && v.day === today)

/** On hold, and its day to look again came, or it has none. */
const toCheck = (o: CrewOrder, today: Day) => held(o) && (!o.holdCheck || o.holdCheck <= today)

/** What is wrong with a live job, or null when it is on its way. */
export function snagOf(s: Work, o: CrewOrder, today: Day): Snag | null {
  const past = missingOf(s, o.id, today)
  if (past) return { why: 'noReport', visit: past.id, day: past.day }
  if (held(o)) return { why: 'hold', now: toCheck(o, today) }
  if (!staffed(s, o)) return { why: 'nobody' }
  const next = nextVisit(s, o.id, today), tasks = tasksOf(s, o.id)
  if (!next) {
    const empty = visitsOf(s, o.id).find((v) => v.report === null && v.day >= today)
    if (tasks.length ? tasks.every((t) => t.done) : !empty && reported(s, o, today)) return { why: 'tasksDone' }
    return empty ? { why: 'noneGoing', visit: empty.id, day: empty.day } : { why: 'noVisit' }
  }
  // After a date that already passed, any visit is after it.
  if (o.due && o.due >= today && next.day > o.due) return { why: 'visitLate', visit: next.id, day: next.day }
  const late = lateTasks(s, o.id, today)
  return late.length && !visitToday(s, o.id, today) ? { why: 'lateTasks', tasks: late.map((t) => t.id) } : null
}

function jobLine(s: Work, o: CrewOrder, today: Day): DueLine | null {
  const until = addDays(today, SOON)
  if (!isLive(o)) return null
  if (o.due && o.due <= until) {
    const days = daysPast(o, today), base = { key: `due ${o.id}`, of: 'job' as const, job: o.id, day: o.due, days }
    const unknown = unknownBy(s, o, today)
    if (unknown) return { ...base, state: 'unknown', snag: { why: 'noReport', visit: unknown.id, day: unknown.day }, visit: null }
    const snag = snagOf(s, o, today), next = snag ? null : nextVisit(s, o.id, today)
    return { ...base, state: days ? 'late' : 'soon', snag, visit: next && { id: next.id, day: next.day, time: next.time } }
  }
  // A report that is missing, or a hold to look at today, comes before its tasks. Needs you has both. Before its day, nobody has to think about a hold.
  if (missingOf(s, o.id, today) || held(o)) return null
  const late = lateTasks(s, o.id, today)
  if (late.length && !visitToday(s, o.id, today)) {
    const day = late.map((t) => t.due!).sort()[0]
    return { key: `tasks ${o.id}`, of: 'tasks', state: 'late', job: o.id, day, days: daysBetween(day, today), tasks: late.map((t) => t.id) }
  }
  const loose = openTasks(s, o.id).filter((t) => t.due && t.due >= today && t.due <= until && !(t.who && isActive(s, t.who))).sort((a, b) => a.due!.localeCompare(b.due!))[0]
  return loose ? { key: `task ${loose.id}`, of: 'task', state: 'soon', job: o.id, day: loose.due!, days: 0, task: loose.id, one: alone(s) !== null } : null
}

/** Everything with a date that passed or comes in the next seven days. One line for each job, and one for each to-do. */
export function dueList(s: Work, today: Day): DueList {
  const until = addDays(today, SOON)
  const todos = s.tasks.flatMap((t): DueLine[] => {
    if (t.job || t.done || !t.due || t.due > until) return []
    const days = Math.max(0, daysBetween(t.due, today))
    return [{ key: `todo ${t.id}`, of: 'todo', state: days ? 'late' : 'soon', job: null, day: t.due, days, task: t.id }]
  })
  const lines = [...s.orders.flatMap((o) => jobLine(s, o, today) ?? []), ...todos]
  const urgent = (l: DueLine) => l.state === 'late' && s.orders.some((o) => o.id === l.job && o.urgent)
  const stuck = (l: DueLine) => (l.of === 'job' && l.snag !== null) || (l.of === 'task' && !l.one)
  // Late, then what nobody knows, then by date, as the title says. On the same day, what has a problem goes first.
  const rank = (l: DueLine) => (l.state === 'late' ? 0 : l.state === 'unknown' ? 1 : 2)
  lines.sort((a, b) => rank(a) - rank(b) || Number(urgent(b)) - Number(urgent(a)) || a.day.localeCompare(b.day) || Number(stuck(b)) - Number(stuck(a)))
  return { lines, late: lines.filter((l) => l.state === 'late').length, until, noDate: s.orders.filter((o) => isLive(o) && !o.due).map((o) => o.id) }
}

export type Clash = Extract<Need, { why: 'clash' }>
/** The same person in two places at once, from today to seven days ahead, or to any day with `until: null`. A visit of yesterday counts too, because it can end today. One line for each pair of visits, with everybody in it. */
export function clashes(s: Work, today: Day, until: Day | null = addDays(today, SOON)): Clash[] {
  const from = addDays(today, -1), jobs = new Map(s.orders.map((o) => [o.id, o])), job = (v: Visit) => jobs.get(v.job)!
  const visits = s.visits.filter((v) => v.report === null && v.time && v.day >= from && (!until || v.day <= until) && isOpen(job(v))).sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time))
  // No visit is longer than a day, so the ones after the next day cannot overlap.
  const near = (i: number) => { const last = addDays(visits[i].day, 1); let to = i + 1; while (to < visits.length && visits[to].day <= last) to++; return visits.slice(i + 1, to) }
  return visits.flatMap((a, i) => near(i).flatMap((b) => {
    const people = b.day >= today && overlaps(a, b) && job(a).place !== job(b).place ? a.people.filter((p) => b.people.includes(p) && isActive(s, p)) : []
    return people.length ? [{ why: 'clash' as const, key: `clash ${a.id} ${b.id}`, job: b.job, jobs: [a.job, b.job] as [string, string], visits: [a.id, b.id] as [string, string], people, day: a.day < today ? b.day : a.day, days: [a.day, b.day] as [Day, Day], times: [a.time!, b.time!] as [string, string], minutes: [a.minutes, b.minutes] as [number | null, number | null] }] : []
  }))
}

/** What a job without a problem of dates waits for. The estimates are only in an owner's copy. */
function needOf(s: Work, owner: State | null, o: CrewOrder, today: Day): Exclude<Need, { why: 'group' }> | null {
  const line = <W extends Need['why']>(why: W) => ({ why, key: `${why} ${o.id}`, job: o.id })
  if (o.stage === 'review') return { ...line('review'), due: o.due }
  if (o.stage !== 'open') return null
  const waits = waiting(o)
  if (!waits && toCheck(o, today)) return { ...line('hold'), since: o.holdCheck && o.holdCheck < today ? o.holdCheck : null }
  const past = missingOf(s, o.id, today)
  if (past) return { ...line('noReport'), visit: past.id, day: past.day, people: past.people }
  if (waits) return owner && askNeed(owner, o, today)
  // Before its day nobody has to think about it.
  if (held(o)) return null
  const snag = snagOf(s, o, today)
  if (snag?.why === 'nobody') return line('nobody')
  if (snag?.why === 'noneGoing') return { ...line('noneGoing'), visit: snag.visit, day: snag.day }
  // A crew that was there yesterday is not forgotten.
  if ((snag?.why !== 'noVisit' && snag?.why !== 'tasksDone') || reported(s, o, today)) return null
  return snag.why === 'tasksDone' ? line('tasksDone') : { ...line('plan'), first: !s.visits.some((v) => v.job === o.id && v.report !== null && v.day >= (o.started ?? '')) }
}
/** The estimate of a job that waits for it, or of its extra work. */
function askNeed(s: State, o: CrewOrder, today: Day): Exclude<Need, { why: 'group' }> | null {
  const last = finishedOf(s, o.id).at(-1), state = last && estimateState(s.estimates, last, today), draft = s.estimates.some((e) => e.job === o.id && !e.sent)
  if (last && state === 'pending') {
    // The days count from when the customer got it.
    const shared = linkOf(s, last.id)?.shared, since = shared ? dayOf(Date.parse(shared), zoneOf(s)) : last.sent!
    return daysBetween(since, today) >= PATIENCE ? { why: 'answer', key: `answer ${o.id}`, job: o.id, since, by: o.due } : null
  }
  if (last && !draft && (state === 'changes' || state === 'declined' || state === 'expired')) return { why: state, key: `${state} ${o.id}`, job: o.id, estimate: last.id, number: last.number!, by: o.due }
  return { why: 'estimate', key: `estimate ${o.id}`, job: o.id, draft, by: o.due }
}
const depositDraft = (s: State, job: string) => s.invoices.find((i) => i.job === job && !i.sent && i.kind === 'deposit')

/** Every line of Needs you before grouping, in its order. `taken` are the jobs that Due dates already has. */
function allNeeds(v: View, today: Day, taken: (string | null)[]): Exclude<Need, { why: 'group' }>[] {
  const owner = v.owner, orders = [...v.orders].sort(byNeed)
  const late = owner ? owner.invoices.filter((i) => invoiceState(owner.payments, i, today) === 'late').sort((a, b) => a.due!.localeCompare(b.due!)) : []
  // About money, so they have their own line even when their job has one.
  const extra = owner ? orders.filter((o) => isOpen(o) && !waiting(o)).flatMap((o) => { const need = askNeed(owner, o, today); return need && (need.why === 'answer' || need.why === 'changes' || need.why === 'expired') ? [{ ...need, by: null }] : [] }) : []
  const unread = v.notes.filter((n) => n.unseen && orders.some((o) => o.id === n.job)), comments = unread.filter((n) => !unread.some((x) => x.job === n.job && x !== n && (x.at > n.at || (x.at === n.at && x.id > n.id)))).map((n) => ({ why: 'comment' as const, key: `comment ${n.job}`, job: n.job, note: n.id, by: n.by, text: n.text }))
  const again = owner && late.length === 1 ? linkOf(owner, late[0].id)?.shared : null, reminded = again ? dayOf(Date.parse(again), zoneOf(owner!)) : null
  const deposits = owner ? orders.filter(isOpen).flatMap((o) => { const e = depositDue(owner, o.id); return e ? [{ why: 'deposit' as const, key: `deposit ${o.id}`, job: o.id, draft: !!depositDraft(owner, o.id), amount: e.deposit! }] : [] }) : []
  // An approval is old news once its job is done. Then the bill comes first.
  const replies = owner ? owner.estimates.filter((e) => e.unseen && e.answer && !(e.answer === 'approved' && !orders.some((o) => o.id === e.job && isOpen(o)))).map((e) => ({ why: 'reply' as const, key: `reply ${e.id}`, job: e.job, estimate: e.id, number: e.number!, answer: e.answer!, who: e.who, said: e.said, total: totalOf(e) })) : []
  const bills = owner ? owner.orders.filter((o) => toBill(owner, o)).map((o) => ({ why: 'invoice' as const, key: `invoice ${o.id}`, job: o.id, draft: owner.invoices.some((i) => i.job === o.id && !i.sent && i.kind === 'work'), amount: moneyOf(owner, o).toAsk })) : []
  const jobs = orders.filter((o) => !taken.includes(o.id)).flatMap((o) => needOf(v, owner, o, today) ?? [])
  const place = (n: Need) => GROUPS.indexOf((n.why === 'noneGoing' ? 'plan' : n.why) as Group)
  // The news says it already.
  const said = (n: { why: string; job: string | null }) => ['changes', 'declined', 'deposit'].includes(n.why) && replies.some((r) => r.job === n.job)
  return [
    ...replies,
    ...comments,
    ...clashes(v, today),
    ...(late.length ? [{ why: 'lateInvoices' as const, key: 'lateInvoices', job: late.length > 1 ? null : late[0].job, count: late.length, owed: sum(late.map((i) => balanceOf(owner!.payments, i))), due: late[0].due!, reminded: reminded && reminded > late[0].due! ? reminded : null }] : []),
    ...[...jobs, ...extra, ...deposits, ...bills].filter((n) => !said(n)).sort((a, b) => place(a) - place(b)),
  ]
}
const groupOf = (n: Need): Group | null => (n.why === 'noneGoing' ? 'plan' : (GROUPS as readonly string[]).includes(n.why) ? (n.why as Group) : null)

/** Decisions without a problem of dates. Only for an owner or a manager, and the ones about money only for an owner. */
export function needsOf(v: View, today: Day): Need[] {
  if (!runs(v.me)) return []
  const all = allNeeds(v, today, dueList(v, today).lines.map((l) => l.job))
  return all.flatMap((n): Need[] => {
    const of = groupOf(n), same = of ? all.filter((x) => groupOf(x) === of) : []
    if (!of || same.length < MANY) return [n]
    return same[0] === n ? [{ why: 'group', key: `group ${of}`, job: null, of, jobs: same.map((x) => x.job!) }] : []
  })
}
/** The jobs behind a line that opens Jobs with only some of them. It reads them again, so one that was fixed leaves the list. */
export function jobsOf(v: View, today: Day, only: Only): string[] {
  if (!mayOpen(v.me, only)) return []
  const due = dueList(v, today)
  return only === 'noDate' ? due.noDate : allNeeds(v, today, due.lines.map((l) => l.job)).filter((n) => groupOf(n) === only).map((n) => n.job!)
}
/** The line of one job, the same that Today has: for the sentence under its due date. Null for the crew. */
export function lineOf(v: View, o: CrewOrder, today: Day): { due: DueLine; need: null } | { due: null; need: Need } | null {
  if (!runs(v.me)) return null
  const due = jobLine(v, o, today)
  if (due) return { due, need: null }
  const need = needOf(v, v.owner, o, today)
  return need && { due: null, need }
}

/** The visits of this job that have somebody who is somewhere else at that time. Only for an owner or a manager. */
export const clashesOf = (v: View, job: string, today: Day) => (runs(v.me) ? clashes(v, today).filter((c) => c.jobs.includes(job)) : [])
/** The ones of every visit to come, for the rows of Schedule and of a job. Ask once for a whole list. */
export const clashesAhead = (v: View, today: Day) => (runs(v.me) ? clashes(v, today, null) : [])

/** What is still open in a job that somebody is about to send to be checked or to close: its tasks, and its visits from today on. */
export const leftIn = (s: Work, job: string, today: Day) => ({ tasks: openTasks(s, job).length, visits: visitsOf(s, job).filter((v) => v.report === null && v.day >= today) })

/** The one main button of a job: what this person does next. `visit` is the one to write about or to change, and `paper` the estimate or invoice to open, or the draft to go on with. */
export type Step =
  | { do: 'resume' | 'assign' | 'start' | 'review' | 'done' }
  | { do: 'report'; visit: string }
  | { do: 'plan'; visit: string | null }
  | { do: 'estimate' | 'answer' | 'invoice' | 'payment'; paper: string | null }
  /** Finished today and not shared yet. */
  | { do: 'share'; kind: 'estimate' | 'invoice'; paper: string }
  /** `last` is the estimate that needs another price. */
  | { do: 'reprice'; paper: string | null; last: string }
  /** `estimate` is the one that says how much. */
  | { do: 'deposit'; paper: string | null; estimate: string }
/** `also` is a second, quiet button. `back` is for work that is not right yet. */
export interface Next { step: Step; also: 'start' | 'back' | null }
export function nextStep(v: View, o: CrewOrder, today: Day): Next | null {
  const { owner } = v, phase = phaseOf(o), only = (step: Step): Next => ({ step, also: null })
  const fresh = (paper: string, sent: Day | null) => { const link = owner && linkOf(owner, paper); return !!link && !link.shared && sent === today }
  if (phase === 'cancelled') return null
  if (phase === 'quote') {
    if (!owner) return null
    const draft = owner.estimates.find((e) => e.job === o.id && !e.sent)?.id ?? null, open = pendingOf(owner, o.id, today), last = finishedOf(owner, o.id).at(-1)
    if (open) return only(fresh(open.id, open.sent) ? { do: 'share', kind: 'estimate', paper: open.id } : { do: 'answer', paper: open.id })
    return only(last && ['expired', 'changes', 'declined'].includes(estimateState(owner.estimates, last, today)) ? { do: 'reprice', paper: draft, last: last.id } : { do: 'estimate', paper: draft })
  }
  if (phase === 'done') {
    const full = owner?.orders.find((x) => x.id === o.id)
    if (!owner || !full) return null
    const bills = owner.invoices.filter((i) => i.job === o.id), owed = bills.filter((i) => isOwed(invoiceState(owner.payments, i, today))), late = owed.find((i) => invoiceState(owner.payments, i, today) === 'late')
    // A late payment comes before a new invoice.
    if (late) return only({ do: 'payment', paper: late.id })
    // What a payment that went away left missing is written again on its closed invoice. Another invoice would bill that work twice.
    const missing = !full.settled && gapsOf(owner, o.id)[0]
    if (missing) return only({ do: 'payment', paper: missing.invoice })
    if (billingOf(owner, full, today) !== 'late' && toBill(owner, full)) return only({ do: 'invoice', paper: bills.find((i) => !i.sent && i.kind === 'work')?.id ?? null })
    const ready = owed.find((i) => fresh(i.id, i.sent))
    return ready ? only({ do: 'share', kind: 'invoice', paper: ready.id }) : owed.length ? only({ do: 'payment', paper: owed[0].id }) : null
  }
  if (phase === 'review') return runs(v.me) ? { step: { do: 'done' }, also: 'back' } : null
  const asks = owner && phase === 'todo' ? depositDue(owner, o.id) : null
  if (owner && asks) return { step: { do: 'deposit', paper: depositDraft(owner, o.id)?.id ?? null, estimate: asks.id }, also: held(o) ? null : 'start' }
  // An owner closes the work without a stop in between. The others send it to be checked.
  const end: Step = { do: owner ? 'done' : 'review' }, forward = only(phase === 'todo' ? { do: 'start' } : end)
  if (!runs(v.me)) {
    const mine = visitsOf(v, o.id).filter((x) => x.report === null && x.day < today && x.people.includes(v.me.id)).at(-1)
    return held(o) ? only({ do: 'resume' }) : mine ? only({ do: 'report', visit: mine.id }) : forward
  }
  const line = lineOf(v, o, today), why = line?.need ? line.need : line?.due.of === 'job' ? line.due.snag : null
  const plan = (visit: string | null): Next => ({ step: { do: 'plan', visit }, also: phase === 'todo' ? 'start' : null })
  switch (why?.why) {
    case 'noReport': return only({ do: 'report', visit: why.visit })
    case 'nobody': return only({ do: 'assign' })
    case 'noVisit': case 'plan': return plan(null)
    case 'noneGoing': case 'visitLate': return plan(why.visit)
    case 'tasksDone': return only(end)
  }
  if (held(o)) return only({ do: 'resume' })
  const clash = clashesOf(v, o.id, today)[0]
  return clash ? plan(clash.visits[clash.jobs.indexOf(o.id)]) : forward
}

/** Every visit that counts. A planned one of a job that is done or cancelled does not: nobody goes. It comes back if the job is opened again. */
export const visitsNow = (v: Pick<View, 'visits' | 'orders'>): Visit[] =>
  v.visits.filter((x) => x.report !== null || v.orders.some((o) => o.id === x.job && isOpen(o)))
/** The visits of the Schedule: of everybody for an owner and a manager. The crew has the ones where they go, and one that they no longer go to until they learn of it. */
export const scheduleOf = (v: View, today: Day): Visit[] =>
  visitsNow(v).filter((x) => runs(v.me) || x.people.includes(v.me.id) || (!!x.was[v.me.id] && x.day >= today)).sort(byTime)
/** Planned visits whose day passed and nobody wrote what happened. */
export const unreported = (v: Pick<View, 'visits' | 'orders'>, today: Day): Visit[] =>
  v.visits.filter((x) => x.report === null && x.day < today && v.orders.some((o) => o.id === x.job && isOpen(o))).sort((a, b) => a.day.localeCompare(b.day))

export function moneyNow(s: State, today: Day) {
  const live = s.invoices.filter((i) => i.sent && !i.void)
  const year = today.slice(0, 4), ofYear = (rows: State['payments']) => sum(rows.filter((p) => p.day.startsWith(year)).map((p) => p.amount)), returned = sum([ofYear(s.refunds), s.rest?.back[year] ?? 0])
  return {
    owed: sum(live.map((i) => balanceOf(s.payments, i))),
    late: sum(live.filter((i) => invoiceState(s.payments, i, today) === 'late').map((i) => balanceOf(s.payments, i))),
    /** Of this year, without what went back this year. */
    collected: sum([ofYear(s.payments), s.rest?.paid[year] ?? 0, -returned]), returned,
    toBill: s.orders.filter((o) => toBill(s, o)).length,
  }
}

/** The first visit of this person after today that has no report. */
export const nextFor = (v: Pick<View, 'visits' | 'orders'>, person: string, today: Day): Visit | null =>
  v.visits.filter((x) => x.report === null && x.day > today && x.people.includes(person) && v.orders.some((o) => o.id === x.job && isOpen(o))).sort(byTime)[0] ?? null
/** By day and time. A visit without a time is the last of its day. */
export const byTime = (a: Visit, b: Visit) => a.day.localeCompare(b.day) || (a.time ?? '99').localeCompare(b.time ?? '99')

/** The first visit to Today of an owner without jobs. Only the last row matters: it ends this. */
export type StartRow = { do: 'name' | 'crew' | 'job'; done: boolean }
export function startRows(v: View): StartRow[] | null {
  if (!v.owner || v.orders.length || v.older?.jobs) return null
  return [{ do: 'name', done: !!v.company.trim() }, { do: 'crew', done: v.people.filter((p) => p.active).length > 1 }, { do: 'job', done: false }]
}

/** Everything that Today shows to this person, already decided. */
export interface Today {
  /** "Get started", in place of `due` and `needs`. Null once there is a job, and for everybody but an owner. */
  start: StartRow[] | null
  /** Null for the crew. */
  due: DueList | null
  needs: Need[]
  /** Both lists are empty and every live job has a date. Only then may a screen say "You’re all caught up". */
  calm: boolean
  /** The line with what customers owe. Null without debts, and for everybody but an owner. */
  money: { owed: number; late: number } | null
  /** Today's schedule comes before the lists: the crew, and a company of one. */
  scheduleFirst: boolean
  /** Today's visits: of everybody for an owner and a manager, and their own for the crew. */
  visits: Visit[]
  /** Visits of another day that changed, until this person learns of it. */
  changed: Visit[]
  /** For whoever goes on visits, when today has none left: the next one, on another day. */
  next: Visit | null
  /** Their own visits before today without a report. Only for the crew: the others have them in the two lists. */
  missing: Visit[]
  /** What this person has to do: "My tasks" for the crew, "My to-dos" for the others. */
  mine: Task[]
  /** The to-dos that this person made for somebody else, also for some days after they are done. */
  given: Task[]
  /** The open jobs of the crew. The others have the Jobs screen. */
  jobs: CrewOrder[]
}
export function todayOf(v: View, today: Day): Today {
  const all = runs(v.me), one = alone(v) === v.me.id, needs = needsOf(v, today), due = all ? dueList(v, today) : null, me = v.me.id
  const visits = scheduleOf(v, today).filter((x) => x.day === today)
  const next = (!all || one) && visits.every((x) => x.report !== null || !x.people.includes(me)) ? nextFor(v, me, today) : null
  const mine = tasksFor(v, me)
  const given = v.tasks.filter((t) => !t.job && t.by === me && t.who !== me && (!t.done || daysBetween(t.done, today) <= SOON)).sort((a, b) => Number(!!a.done) - Number(!!b.done) || (a.due ?? '9999').localeCompare(b.due ?? '9999'))
  // A to-do in one of those two says its day there, so Due dates does not repeat it.
  const lines = due?.lines.filter((l) => l.of !== 'todo' || ![...mine, ...given].some((t) => t.id === l.task)) ?? []
  const { owed, late } = v.owner ? moneyNow(v.owner, today) : { owed: 0, late: 0 }
  return {
    start: startRows(v), due: due && { ...due, lines, late: lines.filter((l) => l.state === 'late').length }, needs, visits, next,
    changed: scheduleOf(v, today).filter((x) => x.day > today && x.report === null && !!x.was[me] && x !== next),
    calm: (v.orders.length > 0 || !!v.older?.jobs) && !!due && !due.lines.length && !due.noDate.length && !needs.length,
    money: owed > 0 ? { owed, late } : null,
    scheduleFirst: !all || one,
    missing: all ? [] : unreported(v, today).filter((x) => x.people.includes(me)),
    mine, given,
    jobs: all ? [] : v.orders.filter(isOpen).sort((a, b) => Number(waiting(a)) - Number(waiting(b)) || byNeed(a, b)),
  }
}
