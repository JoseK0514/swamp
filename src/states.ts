import type { EstimateState, InvoiceState } from './domain/money.ts'
import type { Phase } from './domain/work.ts'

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
