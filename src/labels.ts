import { byTime, visitsNow, type Need, type Only } from './domain/attention'
import { estimateState, finishedOf, invoiceState, type Billing } from './domain/money'
import { linkOf, type LinkState } from './domain/paper'
import type { CrewOrder, Day, Event, Folder, Invoice, Note, Person, State, Task, Visit } from './domain/types'
import { dayOf, zoneOf } from './domain/time'
import { alone, lateBy, unknownBy, waiting } from './domain/work'
import type { FileFailure } from './files'
import { useLang } from './lang'
import { clashesWith } from './sheets/clash'
import { endOf, statesFor } from './states'
import { useStore } from './store'
import { usd, wordsFor } from './words'

/** noExport, bigExport: the download of an owner could not be prepared, or is too big. input: the server refused a field. left: they no longer work in that company, but do in another one. */
export type Failure = FileFailure | 'photo' | 'noRoom' | 'input' | 'left' | 'noExport' | 'bigExport'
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
  const { phase, estimate, invoice } = statesFor(tx)
  const billing: Record<Billing, string> = { none: '', toBill: tx('Sin facturar', 'Not billed'), owed: tx('Por cobrar', 'Unpaid'), late: tx('Pago vencido', 'Payment overdue'), part: tx('Pagado en parte', 'Partly paid'), paid: tx('Pagado', 'Paid') }
  /** Where an estimate without an answer, or an invoice that somebody owes, stands with its customer. Each only when it is true. */
  const link = (state: LinkState, of: 'estimate' | 'invoice'): string => {
    const a = of === 'invoice'
    return state === 'opened' ? tx(a ? 'Abierta' : 'Abierto', 'Opened') : state === 'shared' ? tx(a ? 'Compartida' : 'Compartido', 'Shared') : tx(a ? 'Terminada' : 'Terminado', 'Finished')
  }
  const misread = tx('Algo está mal escrito o es demasiado largo.', 'Something is mistyped or too long.'), again = tx('Revisa la conexión e inténtalo otra vez.', 'Check your connection and try again.')
  const unsaved = (why: string) => `${tx('No se guardó.', 'Not saved.')} ${why}`
  const problem: Record<Failure, string> = {
    notAllowed: tx('No tienes permiso para cambiar esto.', 'You are not allowed to change this.'),
    gone: tx('Esto ya no existe o no es tuyo. Vuelve a cargar la página.', 'This is gone or isn’t yours. Reload the page.'),
    sameNumber: tx('Ese cliente ya tiene un trabajo con ese número.', 'That customer already has a job with that number.'),
    sameEmail: tx('Otra persona ya usa ese correo.', 'Someone else already uses that email.'),
    noExport: `${tx('No se pudo preparar la descarga.', 'The download couldn’t be prepared.')} ${again}`,
    bigExport: tx('Es demasiado para una sola descarga. Escoge un año.', 'That is too much for one download. Choose one year.'),
    missing: tx('Falta algo. Revisa los campos.', 'Something is missing. Check the fields.'),
    input: unsaved(misread),
    locked: view.owner ? tx('No se puede cambiar. Hay una factura terminada, una respuesta anotada o trabajo ya hecho.', 'This can’t be changed. There is a finished invoice, a recorded answer or work already done.')
      : tx('Este trabajo ya terminó y no se puede cambiar.', 'This job is done and can’t be changed.'),
    tooMuch: tx('El pago pasa de lo que falta por pagar.', 'The payment is more than what is left to pay.'),
    stillOwed: tx('Todavía falta por pagar de esta factura. Ciérrala con lo pagado y luego anota la devolución.', 'Part of this invoice is still unpaid. Close it with what was paid, and then record the refund.'),
    overRefund: tx('La devolución pasa de lo que recibiste.', 'The refund is more than what you received.'),
    usedOwed: tx('Otra factura ya resta ese dinero y todavía falta por pagar. Espera a que la paguen, o anúlala o ciérrala primero.', 'Another invoice already subtracts that money and is still unpaid. Wait until it is paid, or void it or close it first.'),
    creditBack: tx('Esta factura resta un dinero que ya devolviste. Quita esa devolución primero.', 'This invoice subtracts money that you already returned. Remove that refund first.'),
    refunded: tx('Ya anotaste una devolución de ese dinero. Quítala primero.', 'You already recorded a refund of that money. Remove it first.'),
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
    total: tx('Algo cambió. Revisa el total otra vez.', 'Something changed. Check the total again.'),
    choose: tx('Escoge si reemplaza o se suma.', 'Choose if it replaces or adds up.'),
    highDeposit: tx('El depósito es más de lo que falta por pedir.', 'The deposit is more than what is left to ask for.'),
    badDates: tx('Esa fecha no puede ser antes de la del papel ni de la del último estimado.', 'That date can’t be before the paper’s or the last estimate’s.'),
    again: tx('Ya hay un pago igual ese día.', 'There is already an equal payment that day.'),
    credited: tx('Otra factura ya resta este dinero. Anula esa primero.', 'Another invoice already subtracts this money. Void that one first.'),
    depositOpen: tx('Hay un depósito sin restar. Haz primero la factura del trabajo.', 'A deposit has not been subtracted. Create the invoice for the work first.'),
    offline: unsaved(again),
    left: tx('Ya no trabajas en ese negocio.', 'You no longer work in that business.'),
    'signed-out': tx('Tu sesión venció. Entra otra vez.', 'Your session ended. Sign in again.'),
    fileType: tx('Ese tipo de archivo no se puede guardar. Usa PDF, JPG, PNG, WEBP, HEIC, DOCX, XLSX, CSV, TXT, DWG, DXF o ZIP.', 'That type of file can’t be saved. Use PDF, JPG, PNG, WEBP, HEIC, DOCX, XLSX, CSV, TXT, DWG, DXF or ZIP.'),
    fileSize: tx('El archivo está vacío o pasa de 25 MB.', 'The file is empty or over 25 MB.'),
    full: view.owner ? tx('No cabe. Borra archivos que ya no necesites, y mira el espacio en Ajustes.', 'It doesn’t fit. Delete files you no longer need, and see the space in Settings.')
      : tx('No cabe, porque se llenó el espacio del negocio. Avisa al dueño.', 'It doesn’t fit, because the business ran out of space. Tell the owner.'),
    notSent: tx('El archivo no llegó completo. Inténtalo otra vez.', 'The file didn’t arrive whole. Try again.'),
    noStorage: tx('Este sitio todavía no puede guardar archivos.', 'This site can’t keep files yet.'),
    stopped: tx('Detuviste el envío.', 'You stopped the upload.'),
    photo: tx('Una foto no se pudo guardar. Inténtalo otra vez.', 'A photo could not be saved. Try again.'),
    noRoom: tx('No queda espacio para más fotos.', 'There’s no space left for more photos.') + ' ' + (view.owner ? tx('Quita las nuevas y guarda. En Ajustes dice qué hacer.', 'Remove the new ones and save. Settings says what to do.') : tx('Quita las nuevas, guarda y avisa al dueño.', 'Remove the new ones, save, and tell the owner.')),
  }
  /** The same, after words that already say it was not saved. */
  const reason: Record<Failure, string> = { ...problem, input: misread, offline: again }
  const folder: Record<Folder, string> = { plans: tx('Planos', 'Plans'), permits: tx('Permisos', 'Permits'), contracts: tx('Contratos', 'Contracts'), receipts: tx('Recibos', 'Receipts'), photos: tx('Fotos', 'Photos'), other: tx('Otros', 'Other') }
  const role: Record<Person['role'], string> = { owner: tx('Dueño', 'Owner'), manager: tx('Encargado', 'Manager'), crew: tx('Equipo', 'Crew') }
  const roleAbout: Record<Person['role'], string> = { owner: tx('Dueño: ve todo', 'Owner: sees everything'), manager: tx('Encargado: crea, asigna y cambia todos los trabajos, sin ver precios', 'Manager: creates, assigns and changes all jobs, without seeing prices'), crew: tx('Equipo: ve sus trabajos, sin precios', 'Crew: sees their jobs, without prices') }
  const inZone = (at: string, how: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: view.zone, ...how }).format(Date.parse(at))
  /** What somebody did, to read after their name. `by` is false when nobody did it by hand. */
  const event = (e: Event, by = true): string => {
    switch (e.code) {
      case 'created': return tx('creó el trabajo', 'created the job')
      case 'moved': return by ? tx(`lo pasó a ${phase[e.to]}`, `moved it to ${phase[e.to]}`) : tx(`Pasó a ${phase[e.to]}`, `Moved to ${phase[e.to]}`)
      case 'hold': return words.holdEvent(e)
      case 'due': return words.dueEvent(e)
      case 'crew': return [e.added.length && tx(`añadió a ${names(e.added)}`, `added ${names(e.added)}`), e.removed.length && tx(`quitó a ${names(e.removed)}`, `removed ${names(e.removed)}`)].filter(Boolean).join(tx(' y ', ' and '))
      case 'off': return tx(`quitó a ${names(e.people)} de la visita del ${short(e.day)}`, `took ${names(e.people)} off the ${short(e.day)} visit`)
      case 'task': return e.done ? tx(`terminó “${e.what}”`, `finished “${e.what}”`) : tx(`abrió otra vez “${e.what}”`, `reopened “${e.what}”`)
      case 'visit': return tx(`escribió el informe de la visita del ${short(e.day)}`, `reported the ${short(e.day)} visit`)
      case 'file': return e.removed ? tx(`borró ${e.name}`, `deleted ${e.name}`) : tx(`añadió ${e.name}`, `added ${e.name}`)
      case 'estimate': return tx(`terminó el estimado ${e.number} por ${usd(e.total)}`, `finished estimate ${e.number} for ${usd(e.total)}`)
      case 'answer': if (e.link) return e.answer === 'approved' ? tx(`aprobó ${e.number} por el enlace`, `approved ${e.number} by link`) : e.answer === 'changes' ? tx(`pidió un cambio en ${e.number} por el enlace`, `asked for a change in ${e.number} by link`) : tx(`no aprobó ${e.number} por el enlace`, `declined ${e.number} by link`)
        if (e.answer === 'changes') return tx(`anotó que pidieron un cambio en ${e.number}`, `recorded that they asked for a change in ${e.number}`)
        return e.answer === 'approved' ? tx(`anotó que aprobaron el estimado ${e.number}`, `recorded that estimate ${e.number} was approved`) : e.answer === 'declined' ? tx(`anotó que no aprobaron el estimado ${e.number}`, `recorded that estimate ${e.number} was declined`) : e.answer ? tx(`retiró el estimado ${e.number}`, `withdrew estimate ${e.number}`) : tx(`borró la respuesta del estimado ${e.number}`, `cleared the answer to estimate ${e.number}`)
      case 'invoice': return e.void ? tx(`anuló la factura ${e.number}`, `voided invoice ${e.number}`) : tx(`terminó la factura ${e.number} por ${usd(e.total)}`, `finished invoice ${e.number} for ${usd(e.total)}`)
      case 'payment': return e.removed ? tx(`quitó un pago de ${usd(e.amount)} de la factura ${e.number}`, `removed a ${usd(e.amount)} payment from invoice ${e.number}`) : tx(`anotó un pago de ${usd(e.amount)} a la factura ${e.number}`, `recorded a ${usd(e.amount)} payment on invoice ${e.number}`)
      case 'closed': return tx(`cerró la factura ${e.number}: pagaron ${usd(e.paid)} y ya no se piden ${usd(e.left)}`, `closed invoice ${e.number}: ${usd(e.paid)} was paid and ${usd(e.left)} is no longer asked for`)
      case 'refund': return e.removed ? tx(`quitó una devolución de ${usd(e.amount)} de la factura ${e.number}`, `removed a ${usd(e.amount)} refund from invoice ${e.number}`) : tx(`anotó una devolución de ${usd(e.amount)} de la factura ${e.number}`, `recorded a ${usd(e.amount)} refund on invoice ${e.number}`)
    }
  }
  /** Who did it, before `event`. The customer has no id, and only an owner learns that it was them: the others get null. An approval moves the job by itself, so nobody did that. */
  const byWhom = (n: Note): string | null => n.by ? view.people.find((p) => p.id === n.by)?.name ?? tx('Alguien', 'Someone')
    : !view.owner || n.data?.code === 'moved' ? null : (n.data?.code === 'answer' && n.data.answer === 'approved' && n.data.who) || tx('El cliente', 'The customer')
  /** What a job in Estimate waits for. The crew never learns about the estimates. */
  const waitsFor = (job: Pick<CrewOrder, 'id'>): string => {
    if (!view.owner) return tx('El cliente no lo ha aprobado', 'The customer hasn’t approved it')
    const last = finishedOf(view.owner, job.id).at(-1), state = last && estimateState(view.owner.estimates, last, today)
    const link = last && linkOf(view.owner, last.id), got = link && (link.opened ?? link.shared)
    if (last && state === 'pending' && got) {
      const day = short(dayOf(Date.parse(got), zoneOf(view.owner)))
      return link.opened ? tx(`Abierto el ${day}, sin respuesta`, `Opened ${day}, no answer yet`) : tx(`Compartido el ${day}, sin respuesta`, `Shared ${day}, no answer yet`)
    }
    if (last && state === 'pending') return tx(`Terminado el ${short(last.sent!)}, sin respuesta`, `Finished ${short(last.sent!)}, no answer yet`)
    if (view.owner.estimates.some((e) => e.job === job.id && !e.sent)) return tx('Falta terminar el estimado', 'Finish the estimate')
    if (last && state === 'changes') return tx(`Pidieron un cambio el ${short(last.answered!)}`, `Change requested ${short(last.answered!)}`)
    if (last && state === 'expired') return tx(`Venció el ${short(last.until!)}`, `Expired ${short(last.until!)}`)
    return last && state === 'declined' ? tx(`No aprobado el ${short(last.answered!)}`, `Declined ${short(last.answered!)}`) : tx('Falta el estimado', 'Needs an estimate')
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
  /** How an invoice ended, and what stayed. Null while it does not. `from` has its payments: the owner's copy, or the one that brought an older job. */
  const invoiceEnd = (i: Invoice, from: Pick<State, 'payments' | 'refunds'> = view.owner!) => endOf(tx, i, from, today)
  /** One that is a draft, or that somebody owes. */
  const invoiceLine = (i: Invoice, from: Pick<State, 'payments' | 'refunds'> = view.owner!): Said => {
    const state = invoiceState(from.payments, i, today)
    if (state === 'late') return { text: tx(`Venció el ${short(i.due!)}`, `Was due ${short(i.due!)}`), bad: true }
    return { text: (state === 'sent' || state === 'partial') && i.due ? `${invoice[state]}, ${tx('vence', 'due')} ${short(i.due)}` : invoice[state], bad: false }
  }
  /** The title of Jobs with only some of them. */
  const only: Record<Only, string> = { ...words.grouped, noDate: tx('Sin fecha límite', 'No due date') }
  /** In the form of a visit: who is already somewhere else at that time, and where. `id` is the visit in the form. */
  const alreadyAt = (n: Extract<Need, { why: 'clash' }>, id: string) => {
    const it = n.visits[0] === id ? 1 : 0, other = words.about(n.jobs[it]), many = n.people.length > 1
    const at = words.hoursOn(n.days[1 - it], n.days[it], { time: n.times[it], minutes: n.minutes[it] })
    // Alone, nobody has to say who.
    if (alone(view) !== null) return tx(`Choca: ${at}, ${other}.`, `Overlaps: ${at}, ${other}.`)
    if (n.days[0] !== n.days[1]) return tx(`${names(n.people)} ya ${many ? 'tienen' : 'tiene'} otra visita que se cruza: ${at}, ${other}.`, `${names(n.people)} already ${many ? 'have' : 'has'} another visit that overlaps: ${at}, ${other}.`)
    return tx(`${names(n.people)} ya ${many ? 'tienen' : 'tiene'} otra visita a esa hora: ${other}.`, `${names(n.people)} already ${many ? 'have' : 'has'} another visit at that time: ${other}.`)
  }
  return {
    words, only, alreadyAt, waitsFor, due, taskDay, invoiceEnd, invoiceLine, role, roleAbout,
    /** The day to look again at a job on hold. */
    checkOn: (day: Day) => tx(`Se revisa el ${short(day)}`, `Check on ${short(day)}`),
    /** Before a job goes to be checked or closed: the visits that are still to come. Closed, it leaves the schedule. */
    openVisits: (all: Visit[], closing: boolean) => { const days = words.visitDays(all).replace(/\.$/, ''), many = all.length > 1; return closing ? tx(`${many ? 'Tiene visitas planeadas' : 'Tiene una visita planeada'}: ${days}. ${many ? 'Salen' : 'Sale'} de la agenda.`, `It has ${many ? 'visits' : 'a visit'} planned: ${days}. ${many ? 'They come' : 'It comes'} off the schedule.`) : tx(`${many ? 'Tiene visitas planeadas' : 'Tiene una visita planeada'}: ${days}.`, `It has ${many ? 'visits' : 'a visit'} planned: ${days}.`) },
    /** In the form of a visit, what somebody already has that day: "Free that day" or "7:00 AM, Repair the door". `clash`: at the same time. */
    dayFor: (id: string, visit: Pick<Visit, 'id' | 'job' | 'day'> & { time: string; minutes?: number | null }): { text: string; clash: boolean } | null => {
      if (!visit.day || visit.day < today) return null
      const others = visitsNow(view).filter((v) => v.id !== visit.id && v.report === null && v.people.includes(id)).sort(byTime), all = others.filter((v) => v.day === visit.day)
      // One of the day before can end after midnight, and this one too.
      const clash = clashesWith(view, { ...visit, people: [id] }, today).flatMap((c) => c.visits), same = others.filter((v) => clash.includes(v.id))
      const said = (v: Visit) => `${v.time ? words.hoursOn(visit.day, v.day, { time: v.time, minutes: v.minutes }) : tx('sin hora', 'any time')}, ${view.orders.find((o) => o.id === v.job)!.title}`
      return same.length ? { text: tx(`Choca: ${said(same[0])}`, `Overlaps: ${said(same[0])}`), clash: true } : { text: all.length ? tx(`También va: ${all.map(said).join('; ')}`, `Also goes: ${all.map(said).join('; ')}`) : tx('Libre ese día', 'Free that day'), clash: false }
    },
    openTasks: (n: number) => (n === 1 ? tx('Queda 1 tarea sin terminar.', '1 task is still open.') : tx(`Quedan ${n} tareas sin terminar.`, `${n} tasks are still open.`)),
    phase, billing, estimate, invoice, link, problem, reason, folder, names, event, byWhom, short, late,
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
