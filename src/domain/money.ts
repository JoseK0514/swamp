import type { Day, Estimate, Invoice, Order, Paper, Payment, Refund, State } from './types.ts'

// Estimates, invoices and payments. Everything is added in cents. Only the owner ever sees this.

const cents = (n: number) => Math.round(n * 100)
export const sum = (numbers: number[]) => numbers.reduce((n, x) => n + cents(x), 0) / 100

type Priced = { amount: number; taxRate: number | null; paper?: Paper | null }
/** A draft counts with whole numbers and half a cent goes up. A finished one says what its paper says. */
export const taxOf = (d: Priced) => (d.paper ? d.paper.tax?.amount ?? 0 : Math.floor((cents(d.amount) * Math.round((d.taxRate ?? 0) * 1000) + 50_000) / 100_000) / 100)
export const totalOf = (d: Priced) => d.paper?.total ?? sum([d.amount, taxOf(d)])
/** What an invoice asks for: its total minus the deposits that it subtracts. */
export const toPayOf = (i: Priced) => sum([totalOf(i), ...(i.paper?.credits ?? []).map((c) => -c.amount)])

/** What an invoice received. With the list of refunds, what went back. */
export const paidOf = (payments: (Payment | Refund)[], invoice: string) => sum(payments.filter((p) => p.invoice === invoice).map((p) => p.amount))
/** What is left to pay. Money given back never raises it: somebody who pays again pays another invoice. */
export const balanceOf = (payments: Payment[], i: Invoice) => (i.void || !i.sent ? 0 : sum([toPayOf(i), -paidOf(payments, i.id)]))

/** `covered`: the deposits that it subtracts are all of it, so nobody owes it and nobody paid it. `closed`: they paid a part, and nobody asks for the rest. */
export type InvoiceState = 'draft' | 'sent' | 'partial' | 'late' | 'covered' | 'paid' | 'closed' | 'void'
export function invoiceState(payments: Payment[], i: Invoice, today: Day): InvoiceState {
  // Without its payment, as after a check that bounced, a closed one is like any voided one.
  if (i.void) return i.closed && paidOf(payments, i.id) > 0 ? 'closed' : 'void'
  if (!i.sent) return 'draft'
  const paid = paidOf(payments, i.id)
  if (toPayOf(i) <= 0 && !paid) return 'covered'
  if (balanceOf(payments, i) <= 0) return 'paid'
  if (i.due && i.due < today) return 'late'
  return paid > 0 ? 'partial' : 'sent'
}
/** The ones that still wait for money. */
export const isOwed = (state: InvoiceState) => state === 'late' || state === 'sent' || state === 'partial'
/** The invoices of a job that are finished and not voided. */
export const liveOf = (s: Pick<State, 'invoices'>, job: string, kind?: Invoice['kind']) => s.invoices.filter((i) => i.job === job && i.sent && !i.void && (!kind || i.kind === kind))

/** The invoices of a job that closed with what was paid. */
export const closedOf = (s: Pick<State, 'invoices'>, job: string) => s.invoices.filter((i) => i.job === job && i.closed)

type Bills = Pick<State, 'invoices' | 'payments' | 'refunds'>
/** What a closed invoice does not have any more and a later one already subtracted: its payment went away, as with a check that bounced late, and the later one had payments, so it stays. It is `amount`, of that closed invoice. A refund never makes one, because `addRefund` waits. */
export function gapsOf(s: Pick<State, 'invoices' | 'payments'>, job: string): { invoice: string; number: string; amount: number }[] {
  const closed = closedOf(s, job)
  if (!closed.length) return []
  return closed.map((d) => ({ invoice: d.id, number: d.number!, amount: sum([usedOf(s, d), -paidOf(s.payments, d.id)]) })).filter((d) => d.amount > 0)
}
/** The live invoices that subtract money of this one, and how much. */
export const usersOf = (s: Pick<State, 'invoices'>, d: Pick<Invoice, 'id' | 'job'>) => liveOf(s, d.job, 'work').filter((i) => i.paper?.credits.some((c) => c.invoice === d.id))
export const usedOf = (s: Pick<State, 'invoices'>, d: Pick<Invoice, 'id' | 'job'>) => sum(usersOf(s, d).flatMap((i) => i.paper!.credits.filter((c) => c.invoice === d.id).map((c) => c.amount)))
/** What closing a job does to its invoices: each unpaid one, and each one that subtracts it, or it would say that a deposit that nobody will pay covers it. The ones with money close, and the others are voided. The screen that asks and the action both take it from here. */
export function closingOf(s: Pick<State, 'invoices' | 'payments'>, job: string): { closes: Invoice[]; voids: Invoice[] } {
  const live = liveOf(s, job), owed = live.filter((i) => balanceOf(s.payments, i) > 0)
  const stops = [...owed, ...live.filter((i) => !owed.includes(i) && i.paper?.credits.some((c) => owed.some((d) => d.id === c.invoice)))]
  return { closes: stops.filter((i) => paidOf(s.payments, i.id) > 0), voids: stops.filter((i) => paidOf(s.payments, i.id) <= 0) }
}

