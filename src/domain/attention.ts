import { balanceOf, billingOf, invoiceState, sum } from './money.ts'
import { daysBetween } from './time.ts'
import type { CrewOrder, Day, State, View, Visit } from './types.ts'
import { clockOf, isOpen, phaseOf, waiting } from './work.ts'

// What waits for the owner: what is late first, then what only the owner can do. Each job appears once per reason.

type Plain = 'review' | 'hold' | 'toBill' | 'estimate' | 'declined' | 'unassigned' | 'noVisit'
export type Need =
  | { why: Plain; job: string }
  | { why: 'answer'; job: string; days: number }
  | { why: 'lateWork'; job: string; days: number }
  | { why: 'lateInvoice'; job: string; invoice: string; owed: number }

/** Days that a customer has before a quiet estimate becomes the owner's turn. */
const PATIENCE = 3
/** Nobody has a day to start it. A visit from before the approval was only to look. */
export const unplanned = (s: Pick<View, 'visits'>, o: CrewOrder) =>
  phaseOf(o) === 'todo' && !s.visits.some((v) => v.job === o.id && (v.report === null || v.day >= (o.started ?? '')))

export function needsOf(s: State, today: Day): Need[] {
  const open = s.orders.filter((o) => o.stage === 'open' && !waiting(o))
  const quotes = s.orders.filter(waiting).map((o) => ({ o, sent: s.estimates.filter((e) => e.job === o.id && e.sent) }))
  const all = (why: Plain, orders: CrewOrder[]) => orders.map((o): Need => ({ why, job: o.id }))
  return [
    ...s.invoices.filter((i) => invoiceState(s.payments, i, today) === 'late').map((i): Need => ({ why: 'lateInvoice', job: i.job, invoice: i.id, owed: balanceOf(s.payments, i) })),
    ...open.flatMap((o): Need[] => { const late = clockOf(o, today)?.late; return late ? [{ why: 'lateWork', job: o.id, days: late }] : [] }),
    ...all('review', s.orders.filter((o) => o.stage === 'review')),
    ...all('hold', s.orders.filter((o) => o.stage === 'open' && o.hold)),
    ...all('toBill', s.orders.filter((o) => billingOf(s, o, today) === 'toBill')),
    ...quotes.filter(({ sent }) => sent.every((e) => e.answer)).map(({ o, sent }): Need => ({ why: sent.at(-1)?.answer === 'declined' ? 'declined' : 'estimate', job: o.id })),
    ...all('unassigned', open.filter((o) => !o.crew.length)),
    ...all('noVisit', open.filter((o) => o.crew.length && !o.hold && unplanned(s, o))),
    ...s.estimates.filter((e) => e.sent && !e.answer && daysBetween(e.sent, today) >= PATIENCE).map((e): Need => ({ why: 'answer', job: e.job, days: daysBetween(e.sent!, today) })),
  ]
}

/** Every visit that counts. A planned one of a cancelled job does not: nobody goes. */
export const visitsNow = (v: Pick<View, 'visits' | 'orders'>): Visit[] =>
  v.visits.filter((x) => x.report !== null || v.orders.some((o) => o.id === x.job && o.stage !== 'cancelled'))
/** Planned visits whose day passed and nobody wrote what happened. */
export const unreported = (v: Pick<View, 'visits' | 'orders'>, today: Day): Visit[] =>
  v.visits.filter((x) => x.report === null && x.day < today && v.orders.some((o) => o.id === x.job && isOpen(o))).sort((a, b) => a.day.localeCompare(b.day))

export function moneyNow(s: State, today: Day) {
  const live = s.invoices.filter((i) => i.sent && !i.void)
  const year = today.slice(0, 4)
  return {
    owed: sum(live.map((i) => balanceOf(s.payments, i))),
    late: sum(live.filter((i) => invoiceState(s.payments, i, today) === 'late').map((i) => balanceOf(s.payments, i))),
    collected: sum(s.payments.filter((p) => p.day.startsWith(year)).map((p) => p.amount)),
    toBill: s.orders.filter((o) => billingOf(s, o, today) === 'toBill').length,
  }
}
