import { balanceOf, nextNumber } from './money.ts'
import { addDays } from './time.ts'
import type { Day, Estimate, Invoice, Order, Payment, Person, Place, Problem, State, Visit } from './types.ts'
import { phaseOf, waiting } from './work.ts'

// Every change, by name. The server and the example preview run the same code.
// New things arrive with their id, so sending one twice after a lost answer saves it once.

export type OrderFields = Pick<Order, 'number' | 'place' | 'title' | 'about' | 'issued' | 'days' | 'crew' | 'limit' | 'note'>
export type Action =
  | { do: 'addOrder'; id: string; order: OrderFields & { quote: boolean }; tasks: { id: string; what: string }[] }
  | { do: 'editOrder'; id: string; set: Partial<OrderFields> }
  | { do: 'startOrder'; id: string; day: Day }
  | { do: 'holdOrder'; id: string }
  | { do: 'closeOrder'; id: string; day: Day }
  | { do: 'reopenOrder'; id: string }
  | { do: 'cancelOrder'; id: string }
  | { do: 'addTask'; id: string; job: string; what: string }
  | { do: 'removeTask'; id: string }
  | { do: 'planVisit'; id: string; visit: Pick<Visit, 'job' | 'day' | 'time' | 'people' | 'plan'> }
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
  | { do: 'saveSettings'; company: string; contact: string; taxRate: number | null; payDays: number }
  // The crew may send these three, for the jobs they are on.
  | { do: 'setTask'; id: string; done: boolean }
  | { do: 'reportVisit'; id: string; job: string; day: Day; people: string[]; report: string; tasks: string[] }
  | { do: 'askReview'; id: string }

export const CREW_ACTIONS: Action['do'][] = ['setTask', 'reportVisit', 'askReview']

export type Result = { ok: true; state: State } | { ok: false; problem: Problem }
const no = (problem: Problem): Result => ({ ok: false, problem })

