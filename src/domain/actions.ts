import { privateByDefault, typeOf } from './files.ts'
import { balanceOf, nextNumber, totalOf } from './money.ts'
import { forOwner, note } from './notes.ts'
import { addDays } from './time.ts'
import { DEFAULTS, type Day, type Estimate, type File, type Invoice, type Note, type Now, type Order, type Payment, type Person, type Phase, type Place, type Problem, type Result, type Settings, type State, type Task, type Visit } from './types.ts'
import { isOpen, phaseOf, waiting } from './work.ts'

// Every change, by name. The server and the example preview run the same code.
// New things arrive with their id, so sending one twice after a lost answer saves it once.
// A change to a job also writes its own line in the history, only when something really changed.

/** The longest and largest values. The server refuses more, and the forms stop at the same place. */
export const MAX = { number: 40, title: 120, about: 4000, days: 730, money: 9_999_999, hold: 200, task: 200, tasks: 60, plan: 1000, bill: 2000, who: 120, report: 4000, photos: 12, comment: 2000 }

export type OrderFields = Pick<Order, 'number' | 'place' | 'title' | 'about' | 'issued' | 'days' | 'crew' | 'urgent' | 'limit' | 'note'>
export type Action =
  | { do: 'addOrder'; id: string; order: OrderFields & { quote: boolean }; tasks: { id: string; what: string }[] }
  | { do: 'editOrder'; id: string; set: Partial<OrderFields> }
  | { do: 'startOrder'; id: string; day: Day }
  /** Puts a job back to wait for an estimate. `setHold` is the one that says why the work is stopped. */
  | { do: 'holdOrder'; id: string }
  | { do: 'cancelOrder'; id: string }
  /** Says that a finished job has nothing more to bill, or takes that back. */
  | { do: 'settleOrder'; id: string; settled: boolean }
  | { do: 'addTask'; id: string; job: string; what: string }
  | { do: 'editTask'; id: string; set: Partial<Pick<Task, 'what' | 'who' | 'due'>> }
  | { do: 'removeTask'; id: string }
  | { do: 'planVisit'; id: string; visit: Pick<Visit, 'job' | 'day' | 'time' | 'plan'> & { /** Null leaves whoever goes now. */ people: string[] | null } }
  | { do: 'removeVisit'; id: string }
  | { do: 'saveEstimate'; id: string; estimate: Pick<Estimate, 'job' | 'what' | 'amount' | 'taxRate'> }
  | { do: 'dropEstimate'; id: string }
  | { do: 'sendEstimate'; id: string; day: Day }
  | { do: 'answerEstimate'; id: string; answer: NonNullable<Estimate['answer']>; day: Day; who: string }
  | { do: 'undoAnswer'; id: string }
  | { do: 'saveDraft'; id: string; invoice: Pick<Invoice, 'job' | 'what' | 'amount' | 'taxRate'> }
  | { do: 'dropDraft'; id: string }
  | { do: 'sendInvoice'; id: string; day: Day }
  | { do: 'voidInvoice'; id: string }
  | { do: 'addPayment'; id: string; payment: Omit<Payment, 'id'> }
  | { do: 'removePayment'; id: string }
  | { do: 'savePerson'; id: string; person: Omit<Person, 'id'> }
  | { do: 'savePlace'; id: string; place: Omit<Place, 'id'> }
  | ({ do: 'saveSettings' } & Omit<Settings, 'id'>)
  | { do: 'editFile'; id: string; set: Partial<Pick<File, 'name' | 'folder' | 'private'>> }
  // The crew may send these too, for the jobs they are on.
  | { do: 'moveOrder'; id: string; to: Goal; day: Day }
  | { do: 'setHold'; id: string; hold: string }
  | { do: 'setTask'; id: string; done: boolean }
  | { do: 'reportVisit'; id: string; job: string; day: Day; people: string[]; report: string; tasks: string[] }
  | { do: 'comment'; id: string; job: string; text: string; private: boolean }
  | { do: 'removeComment'; id: string }
  | { do: 'removeFile'; id: string }
/** Where a card can be moved. Only an approval, or the owner, takes a job out of `quote`. */
export type Goal = Exclude<Phase, 'quote' | 'cancelled'>

export const CREW_ACTIONS: Action['do'][] = ['moveOrder', 'setHold', 'setTask', 'reportVisit', 'comment', 'removeComment', 'removeFile']

const no = (problem: Problem): Result => ({ ok: false, problem })

