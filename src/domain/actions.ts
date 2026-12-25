import { approvalMove, asksWhy, firstAfter, mayCheck, undoes } from './due.ts'
import { privateByDefault, typeOf } from './files.ts'
import { freeze } from './freeze.ts'
import { answerLine, approvedNow, balanceOf, closedOf, closingOf, depositRoom, draftToPay, estimateState, finishedOf, invoiceState, liveOf, moneyOf, nextNumber, openDeposits, paidOf, pendingOf, priceOf, sum, toPayOf, totalOf, usedOf, usersOf } from './money.ts'
import { forOwner, note } from './notes.ts'
import { addDays, zoneOf } from './time.ts'
import { DEFAULTS, runs, type Cause, type Day, type Estimate, type File, type Invoice, type Link, type Note, type Now, type Order, type Payment, type Person, type Phase, type Place, type Problem, type Refund, type Result, type Settings, type State, type Task, type Visit, type Was } from './types.ts'
import { seesTask } from './view.ts'
import { held, isOpen, joining, orAlone, phaseOf, waiting } from './work.ts'

// Every change, by name. The server and the example preview run the same code.
// New things arrive with their id, so sending one twice after a lost answer saves it once.
// A change to a job also writes its own line in the history, only when something really changed.

/** The longest and largest values. The server refuses more, and the forms stop at the same place. */
export const MAX = { number: 40, title: 120, about: 4000, money: 9_999_999, hold: 200, task: 200, tasks: 60, plan: 1000, bill: 2000, who: 120, report: 4000, photos: 12, comment: 2000, phone: 40, email: 200, legal: 1000, howToPay: 500, said: 500 }

export type OrderFields = Pick<Order, 'number' | 'place' | 'title' | 'about' | 'issued' | 'crew' | 'urgent' | 'limit' | 'note'>
export interface Todo { what: string; who: string; due: Day | null }
/** Without `minutes` its length stays as it is. */
export type Planned = Pick<Visit, 'day' | 'time' | 'plan'> & Partial<Pick<Visit, 'minutes'>>
type Bill = 'job' | 'what' | 'amount' | 'taxRate'
/** What a form about something that is already there sends: only the fields that somebody changed in it (`changes`). `from` has every value of those fields that the form showed or sent. When something else is saved now, somebody else changed that field: the answer is `changed` and nothing is saved. A page from before this sends every field and no `from`. */
type Changed<T> = { set: Partial<T>; from?: Partial<T>[] }
export type PersonFields = Omit<Person, 'id'>
export type PlaceFields = Omit<Place, 'id'>
export type SettingsFields = Omit<Settings, 'id'>
type Hold = { why: Cause; note: string; check: Day | null }
/** What a finished paper is made of. */
export type EstimateDraft = Pick<Estimate, Bill | 'until' | 'deposit' | 'replaces'>
export type InvoiceDraft = Pick<Invoice, Bill | 'kind'>
export type Action =
  | { do: 'addOrder'; id: string; order: OrderFields & { quote: boolean; due: Day | null }; tasks: { id: string; what: string }[] }
  /** The crew goes in `crew`, as who to add and who to take off, so whoever somebody else added meanwhile stays. `set.crew` is all of it, from a page before this. */
  | { do: 'editOrder'; id: string; set: Partial<OrderFields>; crew?: CrewChange; from?: Partial<Omit<OrderFields, 'crew'>>[] }
  /** The only way to change the date of a job. `why` is needed when `asksWhy` says so. Going back at once takes the change out of the history. `from` has every date that this form showed or sent, because an answer can get lost: with another one there now, nothing is saved. */
  | { do: 'setDue'; id: string; due: Day | null; why: Cause | null; from?: (Day | null)[] }
  | { do: 'startOrder'; id: string; day: Day }
  /** Puts a job back to wait for an estimate. `setHold` is the one that says why the work is stopped. */
  | { do: 'holdOrder'; id: string }
  | { do: 'cancelOrder'; id: string }
  /** The way out when money came in. What was paid stays, nobody asks for the rest, and the job ends: cancelled, or done when it already was. An invoice with part of its money closes, and one without any is voided. `seen` is what the screen said: `moneyOf`, the job's stage, the invoices of `closingOf` and the estimate that it withdraws. A page from before this sends only the money. */
  | { do: 'closeOrder'; id: string; seen: { paid: number; owed: number; returned?: number; stage?: Order['stage']; closes?: string[]; voids?: string[]; estimate?: string | null } }
  /** Says that a finished job has nothing more to bill, or takes that back. */
  | { do: 'settleOrder'; id: string; settled: boolean }
  | { do: 'addTask'; id: string; job: string; what: string }
  | { do: 'editTask'; id: string; set: Partial<Pick<Task, 'what' | 'who' | 'due'>> }
  /** A task of a job, or a to-do. Only an Undo sends `from`, the to-do that it made: another one there now stays. */
  | { do: 'removeTask'; id: string; from?: Todo[] }
  /** Something to do that belongs to no job. `from` as in `setDue`. */
  | { do: 'saveTodo'; id: string; todo: Todo; from?: Todo[] }
  /** `from` as in `setDue`. */
  | { do: 'planVisit'; id: string; visit: Planned & { job: string; /** Null leaves whoever goes now. */ people: string[] | null }; from?: Planned[] }
  /** `from` as in `removeTask`. */
  | { do: 'removeVisit'; id: string; from?: Planned[] }
  /** A field that is missing stays as it was. `was` has every draft that this form showed or sent, and null for none, because an answer can get lost: with another one there now, nothing is saved. */
  | { do: 'saveEstimate'; id: string; estimate: Pick<Estimate, Bill> & Partial<EstimateDraft>; was?: (EstimateDraft | null)[] }
  | { do: 'dropEstimate'; id: string; was?: (EstimateDraft | null)[] }
  /** Saves and finishes in one step, and makes its link, whose id is the one of the paper. `total` is what the screen says. `from` is the total of the draft that the form opened, or null when none was saved, and `was` is as in `saveEstimate`: two drafts can have one total. */
  | { do: 'sendEstimate'; id: string; estimate: EstimateDraft; day: Day; total: number; from: number | null; was?: (EstimateDraft | null)[] }
  /** `due` is the date of the job from now on, and only an approval uses it. It is the promise, so it becomes the first date too. Without it the job keeps the date that it has, whatever this person's screen says. */
  | { do: 'answerEstimate'; id: string; answer: NonNullable<Estimate['answer']>; day: Day; who: string; /** What the customer said. A change request needs it. */ said?: string; due?: Day | null }
  /** `line` is `answerLine` of the answer on the screen, so a second try never takes back a newer one. */
  | { do: 'undoAnswer'; id: string; line?: string | null }
  /** An owner opened an answer that came by link. */
  | { do: 'seeAnswer'; id: string }
  /** `was` as in `saveEstimate`. */
  | { do: 'saveDraft'; id: string; invoice: Pick<Invoice, Bill> & Partial<InvoiceDraft>; was?: (InvoiceDraft | null)[] }
  | { do: 'dropDraft'; id: string; was?: (InvoiceDraft | null)[] }
  /** As `sendEstimate`. `total` is what it asks for, after the deposits. `from` is the total of the saved draft before them. `seen` is `moneyOf` on the screen, so two owners never bill the same work twice. */
  | { do: 'sendInvoice'; id: string; invoice: InvoiceDraft; day: Day; due: Day; total: number; from: number | null; seen: { asked: number; toAsk: number }; was?: (InvoiceDraft | null)[] }
  | { do: 'voidInvoice'; id: string }
  /** `again: false` asks about an equal one of that day, and true says that it is another one. */
  | { do: 'addPayment'; id: string; payment: Omit<Payment, 'id'>; again?: boolean }
  | { do: 'removePayment'; id: string }
  /** Money given back, of an invoice that asks for nothing more. It never passes what the invoice received. */
  | { do: 'addRefund'; id: string; refund: Omit<Refund, 'id'> }
  | { do: 'removeRefund'; id: string }
  /** A new address for a finished paper, of an estimate or of an invoice. The one before stops. */
  | { do: 'makeLink'; id: string; estimate?: string; invoice?: string }
  /** The id is the one of the link. */
  | { do: 'markShared'; id: string }
  | { do: 'stopLink'; id: string }
  | { do: 'savePerson'; id: string; person: Changed<PersonFields>['set']; from?: Changed<PersonFields>['from'] }
  | { do: 'savePlace'; id: string; place: Changed<PlaceFields>['set']; from?: Changed<PlaceFields>['from'] }
  | ({ do: 'saveSettings'; from?: Changed<SettingsFields>['from'] } & Changed<SettingsFields>['set'])
  | { do: 'editFile'; id: string; set: Partial<Pick<File, 'name' | 'folder' | 'private'>> }
  // The crew may send these too, for the jobs they are on.
  /** Only an Undo sends `from`, the place where its move left the job. When it is somewhere else, somebody moved it later. */
  | { do: 'moveOrder'; id: string; to: Goal; day: Day; from?: Goal }
  /** Null when the work goes on. `from` as in `setDue`. */
  | { do: 'setHold'; id: string; hold: Hold | null; from?: (Hold | null)[] }
  | { do: 'setTask'; id: string; done: boolean }
  /** `finished` sends the job to be checked. `photos` are the ids of the ones that come after the words, which may be empty then. `from` is null for a first report, which never writes over another one, and the words before for a correction. */
  | { do: 'reportVisit'; id: string; job: string; day: Day; people: string[]; report: string; tasks: string[]; finished?: boolean; photos?: string[]; from?: string | null }
  /** This person opened a visit that had changed. */
  | { do: 'seeVisit'; id: string }
  | { do: 'comment'; id: string; job: string; text: string; private: boolean }
  /** Somebody who runs the work read these comments of the crew in this job. Without `notes` it is a page from before this, and counts all of them. */
  | { do: 'seeComments'; id: string; notes?: string[] }
  | { do: 'removeComment'; id: string }
  | { do: 'removeFile'; id: string }
  /** Every phone of this person needs a new link. It changes nothing here: the server ends the sessions (server/sessions.ts). Their own, and for an owner those of anybody in the company. */
  | { do: 'signOutPhones'; id: string }
