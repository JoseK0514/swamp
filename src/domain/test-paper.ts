import type { Action } from './actions.ts'
import { draftToPay, moneyOf, totalOf } from './money.ts'
import { addDays } from './time.ts'
import type { Day, State } from './types.ts'

// For the tests only: finishes a saved draft with everything that its form shows, as the sheets do.

export const finishInvoice = (id: string, day: Day) => (s: State): Extract<Action, { do: 'sendInvoice' }> => {
  const i = s.invoices.find((x) => x.id === id)!, { job, kind, what, amount, taxRate } = i, { asked, toAsk } = moneyOf(s, s.orders.find((o) => o.id === job)!)
  return { do: 'sendInvoice', id, invoice: { job, kind, what, amount, taxRate }, day, due: addDays(day, s.settings[0]?.payDays ?? 30), total: draftToPay(s, i), from: totalOf(i), seen: { asked, toAsk } }
}
export const finishEstimate = (id: string, day: Day) => (s: State): Extract<Action, { do: 'sendEstimate' }> => {
  const e = s.estimates.find((x) => x.id === id)!, { job, what, amount, taxRate, until, deposit, replaces } = e
  return { do: 'sendEstimate', id, estimate: { job, what, amount, taxRate, until, deposit, replaces }, day, total: totalOf(e), from: totalOf(e) }
}