type Row = { id: string }
const put = <T extends Row>(rows: T[], row: T) => (rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? row : r)) : [...rows, row])
const drop = <T extends Row>(rows: T[], id: string) => rows.filter((r) => r.id !== id)
const find = <T extends Row>(rows: T[], id: string) => rows.find((r) => r.id === id)
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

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

export function act(s: State, me: Person, a: Action, now: Now): Result {
  const { today } = now
  if (me.role !== 'owner' && !CREW_ACTIONS.includes(a.do)) return no('notAllowed')
  const yes = (change: Partial<State>): Result => ({ ok: true, state: { ...s, ...change } })
  const mine = (o: Order) => me.role === 'owner' || (o.crew.includes(me.id) && o.stage !== 'cancelled')
  const known = (ids: string[]) => ids.every((id) => find(s.people, id))
  const taken = (number: string, id: string) => s.orders.some((o) => o.id !== id && same(o.number, number))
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

  /** There is something to bill again, whatever the owner said before. */
  const unsettle = (id: string) => s.orders.map((o) => (o.id === id && o.settled ? { ...o, settled: null } : o))

  switch (a.do) {
    case 'addOrder': {
      if (find(s.orders, a.id)) return yes({})
      if (!find(s.places, a.order.place) || !known(a.order.crew)) return no('missing')
      if (taken(a.order.number, a.id)) return no('sameNumber')
      const tasks = a.tasks.map((t, position) => ({ ...t, job: a.id, position, done: null, doneBy: null, who: null, due: null }))
      const order: Order = { ...a.order, id: a.id, started: null, begun: null, stage: 'open', closed: null, hold: '', settled: null }
      return { ok: true, state: note({ ...s, orders: [...s.orders, order], tasks: [...s.tasks, ...tasks] }, me, now, a.id, { code: 'created' }) }
    }
    case 'editOrder': {
      const o = find(s.orders, a.id)
      if (!o) return no('gone')
      if (a.set.place !== undefined && !find(s.places, a.set.place)) return no('missing')
      if (a.set.crew && !known(a.set.crew)) return no('missing')
      if (a.set.number !== undefined && taken(a.set.number, a.id)) return no('sameNumber')
      const crew = a.set.crew ?? o.crew
      const added = crew.filter((id) => !o.crew.includes(id)), removed = o.crew.filter((id) => !crew.includes(id))
      const state = { ...s, orders: put(s.orders, { ...o, ...a.set }) }
      if (!added.length && !removed.length) return { ok: true, state }
      // Somebody who left the job no longer has a task waiting in it.
      state.tasks = s.tasks.map((t) => (t.job === a.id && !t.done && t.who && removed.includes(t.who) ? { ...t, who: null } : t))
      state.visits = visitsAfter(s.visits, o, crew, today)
      return { ok: true, state: note(state, me, now, a.id, { code: 'crew', added, removed }) }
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
      return move(o, { quote: true, started: null })
    }
    case 'moveOrder': {
      const o = find(s.orders, a.id)
      if (!o || !mine(o)) return no('gone')
      const from = phaseOf(o)
      if (from === a.to) return yes({})
      if (me.role !== 'owner' && a.to === 'done') return no('notAllowed')
      if (me.role !== 'owner' && from === 'done') return no('locked')
      if (a.day > today) return no('future')
      const back = from === 'cancelled'
      // A cancelled job without its approval goes back to wait for it.
      if (waiting({ ...o, stage: 'open' }) && !(back && a.to === 'todo')) return no('waiting')
      if (back && a.to !== 'todo' && a.to !== 'working') return no('locked')
      const begun = a.to === 'todo' ? null : o.begun ?? a.day
      if (a.to === 'done') return move(o, { stage: 'done', begun, closed: a.day, hold: '' })
      return move(o, { stage: a.to === 'review' ? 'review' : 'open', begun, closed: null, settled: null })
    }
    case 'setHold': {
      const o = find(s.orders, a.id)
      if (!o || !mine(o)) return no('gone')
      if (a.hold === o.hold) return yes({})
      if (!isOpen(o)) return no('locked')
      return { ok: true, state: note({ ...s, orders: put(s.orders, { ...o, hold: a.hold }) }, me, now, a.id, { code: 'hold', hold: a.hold }) }
    }
    case 'cancelOrder': {
      const o = find(s.orders, a.id)
      if (!o) return no('gone')
      if (o.stage === 'cancelled') return yes({})
      // Money already asked for has to be settled or voided first.
      if (s.invoices.some((i) => i.job === a.id && i.sent && !i.void)) return no('locked')
      return moved(o, {
        orders: put(s.orders, { ...o, stage: 'cancelled', closed: today }),
        estimates: s.estimates.map((e) => (e.job === a.id && e.sent && !e.answer ? { ...e, answer: 'withdrawn', answered: today } : e)),
      })
    }
    case 'settleOrder': {
      const o = find(s.orders, a.id)
      if (!o) return no('gone')
      if (a.settled === !!o.settled) return yes({})
      if (o.stage !== 'done') return no('locked')
      return yes({ orders: put(s.orders, { ...o, settled: a.settled ? today : null }) })
    }
    case 'addTask': {
      if (!find(s.orders, a.job)) return no('gone')
      const old = find(s.tasks, a.id)
      // The same id again, after a lost answer. Its words may have changed meanwhile.
      if (old) return old.job === a.job ? yes(old.what === a.what ? {} : { tasks: put(s.tasks, { ...old, what: a.what }) }) : no('gone')
      const last = Math.max(-1, ...s.tasks.filter((t) => t.job === a.job).map((t) => t.position))
      return yes({ tasks: [...s.tasks, { id: a.id, job: a.job, position: last + 1, what: a.what, done: null, doneBy: null, who: null, due: null }] })
    }
    case 'editTask': {
      const t = find(s.tasks, a.id)
      if (!t) return no('gone')
      if (a.set.who && a.set.who !== t.who && !find(s.orders, t.job)!.crew.includes(a.set.who)) return no('missing')
      return yes({ tasks: put(s.tasks, { ...t, ...a.set }) })
    }
    case 'removeTask': return yes({ tasks: drop(s.tasks, a.id) })
    case 'planVisit': {
      const o = find(s.orders, a.visit.job), old = find(s.visits, a.id)
      if (!o) return no('gone')
      const people = a.visit.people ?? old?.people ?? o.crew
      if (!known(people)) return no('missing')
      if (old && old.report !== null) return no('locked')
      return yes({ visits: put(s.visits, { ...a.visit, people, id: a.id, report: null, by: null }) })
    }
    case 'removeVisit': return yes({ visits: drop(s.visits, a.id), photos: s.photos.filter((p) => p.visit !== a.id) })

    case 'setTask': {
      const t = find(s.tasks, a.id)
      const o = t && find(s.orders, t.job)
      if (!t || !o || !mine(o)) return no('gone')
      if (me.role !== 'owner' && o.stage === 'done') return no('locked')
      if (waiting(o)) return no('waiting')
      if (a.done === !!t.done) return yes({})
      const state = note({ ...s, tasks: put(s.tasks, { ...t, done: a.done ? today : null, doneBy: a.done ? me.id : null }) }, me, now, o.id, { code: 'task', what: t.what, done: a.done })
      return a.done ? begin(state, o, today) : { ok: true, state }
    }
    case 'reportVisit': {
      const o = find(s.orders, a.job)
      if (!o || !mine(o)) return no('gone')
      if (me.role !== 'owner' && o.stage === 'done') return no('locked')
      if (a.day > today) return no('future')
      // Before the approval a visit is only to look at the job.
      if (waiting(o) && a.tasks.length) return no('waiting')
      const old = find(s.visits, a.id)
      if (old && old.job !== a.job) return no('gone')
      // A report belongs to whoever wrote it. The owner can correct any.
      if (me.role !== 'owner' && old?.by && old.by !== me.id) return no('notAllowed')
      // Anybody of the company, because somebody who went can be off the crew by the time that this is saved.
      if (!a.people.length || !a.people.every((id) => find(s.people, id))) return no('missing')
      const visit: Visit = { id: a.id, job: a.job, day: a.day, time: old?.time ?? null, plan: old?.plan ?? '', people: a.people, report: a.report, by: old?.by ?? me.id }
      const doneBy = a.people.includes(me.id) ? me.id : a.people[0]
      const finished = s.tasks.filter((t) => t.job === a.job && a.tasks.includes(t.id) && !t.done)
      let state: State = { ...s, visits: put(s.visits, visit), tasks: s.tasks.map((t) => (finished.includes(t) ? { ...t, done: a.day, doneBy } : t)) }
      const first = !old || old.report === null
      // Correcting the words of a report is not news.
      if (first) state = note(state, me, now, a.job, { code: 'visit', visit: a.id, day: a.day, tasks: finished.map((t) => t.what) })
      else for (const t of finished) state = note(state, me, now, a.job, { code: 'task', what: t.what, done: true })
      // A visit before the approval was only to look, even on the same day and even if somebody corrects its words later.
      return !waiting(o) && (finished.length || (first && a.day >= (o.started ?? ''))) ? begin(state, o, a.day) : { ok: true, state }
    }
    case 'comment': {
      const o = find(s.orders, a.job)
      if (!o || !mine(o)) return no('gone')
      if (me.role !== 'owner' && a.private) return no('notAllowed')
      const old = find(s.notes, a.id)
      if (old && (old.kind !== 'comment' || old.job !== a.job || old.by !== me.id)) return no('gone')
      // The same id again, after a lost answer. The last words are the ones that count.
      if (old) return yes(old.text === a.text && old.private === a.private ? {} : { notes: put(s.notes, { ...old, text: a.text, private: a.private }) })
      const row: Note = { id: a.id, job: a.job, by: me.id, at: now.at, kind: 'comment', text: a.text, data: null, private: a.private }
      return yes({ notes: [...s.notes, row] })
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
      return yes({
        // The type never changes, so the end of the name does not either.
        files: put(s.files, { ...f, name: typeOf(name) === f.type ? name : name + f.name.slice(f.name.lastIndexOf('.')), folder, private: hidden }),
        // Its line in the history says its name, so the same people see both.
        notes: hidden === f.private ? s.notes : s.notes.map((n) => (n.data?.code === 'file' && n.data.file === f.id ? { ...n, private: hidden } : n)),
      })
    }
    case 'removeFile': {
      const f = find(s.files, a.id)
      if (!f) return yes({})
      if (me.role !== 'owner') {
        const o = f.job ? find(s.orders, f.job) : undefined
        if (!o || !mine(o) || f.private) return no('gone')
        if (f.by !== me.id) return no('notAllowed')
        if (o.stage === 'done') return no('locked')
      }
      const state = { ...s, files: drop(s.files, a.id) }
      return { ok: true, state: f.job && f.ready ? note(state, me, now, f.job, { code: 'file', file: f.id, name: f.name, folder: f.folder, removed: true }, f.private) : state }
    }

    case 'saveEstimate': {
      const o = find(s.orders, a.estimate.job)
      if (!o) return no('gone')
      if (o.stage === 'cancelled' || find(s.estimates, a.id)?.sent) return no('locked')
      return yes({ estimates: put(s.estimates, { ...a.estimate, id: a.id, number: null, sent: null, answer: null, answered: null, who: '' }) })
    }
    case 'dropEstimate': return find(s.estimates, a.id)?.sent ? no('locked') : yes({ estimates: drop(s.estimates, a.id) })
    case 'sendEstimate': {
      const e = find(s.estimates, a.id)
      if (!e) return no('gone')
      if (e.sent) return yes({})
      if (a.day > today) return no('future')
      if (e.amount <= 0) return no('missing')
      if (find(s.orders, e.job)!.stage === 'cancelled') return no('locked')
      if (s.estimates.some((x) => x.job === e.job && x.sent && !x.answer)) return no('pending')
      const number = nextNumber(s.estimates, a.day, 'E')
      return { ok: true, state: note({ ...s, estimates: put(s.estimates, { ...e, number, sent: a.day }) }, me, now, e.job, { code: 'estimate', number, total: totalOf(e) }) }
    }
    case 'answerEstimate': {
      const e = find(s.estimates, a.id)
      if (!e?.sent) return no('gone')
      if (e.answer) return e.answer === a.answer ? yes({}) : no('locked')
      if (a.day > today) return no('future')
      if (a.day < e.sent) return no('early')
      const o = find(s.orders, e.job)!
      return moved(o, {
        estimates: put(s.estimates, { ...e, answer: a.answer, answered: a.day, who: a.who }),
        notes: note(s, me, now, e.job, { code: 'answer', number: e.number!, answer: a.answer }).notes,
        ...(a.answer === 'approved' && { orders: waiting(o) ? put(s.orders, { ...o, started: a.day }) : unsettle(o.id) }),
      })
    }
    case 'undoAnswer': {
      const e = find(s.estimates, a.id)
      if (!e?.sent) return no('gone')
      if (!e.answer) return yes({})
      const o = find(s.orders, e.job)!
      const others = s.estimates.filter((x) => x.job === e.job && x.id !== e.id)
      if (o.stage === 'cancelled') return no('locked')
      if (others.some((x) => x.sent && !x.answer)) return no('pending')
      const back = {
        estimates: put(s.estimates, { ...e, answer: null, answered: null, who: '' }),
        notes: note(s, me, now, e.job, { code: 'answer', number: e.number!, answer: null }).notes,
      }
      // This approval is what started the job, so without it the job waits again. Too late once somebody worked.
      if (e.answer !== 'approved' || !o.quote || o.started !== e.answered || others.some((x) => x.answer === 'approved')) return yes(back)
      return phaseOf(o) === 'todo' ? moved(o, { ...back, orders: put(s.orders, { ...o, started: null }) }) : no('locked')
    }

    case 'saveDraft': {
      const o = find(s.orders, a.invoice.job)
      if (!o) return no('gone')
      if (o.stage === 'cancelled') return no('locked')
      const old = find(s.invoices, a.id)
      if (old && (old.sent || old.void)) return no('locked')
      return yes({ invoices: put(s.invoices, { ...a.invoice, id: a.id, number: null, sent: null, due: null, void: false }), orders: unsettle(o.id) })
    }
    case 'dropDraft': return find(s.invoices, a.id)?.sent ? no('locked') : yes({ invoices: drop(s.invoices, a.id) })
    case 'sendInvoice': {
      const i = find(s.invoices, a.id)
      if (!i) return no('gone')
      if (i.sent) return yes({})
      if (a.day > today) return no('future')
      if (i.amount <= 0) return no('missing')
      const number = nextNumber(s.invoices, a.day)
      const invoices = put(s.invoices, { ...i, number, sent: a.day, due: addDays(a.day, (s.settings[0] ?? DEFAULTS).payDays) })
      return { ok: true, state: note({ ...s, invoices }, me, now, i.job, { code: 'invoice', number, total: totalOf(i), void: false }) }
    }
    case 'voidInvoice': {
      const i = find(s.invoices, a.id)
      if (!i?.sent) return no('gone')
      if (i.void) return yes({})
      if (s.payments.some((p) => p.invoice === a.id)) return no('locked')
      return { ok: true, state: note({
        ...s, invoices: put(s.invoices, { ...i, void: true }), orders: unsettle(i.job),
      }, me, now, i.job, { code: 'invoice', number: i.number!, total: totalOf(i), void: true }) }
    }
    case 'addPayment': {
      const old = find(s.payments, a.id)
      // The same id again, after a lost answer. Another amount or day takes the place of the first one.
      if (old && old.invoice === a.payment.invoice && old.day === a.payment.day && old.amount === a.payment.amount && old.how === a.payment.how) return yes({})
      if (old) { const r = act(s, me, { do: 'removePayment', id: a.id }, now); return r.ok ? act(r.state, me, a, now) : r }
      const i = find(s.invoices, a.payment.invoice)
      if (!i?.sent || i.void) return no('gone')
      if (a.payment.day > today) return no('future')
      if (a.payment.amount > balanceOf(s.payments, i)) return no('tooMuch')
      return { ok: true, state: note({ ...s, payments: [...s.payments, { ...a.payment, id: a.id }] }, me, now, i.job, { code: 'payment', number: i.number!, amount: a.payment.amount, removed: false }) }
    }
    case 'removePayment': {
      const p = find(s.payments, a.id)
      if (!p) return yes({})
      const i = find(s.invoices, p.invoice)!
      return { ok: true, state: note({ ...s, payments: drop(s.payments, a.id) }, me, now, i.job, { code: 'payment', number: i.number!, amount: p.amount, removed: true }) }
    }

    case 'savePerson': {
      const email = a.person.email?.trim().toLowerCase() || null
      if (email && s.people.some((p) => p.id !== a.id && p.email === email)) return no('sameEmail')
      // One wrong letter in their own email and nobody could let them in again.
      if (a.id === me.id && (email !== me.email || a.person.role !== me.role || !a.person.active)) return no('ownAccess')
      const people = put(s.people, { ...a.person, email, id: a.id })
      // Somebody must still be able to open the money.
      if (!people.some((p) => p.role === 'owner' && p.active && p.email)) return no('lastOwner')
      return yes({ people })
    }
    case 'savePlace': return yes({ places: put(s.places, { ...a.place, id: a.id }) })
    case 'saveSettings': {
      const { do: _, ...settings } = a
      return yes({ settings: [{ ...settings, id: 'main' }] })
    }
  }
}
