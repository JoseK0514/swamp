import type { Billing, EstimateState, InvoiceState } from './domain/money'
import type { Day, Problem } from './domain/types'
import type { Clock, Phase } from './domain/work'
import { useLang } from './lang'

export type Failure = Problem | 'offline' | 'signed-out' | 'photo'

/** Every word that names a state, in one place. */
export function useLabels() {
  const { lang, tx } = useLang()
  const locale = lang === 'es' ? 'es-PR' : 'en-US'
  const format = (day: Day, how: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...how }).format(Date.parse(day))
  const phase: Record<Phase, string> = {
    quote: tx('Por aprobar', 'Awaiting approval'),
    todo: tx('Por empezar', 'Not started'),
    working: tx('En proceso', 'In progress'),
    review: tx('Por revisar', 'To review'),
    done: tx('Terminado', 'Finished'),
    cancelled: tx('Cancelado', 'Cancelled'),
  }
  const billing: Record<Billing, string> = { none: '', toBill: tx('Sin facturar', 'Not billed'), owed: tx('Por cobrar', 'Owed'), late: tx('Pago vencido', 'Overdue'), paid: tx('Pagado', 'Paid') }
  const estimate: Record<EstimateState, string> = {
    draft: tx('Borrador', 'Draft'), pending: tx('Esperando respuesta', 'Awaiting answer'),
    approved: tx('Aprobado', 'Approved'), declined: tx('No aprobado', 'Declined'), withdrawn: tx('Retirado', 'Withdrawn'),
  }
  const invoice: Record<InvoiceState, string> = {
    draft: tx('Borrador', 'Draft'), sent: tx('Enviada', 'Sent'), partial: tx('Pago parcial', 'Partly paid'),
    late: tx('Vencida', 'Overdue'), paid: tx('Pagada', 'Paid'), void: tx('Anulada', 'Voided'),
  }
  const problem: Record<Failure, string> = {
    notAllowed: tx('No tienes permiso para cambiar esto.', 'You are not allowed to change this.'),
    gone: tx('Esto ya no existe o no es tuyo. Vuelve a cargar la página.', 'This is gone or isn’t yours. Reload the page.'),
    sameNumber: tx('Ya hay una orden con ese número.', 'There is already an order with that number.'),
    sameEmail: tx('Otra persona ya usa ese correo.', 'Someone else already uses that email.'),
    missing: tx('Falta algo. Revisa los campos.', 'Something is missing. Check the fields.'),
    locked: tx('Esto ya está cerrado y no se puede cambiar así.', 'This is closed and can’t be changed this way.'),
    tooMuch: tx('El pago es mayor que el balance.', 'The payment is larger than the balance.'),
    lastOwner: tx('Tiene que quedar al menos un dueño activo con correo.', 'At least one active owner with an email must remain.'),
    future: tx('La fecha no puede ser después de hoy.', 'The date can’t be after today.'),
    early: tx('La respuesta no puede ser antes del día en que se envió.', 'The answer can’t be before the day it was sent.'),
    waiting: tx('El cliente todavía no ha aprobado este trabajo.', 'The client has not approved this job yet.'),
    pending: tx('Ya hay un estimado esperando respuesta. Anota esa respuesta primero.', 'An estimate is already awaiting an answer. Record that answer first.'),
    offline: tx('No se guardó. Revisa la conexión e inténtalo otra vez.', 'Not saved. Check your connection and try again.'),
    'signed-out': tx('Tu sesión venció. Entra otra vez.', 'Your session ended. Sign in again.'),
    photo: tx('Una foto no se pudo guardar. Inténtalo otra vez.', 'A photo could not be saved. Try again.'),
  }
  return {
    phase, billing, estimate, invoice, problem,
    short: (day: Day) => format(day, { day: 'numeric', month: 'short' }).replace(' de ', ' '),
    full: (day: Day) => format(day, { weekday: 'long', day: 'numeric', month: 'long' }),
    withYear: (day: Day) => format(day, { day: 'numeric', month: 'short', year: 'numeric' }).replaceAll(' de ', ' '),
    hour: (time: string) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).format(Date.parse(`2026-01-01T${time}:00Z`)),
    clock: (c: Clock) => (c.late ? tx(`${c.late} ${c.late === 1 ? 'día' : 'días'} de atraso`, `${c.late} ${c.late === 1 ? 'day' : 'days'} late`) : tx(`Día ${c.day} de ${c.days}`, `Day ${c.day} of ${c.days}`)),
  }
}
export const usd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n)