export type Billing = 'none' | 'toBill' | 'owed' | 'late' | 'part' | 'paid'
/** One word about the money of a job. What was asked for and not paid comes before what is left to ask for. A paid deposit is not a paid job. `part`: they paid a part, and nobody asks for the rest. */
export function billingOf(s: Pick<State, 'estimates' | 'invoices' | 'payments'>, o: Pick<Order, 'id' | 'stage' | 'settled'>, today: Day): Billing {
  const states = liveOf(s, o.id).map((i) => invoiceState(s.payments, i, today))
  if (states.includes('late')) return 'late'
  if (states.some(isOwed)) return 'owed'
  if (toBill(s, o) || (!o.settled && o.stage !== 'cancelled' && gapsOf(s, o.id).length)) return 'toBill'
  if ((o.settled || o.stage === 'cancelled') && (gapsOf(s, o.id).length || closedOf(s, o.id).some((i) => paidOf(s.payments, i.id) > 0))) return 'part'
  return liveOf(s, o.id, 'work').length ? 'paid' : 'none'
}

/** E2026-1000 comes after E2026-999. */
const place = (number: string | null) => { const [year, n] = number!.slice(1).split('-').map(Number); return year * 1e6 + n }
/** The finished estimates of a job, by number. The last one is the newest. */
export const finishedOf = (s: Pick<State, 'estimates'>, job: string) => s.estimates.filter((e) => e.job === job && e.sent).sort((a, b) => place(a.number) - place(b.number))
/** The approved ones that no other approved one replaces, by number. */
export function approvedNow(s: Pick<State, 'estimates'>, job: string): Estimate[] {
  const yes = finishedOf(s, job).filter((e) => e.answer === 'approved')
  return yes.filter((e) => !yes.some((x) => x.replaces?.includes(e.id)))
}

export type EstimateState = 'draft' | 'pending' | 'expired' | 'replaced' | NonNullable<Estimate['answer']>
/** Where an estimate stands. Replaced and expired are never saved: a newer paper and the calendar say it. */
export function estimateState(all: Estimate[], e: Estimate, today: Day): EstimateState {
  if (!e.sent) return 'draft'
  const own = finishedOf({ estimates: all }, e.job)
  if (e.answer === 'approved') return own.some((x) => x.answer === 'approved' && x.replaces?.includes(e.id)) ? 'replaced' : 'approved'
  if (own.some((x) => place(x.number) > place(e.number))) return 'replaced'
  return e.answer ?? (e.until && e.until < today ? 'expired' : 'pending')
}
/** The estimate that the customer can still answer. */
export const pendingOf = (s: Pick<State, 'estimates'>, job: string, today: Day) => s.estimates.find((e) => e.job === job && estimateState(s.estimates, e, today) === 'pending')

/** The line of the history with the last answer to an estimate. Null when it was answered before the history had them. */
export const answerLine = (s: Pick<State, 'notes'>, e: Pick<Estimate, 'job' | 'number'>): string | null =>
  s.notes.filter((n) => n.job === e.job && n.data?.code === 'answer' && n.data.number === e.number && n.data.answer).sort((a, b) => a.at.localeCompare(b.at)).at(-1)?.id ?? null

/** What the client agreed to pay for a job, before tax. Null when no estimate was approved. */
export const approvedOf = (s: Pick<State, 'estimates'>, job: string): number | null => { const yes = approvedNow(s, job); return yes.length ? sum(yes.map((e) => e.amount)) : null }
/** The price that people see, with tax. */
export const priceOf = (s: Pick<State, 'estimates'>, job: string): number | null => { const yes = approvedNow(s, job); return yes.length ? sum(yes.map(totalOf)) : null }
/** What was asked for in invoices for the work, before tax. A deposit is not work. */
export const billedOf = (s: Pick<State, 'invoices'>, job: string) => sum(liveOf(s, job, 'work').map((i) => i.amount))
/** What is left to bill of the approved price, before tax. */
export function leftToBill(s: Pick<State, 'estimates' | 'invoices'>, job: string): number | null {
  const approved = approvedOf(s, job)
  return approved === null ? null : Math.max(0, sum([approved, -billedOf(s, job)]))
}
/** A finished job with money that the owner has not asked for: no invoice for the work yet, one without its number, less than the approved price, or money that is missing (`gapsOf`). The owner can say that nothing is left. */
export function toBill(s: Pick<State, 'estimates' | 'invoices' | 'payments'>, o: Pick<Order, 'id' | 'stage' | 'settled'>): boolean {
  if (o.stage !== 'done' || o.settled) return false
  if (gapsOf(s, o.id).length) return true
  const own = s.invoices.filter((i) => i.job === o.id && !i.void && i.kind === 'work')
  return own.some((i) => !i.sent) || (leftToBill(s, o.id) ?? (own.length ? 0 : 1)) > 0
}