/** Where a card can be moved. Only an approval, or the owner, takes a job out of `quote`. */
export type Goal = Exclude<Phase, 'quote' | 'cancelled'>

export const CREW_ACTIONS: Action['do'][] = ['moveOrder', 'setHold', 'setTask', 'reportVisit', 'seeVisit', 'comment', 'removeComment', 'removeFile', 'signOutPhones']
/** What a manager may do, for every job. Nothing about money, people, settings, starting without an approval or cancelling. */
export const MANAGER_ACTIONS: Action['do'][] = [...CREW_ACTIONS, 'addOrder', 'editOrder', 'setDue', 'addTask', 'editTask', 'removeTask', 'saveTodo', 'planVisit', 'removeVisit', 'savePlace', 'seeComments']
export const may = (me: Pick<Person, 'role'>, what: Action['do']) => me.role === 'owner' || (me.role === 'manager' ? MANAGER_ACTIONS : CREW_ACTIONS).includes(what)

const no = (problem: Problem): Result => ({ ok: false, problem })

type Row = { id: string }
const put = <T extends Row>(rows: T[], row: T) => (rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? row : r)) : [...rows, row])
const drop = <T extends Row>(rows: T[], id: string) => rows.filter((r) => r.id !== id)
const find = <T extends Row>(rows: T[], id: string) => rows.find((r) => r.id === id)
/** Of a job that is not on hold. */
const FREE = { hold: '', holdWhy: null, holdCheck: null }
/** What a draft says, always in the same order, so two of them compare. */
export const estimateDraft = ({ job, what, amount, taxRate, until, deposit, replaces }: EstimateDraft): EstimateDraft => ({ job, what, amount, taxRate, until, deposit, replaces: replaces && [...replaces].sort() })
export const invoiceDraft = ({ job, kind, what, amount, taxRate }: InvoiceDraft): InvoiceDraft => ({ job, kind, what, amount, taxRate })
/** Somebody else saved, deleted or finished this draft: what is there now is nothing that the form showed or sent. Without `was` it is a page from before it. */
const strange = <T,>(now: T | undefined, was: (T | null)[] | undefined, plain: (d: T) => T) => !!was && !was.some((d) => JSON.stringify(d && plain(d)) === JSON.stringify(now ? plain(now) : null))
/** Only the fields that came. */
const given = <T extends object>(set: T) => Object.fromEntries(Object.entries(set).filter(([, v]) => v !== undefined)) as { [K in keyof T]: Exclude<T[K], undefined> }
/** 128 random bits. */
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
/** Who joins a crew and who leaves it. */
export interface CrewChange { add: string[]; remove: string[] }
/** From the crew that a form showed to the one that it has now. `sent` as in `changes`. Null when nobody joins or leaves. */
export function crewChange(shown: string[], now: string[], sent: CrewChange[] = []): CrewChange | null {
  const change = { add: now.filter((id) => !shown.includes(id) || sent.some((s) => s.remove.includes(id))), remove: [...new Set([...shown, ...sent.flatMap((s) => s.add)])].filter((id) => !now.includes(id)) }
  if (!change.add.length && !change.remove.length) return null
  sent.push(change)
  return change
}
export const crewWith = (now: string[], { add, remove }: CrewChange) => [...now.filter((id) => !remove.includes(id)), ...add.filter((id) => !now.includes(id))]

/** What a form sends: the fields that are not as it opened, and the ones that it sent before, because an answer can get lost. `opened` is missing for something new. `sent` is the list of this form, and grows here. Null when there is nothing to send. */
export function changes<T extends object>(opened: T | undefined, sent: Partial<T>[], now: T): Required<Changed<T>> | null {
  const keys = (Object.keys(now) as (keyof T)[]).filter((k) => !opened || now[k] !== opened[k] || sent.some((s) => k in s))
  if (!keys.length) return null
  const only = (row: Partial<T>) => Object.fromEntries(keys.filter((k) => k in row).map((k) => [k, row[k]])) as Partial<T>
  const set = only(now)
  if (!sent.some((s) => JSON.stringify(s) === JSON.stringify(set))) sent.push(set)
  return { set, from: [...(opened ? [only(opened)] : []), ...sent.map(only)] }
}
/** Those fields over what is saved now, or null when somebody else changed one of them. */
function merged<T extends object>(now: T, set: Partial<T>, from?: Partial<T>[]): T | null {
  const next = given(set) as Partial<T>
  return from && (Object.keys(next) as (keyof T)[]).some((k) => now[k] !== next[k] && !from.some((f) => k in f && f[k] === now[k])) ? null : { ...now, ...next }
}
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

