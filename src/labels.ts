import type { Billing, EstimateState, InvoiceState } from './domain/money'
import type { Day, Event, Folder } from './domain/types'
import { dayOf } from './domain/time'
import type { Clock, Phase } from './domain/work'
import type { FileFailure } from './files'
import { useLang } from './lang'
import { useStore } from './store'

export type Failure = FileFailure | 'photo'

/** Every word that names a state, in one place. */
export function useLabels() {
  const { lang, tx } = useLang()
  const { view, today } = useStore()
  const locale = lang === 'es' ? 'es-US' : 'en-US'
  const format = (day: Day, how: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...how }).format(Date.parse(day))
  const phase: Record<Phase, string> = {
    quote: tx('Por aprobar', 'Needs approval'),
    todo: tx('Por empezar', 'To do'),
    working: tx('En proceso', 'In progress'),
    review: tx('Por revisar', 'To review'),
    done: tx('Terminado', 'Done'),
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
    sameNumber: tx('Ya hay un trabajo con ese número.', 'Another job already has that number.'),
    sameEmail: tx('Otra persona ya usa ese correo.', 'Someone else already uses that email.'),
    missing: tx('Falta algo. Revisa los campos.', 'Something is missing. Check the fields.'),
    locked: tx('Esto ya está cerrado y no se puede cambiar así.', 'This is closed and can’t be changed this way.'),
    tooMuch: tx('El pago es mayor que el balance.', 'The payment is larger than the balance.'),
    lastOwner: tx('Tiene que quedar al menos un dueño activo con correo.', 'At least one active owner with an email must remain.'),
    future: tx('La fecha no puede ser después de hoy.', 'The date can’t be after today.'),
    early: tx('La respuesta no puede ser antes del día en que se envió.', 'The answer can’t be before the day it was sent.'),
    waiting: tx('El cliente todavía no ha aprobado este trabajo.', 'The customer hasn’t approved this job yet.'),
    pending: tx('Ya hay un estimado esperando respuesta. Anota esa respuesta primero.', 'An estimate is already awaiting an answer. Record that answer first.'),
    offline: tx('No se guardó. Revisa la conexión e inténtalo otra vez.', 'Not saved. Check your connection and try again.'),
    'signed-out': tx('Tu sesión venció. Entra otra vez.', 'Your session ended. Sign in again.'),
    fileType: tx('Ese tipo de archivo no se puede guardar. Usa PDF, foto, Word, Excel o un plano.', 'We can’t keep that type of file. Use a PDF, a picture, Word, Excel or a plan.'),
    fileSize: tx('El archivo pasa de 25 MB.', 'The file is over 25 MB.'),
    full: tx('Se llenó el espacio de 2 GB. Borra archivos que no uses.', 'Your 2 GB of space is full. Delete files you don’t use.'),
    notSent: tx('El archivo no llegó completo. Inténtalo otra vez.', 'The file didn’t arrive whole. Try again.'),
    noStorage: tx('Este sitio todavía no puede guardar archivos.', 'This site can’t keep files yet.'),
    stopped: tx('Detuviste el envío.', 'You stopped the upload.'),
    photo: tx('Una foto no se pudo guardar. Inténtalo otra vez.', 'A photo could not be saved. Try again.'),
  }
  const folder: Record<Folder, string> = { plans: tx('Planos', 'Plans'), permits: tx('Permisos', 'Permits'), contracts: tx('Contratos', 'Contracts'), receipts: tx('Recibos', 'Receipts'), photos: tx('Fotos', 'Photos'), other: tx('Otros', 'Other') }
  const names = (ids: string[]) => new Intl.ListFormat(locale).format(ids.map((id) => view.people.find((p) => p.id === id)?.name.split(' ')[0] ?? tx('alguien', 'someone')))
  const short = (day: Day) => format(day, { day: 'numeric', month: 'short' })
  const inZone = (at: string, how: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: view.zone, ...how }).format(Date.parse(at))
  /** What somebody did, to read after their name. */
  const event = (e: Event): string => {
    switch (e.code) {
      case 'created': return tx('creó el trabajo', 'created the job')
      case 'moved': return tx(`lo pasó a ${phase[e.to]}`, `moved it to ${phase[e.to]}`)
      case 'hold': return e.hold ? tx(`lo detuvo: ${e.hold}`, `put it on hold: ${e.hold}`) : tx('lo reanudó', 'took it off hold')
      case 'crew': return [e.added.length && tx(`añadió a ${names(e.added)}`, `added ${names(e.added)}`), e.removed.length && tx(`quitó a ${names(e.removed)}`, `removed ${names(e.removed)}`)].filter(Boolean).join(tx(' y ', ' and '))
      case 'task': return e.done ? tx(`terminó “${e.what}”`, `finished “${e.what}”`) : tx(`abrió otra vez “${e.what}”`, `reopened “${e.what}”`)
      case 'visit': return tx(`escribió el reporte de la visita del ${short(e.day)}`, `reported the ${short(e.day)} visit`)
      case 'file': return e.removed ? tx(`borró ${e.name}`, `deleted ${e.name}`) : tx(`añadió ${e.name}`, `added ${e.name}`)
      case 'estimate': return tx(`envió el estimado ${e.number} por ${usd(e.total)}`, `sent estimate ${e.number} for ${usd(e.total)}`)
      case 'answer': return e.answer === 'approved' ? tx(`anotó que aprobaron el estimado ${e.number}`, `recorded that estimate ${e.number} was approved`) : e.answer === 'declined' ? tx(`anotó que no aprobaron el estimado ${e.number}`, `recorded that estimate ${e.number} was declined`) : e.answer ? tx(`retiró el estimado ${e.number}`, `withdrew estimate ${e.number}`) : tx(`borró la respuesta del estimado ${e.number}`, `cleared the answer to estimate ${e.number}`)
      case 'invoice': return e.void ? tx(`anuló la factura ${e.number}`, `voided invoice ${e.number}`) : tx(`envió la factura ${e.number} por ${usd(e.total)}`, `sent invoice ${e.number} for ${usd(e.total)}`)
      case 'payment': return e.removed ? tx(`quitó un pago de ${usd(e.amount)} de la factura ${e.number}`, `removed a ${usd(e.amount)} payment from invoice ${e.number}`) : tx(`anotó un pago de ${usd(e.amount)} a la factura ${e.number}`, `recorded a ${usd(e.amount)} payment on invoice ${e.number}`)
    }
  }
  return {
    phase, billing, estimate, invoice, problem, folder, names, event, short,
    /** A moment in the zone of the company: the hour today, the date before. */
    when: (at: string) => (dayOf(Date.parse(at), view.zone) === today ? inZone(at, { hour: 'numeric', minute: '2-digit' }) : inZone(at, { day: 'numeric', month: 'short' })),
    weekday: (day: Day) => `${format(day, { weekday: 'short' })} ${format(day, { day: 'numeric' })}`,
    full: (day: Day) => format(day, { weekday: 'long', day: 'numeric', month: 'long' }),
    withYear: (day: Day) => format(day, { day: 'numeric', month: 'short', year: 'numeric' }),
    hour: (time: string) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).format(Date.parse(`2026-01-01T${time}:00Z`)),
    clock: (c: Clock, bare = false) => (c.late ? tx(`${c.late} ${c.late === 1 ? 'día' : 'días'} de atraso`, `${c.late} ${c.late === 1 ? 'day' : 'days'} late`) : bare ? short(c.end) : tx(`Para el ${short(c.end)}`, `Due ${short(c.end)}`)),
  }
}
export const usd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n)
export const addressOf = (p: { address: string; town: string; state: string; zip: string }) => [p.address, p.town, [p.state, p.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')
export const sizeOf = (bytes: number) => (bytes >= 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)
