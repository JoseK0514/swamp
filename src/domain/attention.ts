import { balanceOf, billingOf, invoiceState, sum } from './money.ts'
import { daysBetween } from './time.ts'
import type { Day, State, View, Visit } from './types.ts'
import { clockOf, isOpen, waiting } from './work.ts'

// What waits for the owner, most urgent first. Each job appears once per reason.

export type Need =
  | { why: 'review' | 'unassigned' | 'toBill' | 'estimate' | 'declined'; job: string }
  | { why: 'answer'; job: string; days: number }
  | { why: 'lateWork'; job: string; days: number }
  | { why: 'lateInvoice'; job: string; invoice: string; owed: number }

export function needsOf(s: State, today: Day): Need[] {
  const open = s.orders.filter((o) => isOpen(o) && !waiting(o))
  const quotes = s.orders.filter(waiting).map((o) => ({ o, sent: s.estimates.filter((e) => e.job === o.id && e.sent) }))
  return [
    ...s.orders.filter((o) => o.stage === 'review').map((o): Need => ({ why: 'review', job: o.id })),
    ...s.invoices.filter((i) => invoiceState(s.payments, i, today) === 'late').map((i): Need => ({ why: 'lateInvoice', job: i.job, invoice: i.id, owed: balanceOf(s.payments, i) })),
    ...s.orders.filter((o) => billingOf(s, o, today) === 'toBill').map((o): Need => ({ why: 'toBill', job: o.id })),
    ...quotes.filter(({ sent }) => sent.every((e) => e.answer)).map(({ o, sent }): Need => ({ why: sent.at(-1)?.answer === 'declined' ? 'declined' : 'estimate', job: o.id })),
    ...open.filter((o) => !o.crew.length).map((o): Need => ({ why: 'unassigned', job: o.id })),
    ...open.filter((o) => o.stage === 'open').flatMap((o): Need[] => { const late = clockOf(o, today)?.late; return late ? [{ why: 'lateWork', job: o.id, days: late }] : [] }),
    ...s.estimates.filter((e) => e.sent && !e.answer).map((e): Need => ({ why: 'answer', job: e.job, days: daysBetween(e.sent!, today) })),
  ]
}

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
