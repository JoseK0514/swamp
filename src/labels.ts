import { byTime, visitsNow, type Need, type Only } from './domain/attention'
import { estimateState, invoiceState, type Billing, type EstimateState, type InvoiceState } from './domain/money'
import type { CrewOrder, Day, Estimate, Event, Folder, Invoice, Person, Task, Visit } from './domain/types'
import { dayOf } from './domain/time'
import { lateBy, unknownBy, waiting, type Phase } from './domain/work'
import type { FileFailure } from './files'
import { useLang } from './lang'
import { clashesWith } from './sheets/clash'
import { useStore } from './store'
import { usd, wordsFor } from './words'

/** input: the server refused a field. left: they no longer work in that company, but do in another one. */
export type Failure = FileFailure | 'photo' | 'noRoom' | 'input' | 'left'
/** What a line says, and if it is late. */
export interface Said { text: string; bad: boolean }

/** Every word that names a state, in one place. */
export function useLabels() {
  const { lang, tx } = useLang()
  const { view, today } = useStore()
  const locale = lang === 'es' ? 'es-US' : 'en-US'
  const format = (day: Day, how: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...how }).format(Date.parse(day))
  /** Due dates, decisions, holds and visits. */
  const words = wordsFor({ lang, view, today })
  const { short, names, hour, late } = words
  const phase: Record<Phase, string> = {
    quote: tx('Estimado', 'Estimate'),
    todo: tx('Por empezar', 'To do'),
    working: tx('En proceso', 'In progress'),
    review: tx('Por revisar', 'Ready to check'),
    done: tx('Terminado', 'Done'),
    cancelled: tx('Cancelado', 'Cancelled'),
  }
  const billing: Record<Billing, string> = { none: '', toBill: tx('Sin facturar', 'Not billed'), owed: tx('Por cobrar', 'Unpaid'), late: tx('Pago vencido', 'Payment overdue'), paid: tx('Pagado', 'Paid') }
  const estimate: Record<EstimateState, string> = {
    draft: tx('Borrador', 'Draft'), pending: tx('Sin respuesta', 'No answer yet'),
    approved: tx('Aprobado', 'Approved'), declined: tx('No aprobado', 'Declined'), withdrawn: tx('Retirado', 'Withdrawn'),
  }
  const invoice: Record<InvoiceState, string> = {
    draft: tx('Borrador', 'Draft'), sent: tx('Por cobrar', 'Unpaid'), partial: tx('Por cobrar', 'Unpaid'),
    late: tx('Vencida', 'Overdue'), paid: tx('Pagada', 'Paid'), void: tx('Anulada', 'Voided'),
  }
  const misread = tx('Algo está mal escrito o es demasiado largo.', 'Something is mistyped or too long.'), again = tx('Revisa la conexión e inténtalo otra vez.', 'Check your connection and try again.')
  const unsaved = (why: string) => `${tx('No se guardó.', 'Not saved.')} ${why}`
  const problem: Record<Failure, string> = {
    notAllowed: tx('No tienes permiso para cambiar esto.', 'You are not allowed to change this.'),
    gone: tx('Esto ya no existe o no es tuyo. Vuelve a cargar la página.', 'This is gone or isn’t yours. Reload the page.'),
    sameNumber: tx('Ese cliente ya tiene un trabajo con ese número.', 'That customer already has a job with that number.'),
    sameEmail: tx('Otra persona ya usa ese correo.', 'Someone else already uses that email.'),
    missing: tx('Falta algo. Revisa los campos.', 'Something is missing. Check the fields.'),
    input: unsaved(misread),
    locked: view.owner ? tx('No se puede cambiar. Hay una factura terminada, una respuesta anotada o trabajo ya hecho.', 'This can’t be changed. There is a finished invoice, a recorded answer or work already done.')
      : tx('Este trabajo ya terminó y no se puede cambiar.', 'This job is done and can’t be changed.'),
    tooMuch: tx('El pago pasa de lo que falta por pagar.', 'The payment is more than what is left to pay.'),
    lastOwner: tx('Tiene que quedar al menos un dueño activo con correo.', 'At least one active owner with an email must remain.'),
    ownAccess: tx('Tu propio correo y tu acceso los cambia otro dueño, para que no te quedes fuera.', 'Another owner has to change your own email and access, so you don’t get locked out.'),
    future: tx('La fecha no puede ser después de hoy.', 'The date can’t be after today.'),
    early: tx('La respuesta no puede ser antes de la fecha del estimado.', 'The answer can’t be before the date of the estimate.'),
    waiting: tx('El cliente todavía no ha aprobado este trabajo.', 'The customer hasn’t approved this job yet.'),
    past: tx('La fecha no puede ser antes de hoy.', 'The date can’t be before today.'),
    beforeOrder: tx('La fecha límite no puede ser antes de la fecha de la orden.', 'The due date can’t be before the order date.'),
    reason: tx('Escoge por qué cambia la fecha.', 'Choose why the date changes.'),
    checkDay: tx('Escoge un día desde mañana hasta dentro de un año.', 'Choose a day from tomorrow to a year from now.'),
    changed: tx('Otra persona lo cambió mientras tanto. Míralo otra vez antes de cambiarlo.', 'Somebody else changed it in the meantime. Look at it again before you change it.'),
    pending: tx('Ya hay un estimado sin respuesta. Anota esa respuesta primero.', 'Another estimate has no answer yet. Record that answer first.'),
    offline: unsaved(again),
    left: tx('Ya no trabajas en ese negocio.', 'You no longer work in that business.'),
    'signed-out': tx('Tu sesión venció. Entra otra vez.', 'Your session ended. Sign in again.'),
    fileType: tx('Ese tipo de archivo no se puede guardar. Usa PDF, JPG, PNG, WEBP, HEIC, DOCX, XLSX, CSV, TXT, DWG, DXF o ZIP.', 'That type of file can’t be saved. Use PDF, JPG, PNG, WEBP, HEIC, DOCX, XLSX, CSV, TXT, DWG, DXF or ZIP.'),
    fileSize: tx('El archivo está vacío o pasa de 25 MB.', 'The file is empty or over 25 MB.'),
    full: tx('Se llenó el espacio de 2 GB. Borra archivos que no uses.', 'Your 2 GB of space is full. Delete files you don’t use.'),
    notSent: tx('El archivo no llegó completo. Inténtalo otra vez.', 'The file didn’t arrive whole. Try again.'),
    noStorage: tx('Este sitio todavía no puede guardar archivos.', 'This site can’t keep files yet.'),
    stopped: tx('Detuviste el envío.', 'You stopped the upload.'),
    photo: tx('Una foto no se pudo guardar. Inténtalo otra vez.', 'A photo could not be saved. Try again.'),
    noRoom: tx('No caben más fotos. Quita las nuevas y guarda otra vez.', 'There’s no room for more photos. Remove the new ones and save again.'),
  }
  /** The same, after words that already say it was not saved. */
  const reason: Record<Failure, string> = { ...problem, input: misread, offline: again }
  const folder: Record<Folder, string> = { plans: tx('Planos', 'Plans'), permits: tx('Permisos', 'Permits'), contracts: tx('Contratos', 'Contracts'), receipts: tx('Recibos', 'Receipts'), photos: tx('Fotos', 'Photos'), other: tx('Otros', 'Other') }
  const role: Record<Person['role'], string> = { owner: tx('Dueño', 'Owner'), manager: tx('Encargado', 'Manager'), crew: tx('Equipo', 'Crew') }
  const roleAbout: Record<Person['role'], string> = { owner: tx('Dueño: ve todo', 'Owner: sees everything'), manager: tx('Encargado: crea, asigna y cambia todos los trabajos, sin ver precios', 'Manager: creates, assigns and changes all jobs, without seeing prices'), crew: tx('Equipo: ve sus trabajos, sin precios', 'Crew: sees their jobs, without prices') }
  const inZone = (at: string, how: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: view.zone, ...how }).format(Date.parse(at))
  /** What somebody did, to read after their name. */
  const event = (e: Event): string => {
    switch (e.code) {
      case 'created': return tx('creó el trabajo', 'created the job')
      case 'moved': return tx(`lo pasó a ${phase[e.to]}`, `moved it to ${phase[e.to]}`)
      case 'hold': return words.holdEvent(e)
      case 'due': return words.dueEvent(e)
      case 'crew': return [e.added.length && tx(`añadió a ${names(e.added)}`, `added ${names(e.added)}`), e.removed.length && tx(`quitó a ${names(e.removed)}`, `removed ${names(e.removed)}`)].filter(Boolean).join(tx(' y ', ' and '))
      case 'off': return tx(`quitó a ${names(e.people)} de la visita del ${short(e.day)}`, `took ${names(e.people)} off the ${short(e.day)} visit`)
      case 'task': return e.done ? tx(`terminó “${e.what}”`, `finished “${e.what}”`) : tx(`abrió otra vez “${e.what}”`, `reopened “${e.what}”`)
      case 'visit': return tx(`escribió el informe de la visita del ${short(e.day)}`, `reported the ${short(e.day)} visit`)
      case 'file': return e.removed ? tx(`borró ${e.name}`, `deleted ${e.name}`) : tx(`añadió ${e.name}`, `added ${e.name}`)
      case 'estimate': return tx(`terminó el estimado ${e.number} por ${usd(e.total)}`, `finished estimate ${e.number} for ${usd(e.total)}`)
      case 'answer': return e.answer === 'approved' ? tx(`anotó que aprobaron el estimado ${e.number}`, `recorded that estimate ${e.number} was approved`) : e.answer === 'declined' ? tx(`anotó que no aprobaron el estimado ${e.number}`, `recorded that estimate ${e.number} was declined`) : e.answer ? tx(`retiró el estimado ${e.number}`, `withdrew estimate ${e.number}`) : tx(`borró la respuesta del estimado ${e.number}`, `cleared the answer to estimate ${e.number}`)
      case 'invoice': return e.void ? tx(`anuló la factura ${e.number}`, `voided invoice ${e.number}`) : tx(`terminó la factura ${e.number} por ${usd(e.total)}`, `finished invoice ${e.number} for ${usd(e.total)}`)
      case 'payment': return e.removed ? tx(`quitó un pago de ${usd(e.amount)} de la factura ${e.number}`, `removed a ${usd(e.amount)} payment from invoice ${e.number}`) : tx(`anotó un pago de ${usd(e.amount)} a la factura ${e.number}`, `recorded a ${usd(e.amount)} payment on invoice ${e.number}`)
    }
  }
  /** What a job in Estimate waits for. The crew never learns about the estimates. */
  const waitsFor = (job: Pick<CrewOrder, 'id'>): string => {
    if (!view.owner) return tx('El cliente no lo ha aprobado', 'The customer hasn’t approved it')
    const all = view.owner.estimates.filter((e) => e.job === job.id), last = all.filter((e) => e.sent).at(-1)
    if (last && !last.answer) return tx(`Terminado el ${short(last.sent!)}, sin respuesta`, `Finished ${short(last.sent!)}, no answer yet`)
    if (all.some((e) => !e.sent)) return tx('Falta terminar el estimado', 'Finish the estimate')
    return last?.answer === 'declined' ? tx(`No aprobado el ${short(last.answered!)}`, `Declined ${short(last.answered!)}`) : tx('Falta el estimado', 'Needs an estimate')
  }
  /** When a job is due. Red only while somebody still works on it. Null without a date. */
  const due = (job: CrewOrder): Said | null => {
    if (job.closed) return { text: job.stage === 'cancelled' ? tx(`Cancelado el ${short(job.closed)}`, `Cancelled ${short(job.closed)}`) : tx(`Terminado el ${short(job.closed)}`, `Done ${short(job.closed)}`), bad: false }
    if (!job.due) return null
    if (waiting(job)) return { text: words.dueOf(job)!.text, bad: false }
    // Until somebody writes the report, nobody knows if it was finished in time.
    if (unknownBy(view, job, today)) return { text: words.wasDue(job.due), bad: false }
    const days = lateBy(view, job, today)
    return { text: days ? `${short(job.due)}, ${late(days)}` : short(job.due), bad: days > 0 && job.stage === 'open' }
  }
  const taskDay = (t: Pick<Task, 'done' | 'due'>): Said | null => t.done ? { text: tx(`hecha ${short(t.done)}`, `done ${short(t.done)}`), bad: false }
    : t.due ? { text: t.due === today ? tx('para hoy', 'due today') : t.due < today ? tx(`era para el ${short(t.due)}`, `was due ${short(t.due)}`) : tx(`para el ${short(t.due)}`, `due ${short(t.due)}`), bad: t.due < today } : null
  const estimateLine = (e: Estimate): string => {
    const state = estimateState(e)
    if (state === 'pending') return tx(`Sin respuesta desde el ${short(e.sent!)}`, `No answer since ${short(e.sent!)}`)
    return state === 'draft' || !e.answered ? estimate[state] : `${estimate[state]}${tx(' el', '')} ${short(e.answered)}`
  }
  const invoiceLine = (i: Invoice): Said => {
    const state = invoiceState(view.owner?.payments ?? [], i, today)
    if (state === 'late') return { text: tx(`Venció el ${short(i.due!)}`, `Was due ${short(i.due!)}`), bad: true }
    return { text: (state === 'sent' || state === 'partial') && i.due ? `${invoice[state]}, ${tx('vence', 'due')} ${short(i.due)}` : invoice[state], bad: false }
  }
  /** The title of Jobs with only some of them. */
  const only: Record<Only, string> = { ...words.grouped, noDate: tx('Sin fecha límite', 'No due date') }
  /** In the form of a visit: who is already somewhere else at that time, and where. `id` is the visit in the form. */
  const alreadyAt = (n: Extract<Need, { why: 'clash' }>, id: string) => {
    const other = words.about(n.jobs[n.visits[0] === id ? 1 : 0]), many = n.people.length > 1
    return tx(`${names(n.people)} ya ${many ? 'tienen' : 'tiene'} otra visita a esa hora: ${other}.`, `${names(n.people)} already ${many ? 'have' : 'has'} another visit at that time: ${other}.`)
  }
  return {
    words, only, alreadyAt, waitsFor, due, taskDay, estimateLine, invoiceLine, role, roleAbout,
    /** The day to look again at a job on hold. */
    checkOn: (day: Day) => tx(`Se revisa el ${short(day)}`, `Check on ${short(day)}`),
    /** Before a job goes to be checked or closed: the visits that are still to come. Closed, it leaves the schedule. */
    openVisits: (all: Visit[], closing: boolean) => { const days = words.visitDays(all).replace(/\.$/, ''), many = all.length > 1; return closing ? tx(`${many ? 'Tiene visitas planeadas' : 'Tiene una visita planeada'}: ${days}. ${many ? 'Salen' : 'Sale'} de la agenda.`, `It has ${many ? 'visits' : 'a visit'} planned: ${days}. ${many ? 'They come' : 'It comes'} off the schedule.`) : tx(`${many ? 'Tiene visitas planeadas' : 'Tiene una visita planeada'}: ${days}.`, `It has ${many ? 'visits' : 'a visit'} planned: ${days}.`) },
    /** In the form of a visit, what somebody already has that day: "Free that day" or "7:00 AM, Repair the door". `clash`: at the same time. */
    dayFor: (id: string, visit: Pick<Visit, 'id' | 'job' | 'day'> & { time: string }): { text: string; clash: boolean } | null => {
      if (!visit.day || visit.day < today) return null
      const all = visitsNow(view).filter((v) => v.id !== visit.id && v.day === visit.day && v.report === null && v.people.includes(id)).sort(byTime), clash = clashesWith(view, { ...visit, people: [id] }, today).flatMap((c) => c.visits), same = all.filter((v) => clash.includes(v.id))
      const said = (v: Visit) => `${v.time ? hour(v.time) : tx('sin hora', 'any time')}, ${view.orders.find((o) => o.id === v.job)!.title}`
      return same.length ? { text: tx(`Ya tiene otra visita a esa hora: ${said(same[0])}`, `Already has another visit at that time: ${said(same[0])}`), clash: true } : { text: all.length ? tx(`También va: ${all.map(said).join('; ')}`, `Also goes: ${all.map(said).join('; ')}`) : tx('Libre ese día', 'Free that day'), clash: false }
    },
    openTasks: (n: number) => (n === 1 ? tx('Queda 1 tarea sin terminar.', '1 task is still open.') : tx(`Quedan ${n} tareas sin terminar.`, `${n} tasks are still open.`)),
    phase, billing, estimate, invoice, problem, reason, folder, names, event, short, late,
    /** A moment in the zone of the company: the hour today, the date before. */
    when: (at: string) => (dayOf(Date.parse(at), view.zone) === today ? inZone(at, { hour: 'numeric', minute: '2-digit' }) : inZone(at, { day: 'numeric', month: 'short' })),
    weekday: (day: Day) => `${format(day, { weekday: 'short' })} ${format(day, { day: 'numeric' })}`,
    full: (day: Day) => format(day, { weekday: 'long', day: 'numeric', month: 'long' }),
    withYear: (day: Day) => format(day, { day: 'numeric', month: 'short', year: 'numeric' }),
    hour,
  }
}
export { usd }
/** The number and the name of a job. The number can be empty. */
export const titleOf = (o: Pick<CrewOrder, 'number' | 'title'>) => [o.number, o.title].filter(Boolean).join(', ')
export const addressOf = (p: { address: string; town: string; state: string; zip: string }) => [p.address, p.town, [p.state, p.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')
export const sizeOf = (bytes: number) => (bytes >= 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)