const asPlanned = (a: Planned, v: Visit) => a.day === v.day && a.time === v.time && a.plan === v.plan && (a.minutes === undefined || a.minutes === v.minutes)

/** Who goes to the visits of a job that are still to come, once its crew changes. An owner or somebody else from outside the crew always stays on theirs. */
export function visitsAfter(visits: Visit[], o: Pick<Order, 'id' | 'crew'>, crew: string[], today: Day): Visit[] {
  const added = crew.filter((id) => !o.crew.includes(id))
  return visits.map((v) => {
    if (v.job !== o.id || v.report !== null || v.day < today) return v
    const others = v.people.filter((id) => !o.crew.includes(id)), went = o.crew.filter((id) => v.people.includes(id)), stay = went.filter((id) => crew.includes(id))
    // All of the crew was going, or nobody at all: the new crew goes.
    const all = went.length ? went.length === o.crew.length : !v.people.length
    if (!all && stay.length === went.length) return v
    return { ...v, people: [...new Set([...others, ...(all ? crew : stay.length ? stay : added.length ? added : crew)])] }
  })
}

/** `line` is the id for the history line of an answer that came by link. It never comes from an action. */
export function act(s: State, me: Person, a: Action, now: Now, line?: { id: string }): Result {
  const { today } = now
  if (!may(me, a.do)) return no('notAllowed')
  const yes = (change: Partial<State>): Result => ({ ok: true, state: { ...s, ...change } })
  const zone = zoneOf(s)
  const mine = (o: Order) => runs(me) || (o.crew.includes(me.id) && o.stage !== 'cancelled')
  const known = (ids: string[]) => ids.every((id) => find(s.people, id))
  const taken = ({ id, place, number }: Pick<Order, 'id' | 'place' | 'number'>) => !!number.trim() && s.orders.some((o) => o.id !== id && o.place === place && same(o.number, number))
  /** The customer, and the address too when another one has the same name. */
  const placeOf = (o: Order) => { const p = find(s.places, o.place)!; return s.places.some((x) => x.id !== p.id && same(x.name, p.name)) ? [p.name, p.address, p.town].filter(Boolean).join(', ') : p.name }
  const ownsTodo = (t: Task) => me.role === 'owner' || t.by === me.id
  /** Whoever was going and did not make the change has to learn of it. Each one keeps the last thing they knew, and nothing when it is back as it was. */
  const changed = (old: Visit, next: Visit, from: string, to: string): Visit['was'] =>
    Object.fromEntries([...new Set([...old.people, ...Object.keys(old.was)])].flatMap((id): [string, Was][] => {
      if (id === me.id || next.day < today) return []
      const { off: _, ...knows } = old.was[id] ?? { day: old.day, time: old.time, place: null }, place = knows.place ?? from
      const was = { ...knows, place: place === to ? null : place }
      if (!next.people.includes(id)) return [[id, { ...was, off: true }]]
      return was.day === next.day && was.time === next.time && !was.place ? [] : [[id, was]]
    }))
  /** Saves the change and writes in the history where the card went, if it went anywhere. */
  const moved = (o: Order, change: Partial<State>): Result => {
    const state = { ...s, ...change }
    const from = phaseOf(o), to = phaseOf(find(state.orders, o.id)!)
    return { ok: true, state: from === to ? state : note(state, me, now, o.id, { code: 'moved', from, to }) }
  }
  const move = (o: Order, set: Partial<Order>) => moved(o, { orders: put(s.orders, { ...o, ...set }) })

  /** The first sign of work moves the card out of `todo` by itself. */
  const begin = (state: State, o: Order, day: Day): Result => {
    if (o.begun) return { ok: true, state }
    const next = { ...o, begun: day }
    const begun = { ...state, orders: put(state.orders, next) }
    return { ok: true, state: phaseOf(o) === 'todo' ? note(begun, me, now, o.id, { code: 'moved', from: 'todo', to: phaseOf(next) }) : begun }
  }

  /** The customer of a cancelled job has nothing to answer. */
  const withdrawn = (id: string) => s.estimates.map((e) => (e.job === id && e.sent && !e.answer ? { ...e, answer: 'withdrawn' as const, answered: today } : e))
  /** There is something to bill again, whatever the owner said before. */
  const unsettle = (id: string) => s.orders.map((o) => (o.id === id && o.settled ? { ...o, settled: null } : o))

  /** The link of a paper that was just finished. */
  const linkTo = (links: Link[], id: string, paper: { estimate: string | null; invoice: string | null }): Link[] => [...links, { id: find(links, id) ? crypto.randomUUID() : id, key: newKey(), ...paper, shared: null, opened: null, off: false }]
  const linkOf = (id: string) => find(s.links, id)

  switch (a.do) {
    case 'addOrder': {
      const old = find(s.orders, a.id)
      // The same id again, after a lost answer. The last words count, unless somebody already did more with the job.
      const lines = s.notes.filter((n) => n.job === a.id), mineOnly = lines.length > 0 && lines.every((n) => n.by === me.id && (n.data?.code === 'created' || n.data?.code === 'crew'))
      if (old && (!mineOnly || s.estimates.some((e) => e.job === a.id))) return yes({})
      // The price limit and the private note belong to the owners.
      if (me.role !== 'owner' && (a.order.limit !== null || a.order.note)) return no('notAllowed')
      if (!find(s.places, a.order.place) || !known(a.order.crew)) return no('missing')
      if (taken({ ...a.order, id: a.id })) return no('sameNumber')
      if (a.order.due && a.order.due < a.order.issued) return no('beforeOrder')
      const tasks = a.tasks.map((t, position) => ({ ...t, job: a.id, position, done: null, doneBy: null, who: null, due: null, by: null }))
      const order: Order = { ...a.order, id: a.id, crew: orAlone(s, a.order.crew), first: a.order.due, started: null, begun: null, stage: 'open', closed: null, ...FREE, settled: null }
      if (old) return yes({ orders: put(s.orders, me.role === 'owner' ? order : { ...order, limit: old.limit, note: old.note }), tasks: [...s.tasks.filter((t) => t.job !== a.id), ...tasks] })
      return { ok: true, state: note({ ...s, orders: [...s.orders, order], tasks: [...s.tasks, ...tasks] }, me, now, a.id, { code: 'created' }) }
    }
    case 'editOrder': {
      const o = find(s.orders, a.id)
      if (!o) return no('gone')
      if (me.role !== 'owner' && ('limit' in a.set || 'note' in a.set)) return no('notAllowed')
      if (a.set.place !== undefined && !find(s.places, a.set.place)) return no('missing')
      if (a.set.crew && !known(a.set.crew)) return no('missing')
      if (a.crew && !known(a.crew.add)) return no('missing')
      const words = merged<Order>(o, a.set, a.from)
      if (!words) return no('changed')
      const next = a.crew ? { ...words, crew: crewWith(o.crew, a.crew) } : words
      if ((a.set.number !== undefined || a.set.place !== undefined) && taken(next)) return no('sameNumber')
      if (a.set.issued !== undefined && o.due && o.due < a.set.issued) return no('beforeOrder')
      const { crew } = next
      const added = crew.filter((id) => !o.crew.includes(id)), removed = o.crew.filter((id) => !crew.includes(id))
      const state = { ...s, orders: put(s.orders, next) }
      // The visits that are still to come follow the crew, and go to the new place. Whoever left the job no longer receives it, so nothing waits to be seen by them.
      const from = placeOf(o), to = placeOf(next), after = visitsAfter(s.visits, o, crew, today)
      state.visits = s.visits.map((old, i) => {
        if (old.job !== o.id || old.report !== null || old.day < today) return old
        const v = after[i]
        if (v === old && from === to && !removed.some((id) => old.was[id])) return old
        const was = changed(old, v, from, to), mine = old.was[me.id]
        // Changing only the crew does not show this person what they had not seen yet.
        if (from === to && mine && !mine.off) was[me.id] = mine
        return { ...v, was: Object.fromEntries(Object.entries(was).filter(([id]) => !removed.includes(id))) }
      })
      if (!added.length && !removed.length) return { ok: true, state }
      // Somebody who left the job no longer has a task waiting in it.
      state.tasks = s.tasks.map((t) => (t.job === a.id && !t.done && t.who && removed.includes(t.who) ? { ...t, who: null } : t))
      return { ok: true, state: note(state, me, now, a.id, { code: 'crew', added, removed }) }
    }
    case 'setDue': {
      const o = find(s.orders, a.id)
      if (!o) return no('gone')
      if (a.due === o.due) return yes({})
      if (!isOpen(o)) return no('locked')
      if (a.from && !a.from.includes(o.due)) return no('changed')
      const back = undoes(s, zone, o, a.due, me.id, today)
      if (!back && a.due && a.due < today) return no('past')
      if (!back && a.due && a.due < o.issued) return no('beforeOrder')
      const asked = !back && asksWhy(s, zone, o, a.due, today)
      if (asked && !a.why) return no('reason')
      const state = { ...s, orders: put(s.orders, { ...o, due: a.due, first: firstAfter(s, zone, o, a.due, today) }) }
      return { ok: true, state: back ? { ...state, notes: drop(s.notes, back) } : note(state, me, now, a.id, { code: 'due', from: o.due, to: a.due, why: asked ? a.why : null }) }
    }
    case 'startOrder': {
      const o = find(s.orders, a.id)
      if (!o) return no('gone')
      if (a.day > today) return no('future')
      return waiting(o) ? move(o, { started: a.day }) : yes({})
    }
    case 'holdOrder': {
      const o = find(s.orders, a.id)
      if (!o) return no('gone')
      if (waiting(o)) return yes({})
      // Only before anybody works on it, and not against an approval already given.
      if (phaseOf(o) !== 'todo' || s.estimates.some((e) => e.job === a.id && e.answer === 'approved')) return no('locked')
      // Nobody works on it while it waits, so there is nothing to hold.
      return move(o, { quote: true, started: null, ...FREE })
    }
    case 'moveOrder': {
      const o = find(s.orders, a.id)
      if (!o || !mine(o)) return no('gone')
      const from = phaseOf(o)
      if (a.from && from !== a.from) return no('changed')
      if (from === a.to) return yes({})
      if (!runs(me) && a.to === 'done') return no('notAllowed')
      if (!runs(me) && from === 'done') return no('locked')
      // Only an owner cancels, so only an owner takes it back.
      if (me.role !== 'owner' && from === 'cancelled') return no('notAllowed')
      if (a.day > today) return no('future')
      const back = from === 'cancelled'
      // A cancelled job without its approval goes back to wait for it.
      if (waiting({ ...o, stage: 'open' }) && !(back && a.to === 'todo')) return no('waiting')
      if (back && a.to !== 'todo' && a.to !== 'working') return no('locked')
      const begun = a.to === 'todo' ? null : o.begun ?? a.day
      if (a.to === 'done') return move(o, { stage: 'done', begun, closed: a.day, ...FREE })
      return move(o, { stage: a.to === 'review' ? 'review' : 'open', begun, closed: null, settled: null })
    }
    case 'setHold': {
      const o = find(s.orders, a.id)
      if (!o || !mine(o)) return no('gone')
      const next = a.hold ? { hold: a.hold.note, holdWhy: a.hold.why, holdCheck: a.hold.check } : FREE
      if (next.hold === o.hold && next.holdWhy === o.holdWhy && next.holdCheck === o.holdCheck) return yes({})
      if (!isOpen(o)) return no('locked')
      if (a.from && !a.from.some((h) => (h ? held(o) && h.why === o.holdWhy && h.note === o.hold && h.check === o.holdCheck : !held(o)))) return no('changed')
      if (a.hold && waiting(o)) return no('waiting')
      if (a.hold && !mayCheck(s, o, a.hold.check, today)) return no('checkDay')
      return { ok: true, state: note({ ...s, orders: put(s.orders, { ...o, ...next }) }, me, now, a.id, { code: 'hold', hold: next.hold, why: next.holdWhy, check: next.holdCheck }) }
    }
    case 'cancelOrder': {
      const o = find(s.orders, a.id)
      if (!o) return no('gone')
      if (o.stage === 'cancelled') return yes({})
      // Money already asked for has to be settled or voided first.
      if (s.invoices.some((i) => i.job === a.id && i.sent && !i.void)) return no('locked')
      return moved(o, {
        orders: put(s.orders, { ...o, stage: 'cancelled', closed: today }),
        estimates: withdrawn(o.id),
      })
    }
    case 'closeOrder': {
      const o = find(s.orders, a.id)
      if (!o) return no('gone')
      const money = moneyOf(s, o), { closes, voids } = closingOf(s, o.id), stops = [...closes, ...voids], ended = o.stage === 'cancelled', { stage = o.stage, estimate } = a.seen
      if (!stops.length && (ended || o.settled)) return yes({})
      if (a.seen.paid !== money.paid || a.seen.owed !== money.owed || (a.seen.returned ?? money.returned) !== money.returned) return no('total')
      // Somebody else finished the job, made another invoice or sent an estimate, so it would do something else than what the screen said.
      const other = (rows: Invoice[], seen: string[] | undefined) => !!seen && (rows.length !== seen.length || rows.some((i) => !seen.includes(i.id)))
      if ((stage === 'done' || stage === 'cancelled' || ended || o.stage === 'done') && stage !== o.stage) return no('changed')
      if (other(closes, a.seen.closes) || other(voids, a.seen.voids) || (estimate !== undefined && o.stage !== 'done' && estimate !== (pendingOf(s, o.id, today)?.id ?? null))) return no('changed')
      let state: State = { ...s, invoices: s.invoices.map((i) => (stops.includes(i) ? { ...i, void: true, closed: paidOf(s.payments, i.id) > 0 ? today : null } : i)) }
      for (const i of stops) {
        const paid = paidOf(s.payments, i.id)
        state = note(state, me, now, o.id, paid > 0 ? { code: 'closed', number: i.number!, paid, left: balanceOf(s.payments, i) } : { code: 'invoice', number: i.number!, total: totalOf(i), void: true })
      }
      if (ended) return { ok: true, state }
      // A finished job stays finished, and nothing is left to bill.
      if (o.stage === 'done') return { ok: true, state: { ...state, orders: put(s.orders, { ...o, settled: today }) } }
      return moved(o, { ...state, orders: put(s.orders, { ...o, stage: 'cancelled', closed: today }), estimates: withdrawn(o.id) })
    }
    case 'settleOrder': {
      const o = find(s.orders, a.id)
      if (!o) return no('gone')
      if (a.settled === !!o.settled) return yes({})
      if (o.stage !== 'done') return no('locked')
      // Otherwise the customer paid for work that no invoice names, unless the job closed with what was paid.
      if (a.settled && !closedOf(s, o.id).length && openDeposits(s, o.id).length && !liveOf(s, o.id, 'work').length) return no('depositOpen')
      return yes({ orders: put(s.orders, { ...o, settled: a.settled ? today : null }) })
    }
    case 'addTask': {
      if (!find(s.orders, a.job)) return no('gone')
      const old = find(s.tasks, a.id)
      // The same id again, after a lost answer. Its words may have changed meanwhile.
      if (old) return old.job === a.job ? yes(old.what === a.what ? {} : { tasks: put(s.tasks, { ...old, what: a.what }) }) : no('gone')
      const last = Math.max(-1, ...s.tasks.filter((t) => t.job === a.job).map((t) => t.position))
      return yes({ tasks: [...s.tasks, { id: a.id, job: a.job, position: last + 1, what: a.what, done: null, doneBy: null, who: null, due: null, by: null }] })
    }
    case 'editTask': {
      const t = find(s.tasks, a.id)
      if (!t?.job) return no('gone')
      if (a.set.who && a.set.who !== t.who && !find(s.orders, t.job)!.crew.includes(a.set.who)) return no('missing')
      return yes({ tasks: put(s.tasks, { ...t, ...a.set }) })
    }
    case 'removeTask': {
      const t = find(s.tasks, a.id)
      if (!t) return yes({})
      if (!t.job && !seesTask(s, me, t)) return no('gone')
      if (a.from && (t.done || !a.from.some((x) => x.what === t.what && x.who === t.who && x.due === t.due))) return no('changed')
      return t.job || ownsTodo(t) ? yes({ tasks: drop(s.tasks, a.id) }) : no('notAllowed')
    }
    case 'saveTodo': {
      const old = find(s.tasks, a.id)
      if (old && (old.job || !seesTask(s, me, old))) return no('gone')
      if (old && !ownsTodo(old)) return no('notAllowed')
      const now = old && { what: old.what, who: old.who, due: old.due }, equal = (t: Todo) => now?.what === t.what && now.who === t.who && now.due === t.due
      if (now && equal(a.todo)) return yes({})
      if (now && a.from && !a.from.some(equal)) return no('changed')
      // Somebody who left keeps what was theirs until another person takes it.
      if (a.todo.who !== old?.who && !find(s.people, a.todo.who)?.active) return no('missing')
      return yes({ tasks: put(s.tasks, { id: a.id, job: null, position: 0, done: null, doneBy: null, by: me.id, ...old, ...a.todo }) })
    }
    case 'planVisit': {
      const o = find(s.orders, a.visit.job), old = find(s.visits, a.id)
      if (!o) return no('gone')
      const people = orAlone(s, a.visit.people ?? old?.people ?? o.crew)
      if (!known(people)) return no('missing')
      if (old && old.report !== null) return no('locked')
      if (old && a.from && ![a.visit, ...a.from].some((v) => asPlanned(v, old))) return no('changed')
      const added = joining(s, o, people)
      const visit: Visit = { ...a.visit, people, id: a.id, report: null, by: null, was: {}, minutes: a.visit.time ? a.visit.minutes === undefined ? old?.minutes ?? null : a.visit.minutes : null, coming: [] }
      if (old) visit.was = changed(old, visit, placeOf(find(s.orders, old.job)!), placeOf(o))
      const saved = { ...s, visits: put(s.visits, visit) }
      const off = old && old.job === o.id && visit.day >= today ? old.people.filter((id) => !people.includes(id)) : []
      const state = off.length ? note(saved, me, now, o.id, { code: 'off', visit: a.id, day: visit.day, people: off }) : saved
      // Whoever goes has to see the job, or the visit is missed.
      return { ok: true, state: added.length ? note({ ...state, orders: put(s.orders, { ...o, crew: [...o.crew, ...added] }) }, me, now, o.id, { code: 'crew', added, removed: [] }) : state }
    }
    case 'removeVisit': {
      // A report is history. Only an owner deletes it.
      const v = find(s.visits, a.id)
      if (me.role !== 'owner' && v && v.report !== null) return no('notAllowed')
      if (v && a.from && (v.report !== null || !a.from.some((x) => asPlanned(x, v)))) return no('changed')
      return yes({ visits: drop(s.visits, a.id), photos: s.photos.filter((p) => p.visit !== a.id) })
    }

    case 'setTask': {
      const t = find(s.tasks, a.id)
      if (t && !t.job) {
        if (!seesTask(s, me, t)) return no('gone')
        return yes(a.done === !!t.done ? {} : { tasks: put(s.tasks, { ...t, done: a.done ? today : null, doneBy: a.done ? me.id : null }) })
      }
      const o = t && find(s.orders, t.job!)
      if (!t || !o || !mine(o)) return no('gone')
      if (!runs(me) && o.stage === 'done') return no('locked')
      if (waiting(o)) return no('waiting')
      if (a.done === !!t.done) return yes({})
      const state = note({ ...s, tasks: put(s.tasks, { ...t, done: a.done ? today : null, doneBy: a.done ? me.id : null }) }, me, now, o.id, { code: 'task', what: t.what, done: a.done })
      return a.done ? begin(state, o, today) : { ok: true, state }
    }
    case 'reportVisit': {
      const o = find(s.orders, a.job), old = find(s.visits, a.id), written = old && old.report !== null
      if (o && old && old.job !== a.job) return no('gone')
      if (o && a.from === null) {
        // It arrived before, and its answer was lost. Whatever somebody did with it since then stays.
        if ((written && old.by === me.id) || s.notes.some((n) => n.job === o.id && n.by === me.id && n.data?.code === 'visit' && n.data.visit === a.id)) return yes({})
      }
      if (!o || !mine(o)) return no('gone')
      // Both reports matter, so the second one never takes the place of the first.
      if (a.from === null && written) return no('changed')
      // The crew can still send the first report of a day before the job was closed. It may arrive late.
      if (!runs(me) && o.stage === 'done' && (a.from !== null || a.day > o.closed!)) return no('locked')
      if (a.day > today) return no('future')
      // Before the approval a visit is only to look at the job.
      if (waiting(o) && a.tasks.length) return no('waiting')
      // A report belongs to whoever wrote it. The owner can correct any.
      if (me.role !== 'owner' && old?.by && old.by !== me.id) return no('notAllowed')
      if (typeof a.from === 'string') {
        if (!old) return no('gone')
        if (old.report !== a.report && old.report !== a.from) return no('changed')
      }
      const photos = a.photos ?? [], saved = s.photos.filter((p) => p.visit === a.id)
      // Whoever wrote the report says which photos are on their way, so one that they took out is not waited for. A correction by somebody else keeps that list.
      const coming = [...new Set(a.photos && (!old?.by || old.by === me.id) ? photos : [...(old?.coming ?? []), ...photos])].filter((id) => !find(s.photos, id))
      if (photos.length > MAX.photos || (!a.report && !photos.length && !saved.length && !coming.length)) return no('missing')
      // Anybody of the company, because somebody who went can be off the crew by the time that this is saved.
      if (!a.people.length || !a.people.every((id) => find(s.people, id))) return no('missing')
      const visit: Visit = { id: a.id, job: a.job, day: a.day, time: old?.time ?? null, plan: old?.plan ?? '', people: a.people, report: a.report, by: old?.by ?? me.id, was: {}, minutes: old?.minutes ?? null, coming }
      const doneBy = a.people.includes(me.id) ? me.id : a.people[0]
      const finished = s.tasks.filter((t) => t.job === a.job && a.tasks.includes(t.id) && !t.done)
      let state: State = { ...s, visits: put(s.visits, visit), tasks: s.tasks.map((t) => (finished.includes(t) ? { ...t, done: a.day, doneBy } : t)) }
      const first = !written
      // Correcting the words of a report is not news.
      if (first) state = note(state, me, now, a.job, { code: 'visit', visit: a.id, day: a.day, tasks: finished.map((t) => t.what) })
      else for (const t of finished) state = note(state, me, now, a.job, { code: 'task', what: t.what, done: true })
      // A visit before the approval was only to look, even on the same day and even if somebody corrects its words later.
      const begun = !waiting(o) && (finished.length || (first && a.day >= (o.started ?? ''))) ? begin(state, o, a.day) : yes(state)
      return begun.ok && a.finished && o.stage === 'open' && !waiting(o) ? act(begun.state, me, { do: 'moveOrder', id: o.id, to: 'review', day: a.day }, now) : begun
    }
    case 'seeVisit': {
      const v = find(s.visits, a.id), o = v && find(s.orders, v.job)
      if (!v || !o || !mine(o)) return no('gone')
      if (!v.was[me.id]) return yes({})
      const { [me.id]: _, ...was } = v.was
      return yes({ visits: put(s.visits, { ...v, was }) })
    }
    case 'comment': {
      const o = find(s.orders, a.job)
      if (!o || !mine(o)) return no('gone')
      if (me.role !== 'owner' && a.private) return no('notAllowed')
      const old = find(s.notes, a.id)
      if (old && (old.kind !== 'comment' || old.job !== a.job || old.by !== me.id)) return no('gone')
      // The same id again, after a lost answer. The last words are the ones that count.
      if (old) return yes(old.text === a.text && old.private === a.private ? {} : { notes: put(s.notes, { ...old, text: a.text, private: a.private, unseen: me.role === 'crew' }) })
      const row: Note = { id: a.id, job: a.job, by: me.id, at: now.at, kind: 'comment', text: a.text, data: null, private: a.private, unseen: me.role === 'crew' }
      return yes({ notes: [...s.notes, row] })
    }
    case 'seeComments': {
      const read = (n: Note) => n.unseen && n.job === a.id && (!a.notes || a.notes.includes(n.id))
      return yes(s.notes.some(read) ? { notes: s.notes.map((n) => (read(n) ? { ...n, unseen: false } : n)) } : {})
    }
    case 'removeComment': {
      const n = find(s.notes, a.id)
      if (!n) return yes({})
      if (n.kind !== 'comment' || !mine(find(s.orders, n.job)!) || (me.role !== 'owner' && forOwner(n))) return no('gone')
      return me.role === 'owner' || n.by === me.id ? yes({ notes: drop(s.notes, a.id) }) : no('notAllowed')
    }
    case 'editFile': {
      const f = find(s.files, a.id)
      if (!f) return no('gone')
      const { name = f.name, folder = f.folder } = a.set
      // Into a folder that is private by itself, a file goes in private, unless the owner says otherwise.
      const hidden = a.set.private ?? (f.private || (folder !== f.folder && privateByDefault(folder)))
      // The type never changes, so the end of the name does not either.
      const called = typeOf(name) === f.type ? name : name + f.name.slice(f.name.lastIndexOf('.'))
      return yes({
        files: put(s.files, { ...f, name: called, folder, private: hidden }),
        // Its line in the history says the same name to the same people. An old name can have what only the owners should read.
        notes: hidden === f.private && called === f.name ? s.notes : s.notes.map((n) => (n.data?.code === 'file' && n.data.file === f.id ? { ...n, private: hidden, data: { ...n.data, name: called } } : n)),
      })
    }
    case 'removeFile': {
      const f = find(s.files, a.id)
      if (!f) return yes({})
      if (me.role !== 'owner') {
        const o = f.job ? find(s.orders, f.job) : undefined
        if (!o || !mine(o) || f.private) return no('gone')
        if (f.by !== me.id) return no('notAllowed')
        if (!runs(me) && o.stage === 'done') return no('locked')
      }
      const state = { ...s, files: drop(s.files, a.id) }
      return { ok: true, state: f.job && f.ready ? note(state, me, now, f.job, { code: 'file', file: f.id, name: f.name, folder: f.folder, removed: true }, f.private) : state }
    }

    case 'saveEstimate': {
      const o = find(s.orders, a.estimate.job), old = find(s.estimates, a.id)
      if (!o) return no('gone')
      if (o.stage === 'cancelled' || old?.sent) return no('locked')
      const { until = null, deposit = null, replaces = null } = old ?? {}
      const next: Estimate = { until, deposit, replaces, ...given(a.estimate), id: a.id, number: null, sent: null, answer: null, answered: null, who: '', said: '', linkAt: null, unseen: false, paper: null }
      // What is saved is already what came: the same request again, or somebody else wrote the same.
      if (strange(old, a.was && [...a.was, next], estimateDraft)) return no('changed')
      if (next.deposit !== null && next.deposit > totalOf(next)) return no('highDeposit')
      return yes({ estimates: put(s.estimates, next) })
    }
    case 'dropEstimate': {
      const old = find(s.estimates, a.id)
      if (!old) return yes({})
      return old.sent ? no('locked') : strange(old, a.was, estimateDraft) ? no('changed') : yes({ estimates: drop(s.estimates, a.id) })
    }
    case 'sendEstimate': {
      const old = find(s.estimates, a.id), e = a.estimate
      // The same request again. When somebody else finished it with other words, this one was not saved.
      if (old?.sent) return totalOf(old) !== a.total ? no('total') : strange(old, [{ ...e, until: e.until ?? addDays(a.day, 30), replaces: old.replaces }], estimateDraft) ? no('changed') : yes({})
      const o = find(s.orders, e.job)
      if (!o) return no('gone')
      if (o.stage === 'cancelled') return no('locked')
      if (a.day > today) return no('future')
      if (e.amount <= 0 || !e.what) return no('missing')
      if (strange(old, a.was, estimateDraft)) return no('changed')
      // Somebody else saved this draft in the meantime, or it counted something different.
      if (a.from !== (old ? totalOf(old) : null) || a.total !== totalOf({ amount: e.amount, taxRate: e.taxRate })) return no('total')
      const last = finishedOf(s, o.id).at(-1), approved = approvedNow(s, o.id)
      // The numbers go up with the dates, also around New Year.
      if ((last && a.day < last.sent!) || (e.until && e.until < a.day)) return no('badDates')
      if (approved.length && (!e.replaces || (e.replaces.length > 0 && !(e.replaces.length === approved.length && approved.every((x) => e.replaces!.includes(x.id)))))) return no('choose')
      if (e.deposit !== null && e.deposit > a.total) return no('highDeposit')
      const number = nextNumber(s.estimates, a.day, 'E', s.rest), replaces = approved.length ? e.replaces! : []
      const row: Estimate = { ...e, id: a.id, number, sent: a.day, until: e.until ?? addDays(a.day, 30), replaces, answer: null, answered: null, who: '', said: '', linkAt: null, unseen: false, paper: freeze(s, { ...e, replaces }) }
      // It takes the place of the one that waits, which is saved first: the database has one waiting estimate for each job. So the new one goes at the end.
      const estimates = [...drop(s.estimates, a.id).map((x) => (x.job === o.id && x.sent && !x.answer ? { ...x, answer: 'withdrawn' as const, answered: a.day } : x)), row]
      return { ok: true, state: note({ ...s, estimates, links: linkTo(s.links, a.id, { estimate: a.id, invoice: null }) }, me, now, o.id, { code: 'estimate', number, total: a.total }) }
    }
    case 'answerEstimate': {
      const e = find(s.estimates, a.id)
      if (!e?.sent) return no('gone')
      if (e.answer) return e.answer === a.answer ? yes({}) : no('locked')
      if (estimateState(s.estimates, e, today) === 'replaced') return no('locked')
      if (a.day > today) return no('future')
      if (a.day < e.sent) return no('early')
      const said = a.said ?? '', byLink = !me.id
      if (a.answer === 'changes' && !said) return no('missing')
      const o = find(s.orders, e.job)!
      const answered = note({ ...s, estimates: put(s.estimates, { ...e, answer: a.answer, answered: a.day, who: a.who, said, linkAt: byLink ? now.at : null, unseen: byLink }) }, me, now, e.job,
        { code: 'answer', number: e.number!, answer: a.answer, ...(byLink && a.who && { who: a.who }), ...(said && { said }), ...(byLink && { link: true as const }) }, true, line?.id)
      if (a.answer !== 'approved') return { ok: true, state: answered }
      // A finished job has no date to move, but there is more to bill.
      if (!isOpen(o)) return { ok: true, state: { ...answered, orders: unsettle(o.id) } }
      // The customer and the owner agree on the date now. One that nobody touched stays, even if it passed.
      const due = a.due === undefined ? o.due : a.due, moves = due !== o.due
      if (moves && due && due < today) return no('past')
      if (moves && due && due < o.issued) return no('beforeOrder')
      const state = moves ? note(answered, me, now, o.id, { code: 'due', from: o.due, to: due, why: null }) : answered
      return moved(o, { ...state, orders: put(s.orders, { ...o, due, first: waiting(o) ? due : o.first ?? due, ...(waiting(o) && { started: a.day }) }) })
    }
    case 'undoAnswer': {
      const e = find(s.estimates, a.id)
      if (!e?.sent) return no('gone')
      if (!e.answer) return yes({})
      if (a.line !== undefined && a.line !== answerLine(s, e)) return no('changed')
      const o = find(s.orders, e.job)!
      const others = s.estimates.filter((x) => x.job === e.job && x.id !== e.id)
      // A newer price took its place, or was made knowing this answer.
      if (o.stage === 'cancelled' || finishedOf(s, e.job).at(-1) !== e) return no('locked')
      const estimates = put(s.estimates, { ...e, answer: null, answered: null, who: '', said: '', linkAt: null, unseen: false })
      // The customer already has a deposit to pay that this price allowed.
      if (e.answer === 'approved' && sum(liveOf(s, e.job, 'deposit').map(totalOf)) > (priceOf({ estimates }, e.job) ?? 0)) return no('locked')
      // The date that came with this approval goes back too.
      const move = approvalMove(s, o, e), notes = note(s, me, now, e.job, { code: 'answer', number: e.number!, answer: null }).notes
      const was = move ? { ...o, due: move.from, first: move.from && o.first } : o
      const back = {
        estimates,
        orders: put(s.orders, was),
        notes: move ? drop(notes, move.line) : notes,
      }
      // This approval is what started the job, so without it the job waits again. Too late once somebody worked.
      if (e.answer !== 'approved' || !o.quote || o.started !== e.answered || others.some((x) => x.answer === 'approved')) return yes(back)
      return phaseOf(o) === 'todo' ? moved(o, { ...back, orders: put(s.orders, { ...was, ...(move && { first: move.from }), started: null, ...FREE }) }) : no('locked')
    }
    case 'seeAnswer': {
      const e = find(s.estimates, a.id)
      if (!e) return no('gone')
      return yes(e.unseen ? { estimates: put(s.estimates, { ...e, unseen: false }) } : {})
    }

    case 'saveDraft': {
      const o = find(s.orders, a.invoice.job)
      if (!o) return no('gone')
      if (o.stage === 'cancelled') return no('locked')
      const old = find(s.invoices, a.id)
      if (old && (old.sent || old.void)) return no('locked')
      const kind = a.invoice.kind ?? old?.kind ?? 'work', next: Invoice = { ...a.invoice, kind, taxRate: kind === 'deposit' ? null : a.invoice.taxRate, id: a.id, number: null, sent: null, due: null, void: false, closed: null, paper: null }
      if (strange(old, a.was && [...a.was, next], invoiceDraft)) return no('changed')
      return yes({ invoices: put(s.invoices, next), orders: unsettle(o.id) })
    }
    case 'dropDraft': {
      const old = find(s.invoices, a.id)
      if (!old) return yes({})
      return old.sent ? no('locked') : strange(old, a.was, invoiceDraft) ? no('changed') : yes({ invoices: drop(s.invoices, a.id) })
    }
    case 'sendInvoice': {
      const old = find(s.invoices, a.id), i = a.invoice.kind === 'deposit' ? { ...a.invoice, taxRate: null } : a.invoice
      if (old?.sent) return toPayOf(old) !== a.total ? no('total') : strange(old, [i], invoiceDraft) ? no('changed') : yes({})
      const o = find(s.orders, i.job)
      if (!o) return no('gone')
      if (o.stage === 'cancelled') return no('locked')
      if (a.day > today) return no('future')
      if (i.amount <= 0 || !i.what) return no('missing')
      if (strange(old, a.was, invoiceDraft)) return no('changed')
      const money = moneyOf(s, o)
      if (a.from !== (old ? totalOf(old) : null) || a.seen.asked !== money.asked || a.seen.toAsk !== money.toAsk || a.total !== draftToPay(s, i)) return no('total')
      if (a.due < a.day) return no('badDates')
      if (i.kind === 'deposit' && a.total > depositRoom(s, o)) return no('highDeposit')
      const number = nextNumber(s.invoices, a.day, '', s.rest), row: Invoice = { ...i, id: a.id, number, sent: a.day, due: a.due, void: false, closed: null, paper: freeze(s, i) }
      return { ok: true, state: note({ ...s, invoices: put(s.invoices, row), orders: unsettle(o.id), links: linkTo(s.links, a.id, { estimate: null, invoice: a.id }) }, me, now, o.id, { code: 'invoice', number, total: totalOf(row), void: false }) }
    }
    case 'voidInvoice': {
      const i = find(s.invoices, a.id)
      if (!i?.sent) return no('gone')
      if (i.void) return yes({})
      if (s.payments.some((p) => p.invoice === a.id)) return no('locked')
      if (usersOf(s, i).length) return no('credited')
      return { ok: true, state: note({
        ...s, invoices: put(s.invoices, { ...i, void: true }), orders: unsettle(i.job),
      }, me, now, i.job, { code: 'invoice', number: i.number!, total: totalOf(i), void: true }) }
    }
    case 'addPayment': {
      const old = find(s.payments, a.id), p = a.payment
      // The same id again, after a lost answer. To correct one, somebody removes it and records it with a new id.
      if (old) return old.invoice === p.invoice && old.day === p.day && old.amount === p.amount && old.how === p.how ? yes({}) : no('changed')
      // It arrived before and somebody removed it, so an old request does not bring it back.
      if (s.notes.some((n) => n.data?.code === 'payment' && n.data.payment === a.id)) return yes({})
      const i = find(s.invoices, p.invoice)
      // On a closed one, to correct what was written.
      if (!i?.sent || (i.void && !i.closed)) return no('gone')
      if (p.day > today) return no('future')
      if (a.again === false && s.payments.some((x) => x.day === p.day && x.amount === p.amount && find(s.invoices, x.invoice)!.job === i.job)) return no('again')
      if (p.amount > sum([toPayOf(i), -paidOf(s.payments, i.id)])) return no('tooMuch')
      return { ok: true, state: note({ ...s, payments: [...s.payments, { ...p, id: a.id }] }, me, now, i.job, { code: 'payment', number: i.number!, amount: p.amount, removed: false, payment: a.id }) }
    }
    case 'removePayment': {
      const p = find(s.payments, a.id)
      if (!p) return yes({})
      const i = find(s.invoices, p.invoice)!, payments = drop(s.payments, a.id)
      // Nobody gives back what never came in.
      if (paidOf(payments, i.id) < paidOf(s.refunds, i.id)) return no('refunded')
      // A later invoice subtracts what a closed one keeps. Without its own payments it can be voided and made again, so that comes first. With them it stays, and the job says that this is missing (gapsOf). A deposit asks for its money again by itself.
      const lost = i.closed ? sum([usedOf(s, i), -paidOf(payments, i.id), paidOf(s.refunds, i.id)]) : 0
      if (lost > 0 && usersOf(s, i).some((x) => !s.payments.some((y) => y.invoice === x.id))) return no('credited')
      if (lost > 0 && s.refunds.some((r) => r.invoice === i.id)) return no('refunded')
      // It would be owed again while it subtracts money that already went back, and that money would be missing from what they owe.
      if (!i.void && balanceOf(payments, i) > 0 && i.paper!.credits.some((c) => { const d = find(s.invoices, c.invoice)!, back = paidOf(s.refunds, d.id); return back > 0 && usedOf(s, d) > sum([paidOf(payments, d.id), -back]) })) return no('creditBack')
      return { ok: true, state: note({ ...s, payments, ...(lost > 0 && { orders: unsettle(i.job) }) }, me, now, i.job, { code: 'payment', number: i.number!, amount: p.amount, removed: true, payment: a.id }) }
    }

    case 'addRefund': {
      const old = find(s.refunds, a.id), r = a.refund
      // As a payment: the same id counts once, and one that somebody removed does not come back.
      if (old) return old.invoice === r.invoice && old.day === r.day && old.amount === r.amount && old.how === r.how ? yes({}) : no('changed')
      if (s.notes.some((n) => n.data?.code === 'refund' && n.data.refund === a.id)) return yes({})
      const i = find(s.invoices, r.invoice)
      if (!i?.sent) return no('gone')
      if (r.day > today) return no('future')
      // While they still owe a part, nobody can say if this lowers what they owe.
      if (balanceOf(s.payments, i) > 0) return no('stillOwed')
      const kept = sum([paidOf(s.payments, i.id), -paidOf(s.refunds, i.id)]), used = usedOf(s, i)
      if (r.amount > kept || used > kept + paidOf(s.refunds, i.id)) return no('overRefund')
      // The same when a later invoice already subtracted it, and they still owe a part of that one.
      if (r.amount > sum([kept, -used]) && usersOf(s, i).some((x) => balanceOf(s.payments, x) > 0)) return no('usedOwed')
      return { ok: true, state: note({ ...s, refunds: [...s.refunds, { ...r, id: a.id }] }, me, now, i.job, { code: 'refund', number: i.number!, amount: r.amount, removed: false, refund: a.id }) }
    }
    case 'removeRefund': {
      const r = find(s.refunds, a.id)
      if (!r) return yes({})
      const i = find(s.invoices, r.invoice)!
      return { ok: true, state: note({ ...s, refunds: drop(s.refunds, a.id) }, me, now, i.job, { code: 'refund', number: i.number!, amount: r.amount, removed: true, refund: a.id }) }
    }

    case 'makeLink': {
      if (linkOf(a.id)) return yes({})
      const e = a.estimate === undefined ? undefined : find(s.estimates, a.estimate), i = a.invoice === undefined ? undefined : find(s.invoices, a.invoice)
      if (!e?.sent && !i?.sent) return no('gone')
      if (e ? ['replaced', 'withdrawn'].includes(estimateState(s.estimates, e, today)) : invoiceState(s.payments, i!, today) === 'void') return no('locked')
      const paper = { estimate: e?.id ?? null, invoice: e ? null : i!.id }
      // The database has one working link for each paper, so the old one stops first.
      return yes({ links: linkTo(s.links.map((l) => (!l.off && l.estimate === paper.estimate && l.invoice === paper.invoice ? { ...l, off: true } : l)), a.id, paper) })
    }
    case 'markShared': {
      const l = linkOf(a.id)
      return !l || l.off ? no('gone') : yes({ links: put(s.links, { ...l, shared: now.at }) })
    }
    case 'stopLink': {
      const l = linkOf(a.id)
      return !l ? no('gone') : yes(l.off ? {} : { links: put(s.links, { ...l, off: true }) })
    }

    case 'savePerson': {
      const old = find(s.people, a.id), set = a.person.email === undefined ? a.person : { ...a.person, email: a.person.email?.trim().toLowerCase() || null }
      const { name, role, active } = set
      if (!old && (!name || !role || active === undefined)) return no('missing')
      const next = merged<Person>(old ?? { id: a.id, name: name!, email: null, role: role!, active: active! }, set, old && a.from)
      if (!next) return no('changed')
      const { email } = next
      if (email && s.people.some((p) => p.id !== a.id && p.email === email)) return no('sameEmail')
      // One wrong letter in their own email and nobody could let them in again.
      if (a.id === me.id && (email !== me.email || next.role !== me.role || !next.active)) return no('ownAccess')
      const people = put(s.people, next)
      // Somebody must still be able to open the money.
      if (!people.some((p) => p.role === 'owner' && p.active && p.email)) return no('lastOwner')
      return yes({ people })
    }
    // The same answer with or without an email, a phone or a link that waits.
    case 'signOutPhones': return a.id !== me.id && me.role !== 'owner' ? no('notAllowed') : find(s.people, a.id) ? yes({}) : no('gone')
    case 'savePlace': {
      const old = find(s.places, a.id)
      if (!old && !a.place.name) return no('missing')
      const next = merged<Place>(old ?? { id: a.id, name: '', town: '', state: '', zip: '', address: '', contact: '', phone: '', active: true, email: null, lang: 'en' }, a.place, old && a.from)
      return next ? yes({ places: put(s.places, next) }) : no('changed')
    }
    case 'saveSettings': {
      const { do: _, from, ...set } = a, old = s.settings[0]
      if (!old && !set.company) return no('missing')
      const next = merged<Settings>(old ?? { ...DEFAULTS, company: '', id: 'main' }, set, old && from)
      return next ? yes({ settings: [next] }) : no('changed')
    }
  }
}