/** Money for this job that no invoice subtracts yet, the oldest first: its deposits, and what they paid on a closed invoice. Nobody subtracts what went back. */
export function openDeposits(s: Bills, job: string): Paper['credits'] {
  const used = liveOf(s, job, 'work').flatMap((i) => i.paper?.credits ?? [])
  return s.invoices.filter((i) => i.job === job && i.sent && (i.closed || (!i.void && i.kind === 'deposit'))).map((d) => ({
    invoice: d.id, number: d.number!, ...(d.closed && { paid: true as const }),
    amount: sum([d.closed ? paidOf(s.payments, d.id) : totalOf(d), -paidOf(s.refunds, d.id), ...used.filter((c) => c.invoice === d.id).map((c) => -c.amount)]),
  })).filter((d) => d.amount > 0)
}
/** What a new invoice subtracts, never more than its own total. */
export function creditsFor(s: Bills, d: Priced & Pick<Invoice, 'job' | 'kind'>): Paper['credits'] {
  let room = d.kind === 'deposit' ? 0 : totalOf(d)
  return openDeposits(s, d.job).flatMap((x) => { const amount = Math.min(room, x.amount); room = sum([room, -amount]); return amount > 0 ? [{ ...x, amount }] : [] })
}
/** What the invoice of this draft would ask for. */
export const draftToPay = (s: Bills, d: Priced & Pick<Invoice, 'job' | 'kind'>) => sum([totalOf(d), ...creditsFor(s, d).map((c) => -c.amount)])
/** The work still to bill, one part for each tax rate, in the order of approval. The invoice form starts with the first. */
export function restsOf(s: Pick<State, 'estimates' | 'invoices'>, job: string) {
  let room = leftToBill(s, job) ?? 0
  const rate = (d: Pick<Invoice, 'taxRate'>) => d.taxRate || null, yes = approvedNow(s, job)
  return [...new Set(yes.map(rate))].flatMap((taxRate) => {
    const of = (rows: Pick<Invoice, 'taxRate' | 'amount'>[]) => rows.filter((x) => rate(x) === taxRate).map((x) => x.amount)
    const amount = Math.min(room, Math.max(0, sum([...of(yes), ...of(liveOf(s, job, 'work')).map((n) => -n)])))
    room = sum([room, -amount])
    return amount > 0 ? [{ job, kind: 'work' as const, amount, taxRate }] : []
  })
}
/** Everything that a screen says about the money of a job, with tax. `asked` is the total of its live invoices, `toAsk` is what no invoice asks for yet, with what is missing (`gapsOf`), and `left` is what the customer still has to pay. `paid` is all that came in, also on closed invoices, and `returned` is what went back out of it. */
export function moneyOf(s: Pick<State, 'estimates'> & Bills, o: Pick<Order, 'id' | 'settled' | 'stage'>) {
  const live = liveOf(s, o.id), closed = closedOf(s, o.id), price = priceOf(s, o.id), all = [...live, ...closed]
  const paid = sum(all.map((i) => paidOf(s.payments, i.id))), returned = sum(all.map((i) => paidOf(s.refunds, i.id))), owed = sum(live.map((i) => balanceOf(s.payments, i))), asked = sum(live.map(toPayOf))
  const open = openDeposits(s, o.id), deposits = sum(open.map((d) => d.amount))
  const toAsk = o.settled || o.stage === 'cancelled' ? 0 : sum([Math.max(0, sum([...restsOf(s, o.id).map(totalOf), -deposits])), ...gapsOf(s, o.id).map((d) => d.amount)])
  const over = Math.max(0, sum([paid, -returned, -Math.max(price ?? 0, sum([...liveOf(s, o.id, 'work').map(totalOf), ...open.filter((d) => d.paid).map((d) => d.amount)]))]))
  return { price, paid, returned, owed, asked, toAsk, left: sum([owed, toAsk]), over }
}
/** The estimate whose deposit nobody asked for yet. Null once the job has any live invoice, or one that closed with money. */
export const depositDue = (s: Pick<State, 'estimates' | 'invoices'>, job: string): Estimate | null => (liveOf(s, job).length || closedOf(s, job).length ? null : approvedNow(s, job).filter((e) => e.deposit).at(-1) ?? null)

/** The next number of the year: 2026-001 for an invoice, E2026-001 for an estimate. A voided one keeps its number, so none repeats. `rest` has the highest ones of the papers that are not in this copy. */
export function nextNumber(rows: { number: string | null }[], day: Day, letter = '', rest: State['rest'] = undefined) {
  const start = `${letter}${day.slice(0, 4)}-`
  const used = [...rows.map((r) => r.number), ...(rest?.numbers ?? [])].filter((n) => n?.startsWith(start)).map((n) => Number(n!.slice(start.length)))
  return `${start}${String(Math.max(0, ...used) + 1).padStart(3, '0')}`
}
/** The most that a deposit can ask for: what is left to bill, without what is missing from a closed invoice, because that is written again there. */
export const depositRoom = (s: Pick<State, 'estimates' | 'invoices' | 'payments' | 'refunds'>, o: Pick<Order, 'id' | 'settled' | 'stage'>) => sum([moneyOf(s, o).toAsk, ...gapsOf(s, o.id).map((d) => -d.amount)])