type Row = { id: string }
const put = <T extends Row>(rows: T[], row: T) => (rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? row : r)) : [...rows, row])
const drop = <T extends Row>(rows: T[], id: string) => rows.filter((r) => r.id !== id)
const find = <T extends Row>(rows: T[], id: string) => rows.find((r) => r.id === id)
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function act(s: State, me: Person, a: Action, today: Day): Result {
  if (me.role !== 'owner' && !CREW_ACTIONS.includes(a.do)) return no('notAllowed')
  const yes = (change: Partial<State>): Result => ({ ok: true, state: { ...s, ...change } })
  const mine = (o: Order) => me.role === 'owner' || (o.crew.includes(me.id) && o.stage !== 'cancelled')
  const known = (ids: string[]) => ids.every((id) => find(s.people, id))
  const taken = (number: string, id: string) => s.orders.some((o) => o.id !== id && same(o.number, number))
  const stage = (id: string, set: Partial<Order>) => {
    const o = find(s.orders, id)
    return o ? yes({ orders: put(s.orders, { ...o, ...set }) }) : no('gone')
  }

  switch (a.do) {
    case 'addOrder': {
      if (find(s.orders, a.id)) return yes({})
      if (!find(s.places, a.order.place) || !known(a.order.crew)) return no('missing')
      if (taken(a.order.number, a.id)) return no('sameNumber')
      const tasks = a.tasks.map((t, position) => ({ ...t, job: a.id, position, done: null, doneBy: null }))
      return yes({ orders: [...s.orders, { ...a.order, id: a.id, started: null, stage: 'open', closed: null }], tasks: [...s.tasks, ...tasks] })
    }
    case 'editOrder': {
      if (a.set.place !== undefined && !find(s.places, a.set.place)) return no('missing')
      if (a.set.crew && !known(a.set.crew)) return no('missing')
      if (a.set.number !== undefined && taken(a.set.number, a.id)) return no('sameNumber')
      return stage(a.id, a.set)
    }
    case 'startOrder': {
      const o = find(s.orders, a.id)
      if (!o) return no('gone')
      if (a.day > today) return no('future')
      return waiting(o) ? stage(a.id, { started: a.day }) : yes({})
    }
    case 'holdOrder': {
      const o = find(s.orders, a.id)
      if (!o) return no('gone')
      if (waiting(o)) return yes({})
      // Only before anybody works on it, and not against an approval already given.
      if (phaseOf(s, o) !== 'todo' || s.estimates.some((e) => e.job === a.id && e.answer === 'approved')) return no('locked')
      return stage(a.id, { quote: true, started: null })
    }
    case 'closeOrder': {
      const o = find(s.orders, a.id)
      if (o && waiting(o)) return no('waiting')
      return a.day > today ? no('future') : stage(a.id, { stage: 'done', closed: a.day })
    }
    case 'reopenOrder': return stage(a.id, { stage: 'open', closed: null })
    case 'cancelOrder':
      // Money already asked for has to be settled or voided first.
      if (s.invoices.some((i) => i.job === a.id && i.sent && !i.void)) return no('locked')
      if (!find(s.orders, a.id)) return no('gone')
      return yes({
        orders: s.orders.map((o) => (o.id === a.id ? { ...o, stage: 'cancelled', closed: today } : o)),
        estimates: s.estimates.map((e) => (e.job === a.id && e.sent && !e.answer ? { ...e, answer: 'withdrawn', answered: today } : e)),
      })
    case 'addTask': {
      if (!find(s.orders, a.job)) return no('gone')
      if (find(s.tasks, a.id)) return yes({})
      const last = Math.max(-1, ...s.tasks.filter((t) => t.job === a.job).map((t) => t.position))
      return yes({ tasks: [...s.tasks, { id: a.id, job: a.job, position: last + 1, what: a.what, done: null, doneBy: null }] })
    }
    case 'removeTask': return yes({ tasks: drop(s.tasks, a.id) })
    case 'planVisit': {
      if (!find(s.orders, a.visit.job)) return no('gone')
      if (!known(a.visit.people)) return no('missing')
      const old = find(s.visits, a.id)
      if (old && old.report !== null) return no('locked')
      return yes({ visits: put(s.visits, { ...a.visit, id: a.id, report: null, by: null }) })
    }
    case 'removeVisit': return yes({ visits: drop(s.visits, a.id), photos: s.photos.filter((p) => p.visit !== a.id) })

    case 'setTask': {
      const t = find(s.tasks, a.id)
      const o = t && find(s.orders, t.job)
      if (!t || !o || !mine(o)) return no('gone')
      if (me.role !== 'owner' && o.stage === 'done') return no('locked')
      if (waiting(o)) return no('waiting')
      if (a.done === !!t.done) return yes({})
      return yes({ tasks: put(s.tasks, { ...t, done: a.done ? today : null, doneBy: a.done ? me.id : null }) })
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
      // The crew writes for the people on the job. The owner may add anyone.
      const may = me.role === 'owner' ? s.people.map((p) => p.id) : [...o.crew, ...(old?.people ?? [])]
      if (!a.people.length || !a.people.every((id) => may.includes(id))) return no('missing')
      const visit: Visit = { id: a.id, job: a.job, day: a.day, time: old?.time ?? null, plan: old?.plan ?? '', people: a.people, report: a.report, by: old?.by ?? me.id }
      const doneBy = a.people.includes(me.id) ? me.id : a.people[0]
      return yes({
        visits: put(s.visits, visit),
        tasks: s.tasks.map((t) => (t.job === a.job && a.tasks.includes(t.id) && !t.done ? { ...t, done: a.day, doneBy } : t)),
      })
    }
    case 'askReview': {
      const o = find(s.orders, a.id)
      if (!o || !mine(o)) return no('gone')
      if (waiting(o)) return no('waiting')
      return o.stage === 'open' ? stage(a.id, { stage: 'review' }) : yes({})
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
      return yes({ estimates: put(s.estimates, { ...e, number: nextNumber(s.estimates, a.day, 'E'), sent: a.day }) })
    }
    case 'answerEstimate': {
      const e = find(s.estimates, a.id)
      if (!e?.sent) return no('gone')
      if (e.answer) return e.answer === a.answer ? yes({}) : no('locked')
      if (a.day > today) return no('future')
      if (a.day < e.sent) return no('early')
      const o = find(s.orders, e.job)!
      return yes({
        estimates: put(s.estimates, { ...e, answer: a.answer, answered: a.day, who: a.who }),
        ...(a.answer === 'approved' && waiting(o) && { orders: put(s.orders, { ...o, started: a.day }) }),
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
      const estimates = put(s.estimates, { ...e, answer: null, answered: null, who: '' })
      // This approval is what started the job, so without it the job waits again. Too late once somebody worked.
      if (e.answer !== 'approved' || !o.quote || o.started !== e.answered || others.some((x) => x.answer === 'approved')) return yes({ estimates })
      return phaseOf(s, o) === 'todo' ? yes({ estimates, orders: put(s.orders, { ...o, started: null }) }) : no('locked')
    }

    case 'saveDraft': {
      const o = find(s.orders, a.invoice.job)
      if (!o) return no('gone')
      if (o.stage === 'cancelled') return no('locked')
      const old = find(s.invoices, a.id)
      if (old && (old.sent || old.void)) return no('locked')
      return yes({ invoices: put(s.invoices, { ...a.invoice, id: a.id, number: null, sent: null, due: null, void: false }) })
    }
    case 'dropDraft': return find(s.invoices, a.id)?.sent ? no('locked') : yes({ invoices: drop(s.invoices, a.id) })
    case 'sendInvoice': {
      const i = find(s.invoices, a.id)
      if (!i) return no('gone')
      if (i.sent) return yes({})
      if (a.day > today) return no('future')
      if (i.amount <= 0) return no('missing')
      return yes({ invoices: put(s.invoices, { ...i, number: nextNumber(s.invoices, a.day), sent: a.day, due: addDays(a.day, s.settings[0]?.payDays ?? 30) }) })
    }
    case 'voidInvoice': {
      const i = find(s.invoices, a.id)
      if (!i?.sent) return no('gone')
      if (s.payments.some((p) => p.invoice === a.id)) return no('locked')
      return yes({ invoices: put(s.invoices, { ...i, void: true }) })
    }
    case 'addPayment': {
      if (find(s.payments, a.id)) return yes({})
      const i = find(s.invoices, a.payment.invoice)
      if (!i?.sent || i.void) return no('gone')
      if (a.payment.day > today) return no('future')
      if (a.payment.amount > balanceOf(s.payments, i)) return no('tooMuch')
      return yes({ payments: [...s.payments, { ...a.payment, id: a.id }] })
    }
    case 'removePayment': return yes({ payments: drop(s.payments, a.id) })

    case 'savePerson': {
      const email = a.person.email?.trim().toLowerCase() || null
      if (email && s.people.some((p) => p.id !== a.id && p.email === email)) return no('sameEmail')
      const people = put(s.people, { ...a.person, email, id: a.id })
      // Somebody must still be able to open the money.
      if (!people.some((p) => p.role === 'owner' && p.active && p.email)) return no('lastOwner')
      return yes({ people })
    }
    case 'savePlace': return yes({ places: put(s.places, { ...a.place, id: a.id }) })
    case 'saveSettings': return yes({ settings: [{ id: 'main', company: a.company, contact: a.contact, taxRate: a.taxRate, payDays: a.payDays }] })
  }
}
