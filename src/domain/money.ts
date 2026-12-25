import type { Day, Estimate, Invoice, Order, Payment, State } from './types.ts'

// Estimates, invoices and payments. Everything is added in cents. Only the owner ever sees this.

const cents = (n: number) => Math.round(n * 100)
export const taxOf = (i: Pick<Invoice, 'amount' | 'taxRate'>) => Math.round((cents(i.amount) * (i.taxRate ?? 0)) / 100) / 100
export const totalOf = (i: Pick<Invoice, 'amount' | 'taxRate'>) => (cents(i.amount) + cents(taxOf(i))) / 100
export const sum = (numbers: number[]) => numbers.reduce((n, x) => n + cents(x), 0) / 100

export const paidOf = (payments: Payment[], invoice: string) => sum(payments.filter((p) => p.invoice === invoice).map((p) => p.amount))
export const balanceOf = (payments: Payment[], i: Invoice) => (i.void || !i.sent ? 0 : (cents(totalOf(i)) - cents(paidOf(payments, i.id))) / 100)

export type InvoiceState = 'draft' | 'sent' | 'partial' | 'late' | 'paid' | 'void'
export function invoiceState(payments: Payment[], i: Invoice, today: Day): InvoiceState {
  if (i.void) return 'void'
  if (!i.sent) return 'draft'
  if (balanceOf(payments, i) <= 0) return 'paid'
  if (i.due && i.due < today) return 'late'
  return paidOf(payments, i.id) > 0 ? 'partial' : 'sent'
}

export type Billing = 'none' | 'toBill' | 'owed' | 'late' | 'paid'
/** One word about the money of a job. What was asked for and not paid comes before what is left to ask for. */
export function billingOf(s: Pick<State, 'estimates' | 'invoices' | 'payments'>, o: Pick<Order, 'id' | 'stage' | 'settled'>, today: Day): Billing {
  const states = s.invoices.filter((i) => i.job === o.id && !i.void && i.sent).map((i) => invoiceState(s.payments, i, today))
  if (states.includes('late')) return 'late'
  if (states.some((x) => x !== 'paid')) return 'owed'
  if (toBill(s, o)) return 'toBill'
  return states.length ? 'paid' : 'none'
}

export type EstimateState = 'draft' | 'pending' | NonNullable<Estimate['answer']>
export const estimateState = (e: Estimate): EstimateState => (!e.sent ? 'draft' : e.answer ?? 'pending')
/** What the client agreed to pay for a job, before tax. Null when no estimate was approved. */
export function approvedOf(s: Pick<State, 'estimates'>, job: string): number | null {
  const yes = s.estimates.filter((e) => e.job === job && e.answer === 'approved')
  return yes.length ? sum(yes.map((e) => e.amount)) : null
}
/** What was asked for in invoices of a job, before tax. */
export const billedOf = (s: Pick<State, 'invoices'>, job: string) => sum(s.invoices.filter((i) => i.job === job && i.sent && !i.void).map((i) => i.amount))
/** What is left to bill of the approved price. */
export function leftToBill(s: Pick<State, 'estimates' | 'invoices'>, job: string): number | null {
  const approved = approvedOf(s, job)
  return approved === null ? null : Math.max(0, sum([approved, -billedOf(s, job)]))
}
/** A finished job with money that the owner has not asked for: no invoice yet, one without its number, or less than the approved price. The owner can say that nothing is left. */
export function toBill(s: Pick<State, 'estimates' | 'invoices'>, o: Pick<Order, 'id' | 'stage' | 'settled'>): boolean {
  if (o.stage !== 'done' || o.settled) return false
  const own = s.invoices.filter((i) => i.job === o.id && !i.void)
  return own.some((i) => !i.sent) || (leftToBill(s, o.id) ?? (own.length ? 0 : 1)) > 0
}

/** The next number of the year: 2026-001 for an invoice, E2026-001 for an estimate. A voided one keeps its number, so none repeats. */
export function nextNumber(rows: { number: string | null }[], day: Day, letter = '') {
  const start = `${letter}${day.slice(0, 4)}-`
  const used = rows.filter((r) => r.number?.startsWith(start)).map((r) => Number(r.number!.slice(start.length)))
  return `${start}${String(Math.max(0, ...used) + 1).padStart(3, '0')}`
}
