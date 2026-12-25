import { invoiceState, paidOf, sum, totalOf, type EstimateState, type InvoiceState } from './domain/money.ts'
import type { Day, Invoice, State } from './domain/types.ts'
import type { Phase } from './domain/work.ts'
import { usd } from './paperWords.ts'

/** The words of where a job, an estimate and an invoice stand. The screens and the download use the same ones. */
export const statesFor = (tx: (es: string, en: string) => string) => ({
  phase: {
    quote: tx('Estimado', 'Estimate'),
    todo: tx('Por empezar', 'To do'),
    working: tx('En proceso', 'In progress'),
    review: tx('Por revisar', 'Ready to check'),
    done: tx('Terminado', 'Done'),
    cancelled: tx('Cancelado', 'Cancelled'),
  } satisfies Record<Phase, string>,
  estimate: {
    draft: tx('Borrador', 'Draft'), pending: tx('Sin respuesta', 'No answer yet'),
    expired: tx('Venció', 'Expired'), replaced: tx('Reemplazado', 'Replaced'),
    approved: tx('Aprobado', 'Approved'), changes: tx('Pidieron cambios', 'Changes requested'), declined: tx('No aprobado', 'Declined'), withdrawn: tx('Retirado', 'Withdrawn'),
  } satisfies Record<EstimateState, string>,
  invoice: {
    draft: tx('Borrador', 'Draft'), sent: tx('Por cobrar', 'Unpaid'), partial: tx('Por cobrar', 'Unpaid'),
    late: tx('Vencida', 'Overdue'), covered: tx('Cubierta por el depósito', 'Covered by the deposit'), paid: tx('Pagada', 'Paid'), closed: tx('Cerrada', 'Closed'), void: tx('Anulada', 'Voided'),
  } satisfies Record<InvoiceState, string>,
})

/** An invoice that asks for nothing more, as History in Money shows it. `kept` is what the company received on it and did not give back, so a voided or covered one has 0. `of` is its total, when that is another amount. Null for a draft and for one that somebody owes. */
export function endOf(tx: (es: string, en: string) => string, i: Invoice, { payments, refunds }: Pick<State, 'payments' | 'refunds'>, today: Day): { kept: number; of: number | null; text: string } | null {
  const state = invoiceState(payments, i, today), words = statesFor(tx).invoice
  if (state !== 'paid' && state !== 'covered' && state !== 'closed' && state !== 'void') return null
  const paid = paidOf(payments, i.id), back = paidOf(refunds, i.id), kept = sum([paid, -back]), total = totalOf(i)
  // Money that another invoice received counts there, and here only the words name it.
  const credits = i.paper?.credits ?? [], credit = usd(sum(credits.map((c) => c.amount))), closed = credits.some((c) => c.paid)
  const how = {
    void: words.void,
    covered: closed ? tx('Cubierta por otra factura', 'Covered by another invoice') : words.covered,
    paid: !credits.length ? words.paid : closed ? tx(`Pagada, sin contar ${credit} de otra factura`, `Paid, not counting ${credit} on another invoice`) : tx(`Pagada, sin contar el depósito de ${credit}`, `Paid, not counting the ${credit} deposit`),
    closed: back ? tx(`Cerrada con ${usd(paid)} pagados`, `Closed with ${usd(paid)} paid`) : tx('Cerrada con una parte pagada', 'Closed with a part paid'),
  }[state]
  // With a deposit in the words, "all of it" would say that the deposit went back too.
  const returned = !back ? '' : kept <= 0 && !(state === 'paid' && credits.length) ? tx('. Devolviste todo', '. You returned all of it') : tx(`. Devolviste ${usd(back)}`, `. You returned ${usd(back)}`)
  return { kept, of: kept === total ? null : total, text: how + returned }
}
