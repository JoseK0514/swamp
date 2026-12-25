import { lineOf, nextVisit, type DueLine, type DueList, type Group, type Need, type Snag, type StartRow, type Next } from './domain/attention.ts'
import { roomState, type Room } from './domain/files.ts'
import { gapsOf, moneyOf, sum } from './domain/money.ts'
import { addDays, dayOf } from './domain/time.ts'
import { CAUSES, type Cause, type CrewOrder, type Day, type Event, type Lang, type Task, type View, type Visit } from './domain/types.ts'
import { alone, held, lateBy, waiting } from './domain/work.ts'
import { usd } from './paperWords.ts'

// The words of every code about dates and decisions, in one place and both languages. Without React, so the checks read the real sentences.
// Spanish first, English second, as in the screens.

/** One line of a list. `fact` is always there. `rest` is its one reason, or null. `about` is the second row. */
export interface Line {
  fact: string
  rest: string | null
  about: string
  /** The fact is red. Only a date that passed. */
  bad: boolean
  /** `rest` is good news, in gray. */
  quiet: boolean
  /** Where it leads, for `location.hash`. Null for a to-do, which opens its form. */
  to: string | null
}

export { usd }

/** What the search says to whoever cannot see its list. `left` are older jobs that it found and did not bring yet, and `more` why there can be others. */
export function foundLine(tx: (es: string, en: string) => string, { count, left, more }: { count: number; left: number; more: string }): string {
  const all = count + left
  const line = !all ? tx('Nada coincide.', 'Nothing matches.') : (all === 1 ? tx('1 resultado', '1 result') : tx(`${all} resultados`, `${all} results`)) + (left ? tx(`, ${count} en la lista`, `, ${count} in the list`) : '')
  return more ? `${line.replace(/\.$/, '')}. ${more}` : line
}

export function wordsFor({ lang, view, today }: { lang: Lang; view: View; today: Day }) {
  const tx = (es: string, en: string) => (lang === 'es' ? es : en)
  const locale = lang === 'es' ? 'es-US' : 'en-US'
  const format = (day: Day, how: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...how }).format(Date.parse(day))
  /** "Dec 30", and with its year when it is not this one and months away. */
  const short = (day: Day) => format(day, { day: 'numeric', month: 'short', ...(Math.abs(Date.parse(day) - Date.parse(today)) > 300 * 86400_000 && { year: 'numeric' }) })
  /** "Fri, Jan 2". */
  const dated = (day: Day) => `${format(day, { weekday: 'short' })}, ${short(day)}`
  const hour = (time: string) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).format(Date.parse(`2026-01-01T${time}:00Z`))
  /** "9:00 to 11:00 AM", "10:00 AM to 12:00 PM", and only the hour without a length. */
  const hours = ({ time, minutes }: { time: string; minutes: number | null }) => {
    if (!minutes) return hour(time)
    const [h, m] = time.split(':').map(Number), end = (h * 60 + m + minutes) % 1440, last = hour(`${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`)
    const [first, half] = hour(time).split(/\s/)
    return tx(`${half === last.split(/\s/)[1] ? first : hour(time)} a ${last}`, `${half === last.split(/\s/)[1] ? first : hour(time)} to ${last}`)
  }
  /** The same, and its day when it is not the one that the sentence is about: "1:00 AM on Fri, Jan 2". */
  const hoursOn = (about: Day, day: Day, at: { time: string; minutes: number | null }) => hours(at) + (day === about ? '' : tx(` del ${dated(day)}`, ` on ${dated(day)}`))
  /** For a sentence that starts with a day, which Spanish writes in lower case. */
  const upper = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)
  const moment = (day: Day, time: string | null) => dated(day) + (time ? `, ${hour(time)}` : '')
  const listed = (words: string[]) => new Intl.ListFormat(locale).format(words)
  const name = (id: string | null) => view.people.find((p) => p.id === id)?.name.split(' ')[0] ?? tx('alguien', 'someone')
  const names = (ids: string[]) => listed(ids.map(name))
  const order = (id: string) => view.orders.find((o) => o.id === id)!
  const place = (o: CrewOrder) => view.places.find((p) => p.id === o.place)?.name ?? ''
  /** The second row of a line. */
  const about = (job: string) => `${order(job).title}, ${place(order(job))}`
  const task = (id: string) => view.tasks.find((t) => t.id === id)!
  const jobs = (n: number) => tx(`${n} ${n === 1 ? 'trabajo' : 'trabajos'}`, `${n} ${n === 1 ? 'job' : 'jobs'}`)

  const late = (n: number) => tx(`${n} ${n === 1 ? 'día' : 'días'} de atraso`, `${n} ${n === 1 ? 'day' : 'days'} late`)
  const causes: Record<Cause, string> = {
    material: tx('Material', 'Material'), customer: tx('Cliente', 'Customer'), permit: tx('Permiso o inspección', 'Permit or inspection'),
    weather: tx('Clima', 'Weather'), people: tx('Falta gente', 'Not enough people'), other: tx('Otra', 'Other'),
  }
  /** Why a date moved, as its own sentence. */
  const moved: Record<Cause, string> = {
    material: tx('Se movió por los materiales', 'It moved because of materials'), customer: tx('El cliente pidió el cambio', 'The customer asked for the change'), permit: tx('Se movió por un permiso o una inspección', 'It moved because of a permit or inspection'),
    weather: tx('Se movió por el clima', 'It moved because of the weather'), people: tx('Se movió porque faltaba gente', 'It moved because there were not enough people'), other: '',
  }
  /** A reason inside a sentence. "Other" says nothing, so it gives an empty text. */
  const cause = (why: Cause) => (why === 'other' ? '' : causes[why].toLowerCase())
  /** What holds a job: the reason and what somebody wrote, "material. Door closer". With only one of them, that one. */
  const holdOf = (o: { hold: string; holdWhy: Cause | null }) => [o.holdWhy ? cause(o.holdWhy) : '', o.hold].filter(Boolean).join('. ')
  /** The same in a list, where only one fits: what somebody wrote, or the reason. */
  const holdShort = (o: CrewOrder) => o.hold || (o.holdWhy ? cause(o.holdWhy) : '')
  const with_ = (words: string, more: string) => (more ? `${words}: ${more}` : words)

  const nobody = tx('Sin asignar', 'Unassigned')
  const lateWords = (ids: string[]) => {
    const all = ids.map(task), n = all.length, who = n === 1 && all[0].who && alone(view) === null ? `, ${name(all[0].who)}` : ''
    const which = n > 2 ? [...all.slice(0, 2).map((t) => t.what), tx(`${n - 2} más`, `${n - 2} more`)] : all.map((t) => t.what)
    return tx(`${n} ${n === 1 ? 'tarea atrasada' : 'tareas atrasadas'}: ${listed(which)}${who}`, `${n} ${n === 1 ? 'task' : 'tasks'} late: ${listed(which)}${who}`)
  }
  /** An owner closes the job. A manager sends it to be checked. */
  const finished = view.me.role === 'owner' ? tx('¿Damos el trabajo por terminado?', 'Is the job finished?') : tx('¿Listo para revisar?', 'Ready to check?')
  const tasksDone = `${tx('Tareas terminadas.', 'All tasks done.')} ${finished}`
  /** The one reason of a job, a sentence without its period. */
  const snag = (s: Snag, o: CrewOrder): string => {
    switch (s.why) {
      case 'noReport': return tx(`Falta el informe del ${short(s.day)}`, `The ${short(s.day)} visit has no report`)
      case 'hold': return s.now ? tx('En pausa, revisa hoy', 'On hold, check today') : with_(tx('En pausa', 'On hold'), o.holdWhy === 'other' ? o.hold : cause(o.holdWhy!))
      case 'nobody': return nobody
      case 'tasksDone': return view.tasks.some((t) => t.job === o.id) ? tasksDone : `${tx('Visita hecha.', 'Visit done.')} ${finished}`
      case 'noneGoing': return tx(`Nadie va el ${short(s.day)}`, `Nobody is going on ${short(s.day)}`)
      case 'noVisit': return tx('Sin visita planeada', 'No visit planned')
      case 'visitLate': return tx(`Próxima visita ${short(s.day)}, muy tarde`, `Next visit ${short(s.day)}, too late`)
      case 'lateTasks': return lateWords(s.tasks)
    }
  }
  const checkNow = (since: Day | null) => (since ? tx(`En pausa, tocaba revisar el ${short(since)}`, `On hold, check was due ${short(since)}`) : tx('En pausa, revisa hoy', 'On hold, check today'))
  /** The same beside a status that already says On hold. */
  const lookNow = (since: Day | null) => (since ? tx(`Tocaba revisar el ${short(since)}`, `Check was due ${short(since)}`) : tx('Revisa hoy', 'Check today'))
  const wasDue = (day: Day) => tx(`Era para el ${short(day)}`, `Was due ${short(day)}`)
  const until = (day: Day) => (day === today ? tx('Para hoy', 'Due today') : day === addDays(today, 1) ? tx('Para mañana', 'Due tomorrow') : tx(`Para el ${short(day)}`, `Due ${short(day)}`))

  const dueLine = (l: DueLine): Line => {
    const base = { rest: null, quiet: false, bad: l.state === 'late', to: l.job && `job-${l.job}` }
    if (l.of === 'todo') {
      const t = task(l.task)
      return { ...base, fact: t.what, rest: l.days ? late(l.days) : until(l.day), quiet: !l.days, about: alone(view) === null ? tx(`Pendiente, ${name(t.who)}`, `To-do, ${name(t.who)}`) : tx('Pendiente', 'To-do') }
    }
    const row = { ...base, about: about(l.job) }
    if (l.of === 'tasks') return { ...row, fact: lateWords(l.tasks) }
    if (l.of === 'task') {
      const when = tx(`Para ${l.day === today ? 'hoy' : l.day === addDays(today, 1) ? 'mañana' : `el ${short(l.day)}`}`, until(l.day))
      return { ...row, fact: task(l.task).what, rest: l.one ? when : tx(`${when}, sin asignar`, `${when}, unassigned`), quiet: l.one }
    }
    const rest = l.snag ? snag(l.snag, order(l.job)) : l.visit && (l.visit.day === today ? tx(`Visita hoy${l.visit.time ? `, ${hour(l.visit.time)}` : ''}`, `Visit today${l.visit.time ? `, ${hour(l.visit.time)}` : ''}`)
      : l.days ? tx(`Próxima visita ${short(l.visit.day)}`, `Next visit ${short(l.visit.day)}`) : tx(`Visita ${short(l.visit.day)}`, `Visit ${short(l.visit.day)}`))
    if (l.state === 'unknown') return { ...row, fact: wasDue(l.day), rest: tx('Falta el informe', 'That visit has no report') }
    return { ...row, fact: l.days ? late(l.days) : until(l.day), rest, quiet: !l.snag }
  }

  const grouped: Record<Group, string> = {
    review: tx('Revisa el trabajo terminado', 'Check the finished work'), hold: tx('En pausa, revisa hoy', 'On hold, check today'), noReport: tx('Faltan informes', 'Missing reports'),
    nobody: tx('Asigna a alguien', 'Assign someone'), plan: tx('Planea una visita', 'Plan a visit'), tasksDone: tx('Tareas terminadas', 'All tasks done'),
    estimate: tx('Haz el estimado', 'Create the estimate'), changes: tx('Precios nuevos por hacer', 'New prices to make'), declined: tx('No aprobaron el estimado', 'They declined the estimate'), expired: tx('Estimados vencidos', 'Expired estimates'), answer: tx('Sin respuesta', 'No answer'), deposit: tx('Pide los depósitos', 'Ask for the deposits'), invoice: tx('Haz la factura', 'Create the invoice'),
  }
  /** What a customer wrote, short enough for a list. The paper has all of it. */
  const quoted = (said: string) => { const words = said.replace(/\s+/g, ' '); return words && `: “${words.length > 140 ? `${words.slice(0, 139).trimEnd()}…` : words}”` }
  const expired = (number: string) => tx(`Venció el estimado ${number}`, `Estimate ${number} expired`)
  const needLine = (n: Need): Line => {
    const row = (fact: string, rest: string | null = null): Line => ({ fact, rest, bad: false, quiet: true, about: about(n.job!), to: `job-${n.job}` })
    const wish = (by: Day | null) => by && tx(`Lo quieren para el ${short(by)}`, `They want it by ${short(by)}`)
    switch (n.why) {
      case 'reply': return { ...row(n.answer === 'approved' ? tx(`${n.who || 'El cliente'} aprobó ${n.number} por ${usd(n.total)}`, `${n.who || 'The customer'} approved ${n.number} for ${usd(n.total)}`)
        : (n.answer === 'changes' ? tx(`Piden un cambio en ${n.number}`, `They want a change in ${n.number}`) : tx(`No aprobaron ${n.number}`, `They declined ${n.number}`)) + quoted(n.said)), to: `job-${n.job}-paper-${n.estimate}` }
      case 'comment': return { ...row(tx(`${name(n.by)} escribió`, `${name(n.by)} wrote`) + quoted(n.text)), to: `job-${n.job}-note-${n.note}` }
      case 'clash': {
        const many = n.people.length > 1
        return { ...row(`${upper(dated(n.day))}: ${names(n.people)} ${tx(many ? 'tienen dos visitas que se cruzan' : 'tiene dos visitas que se cruzan', many ? 'have two visits that overlap' : 'has two visits that overlap')}`), about: n.jobs.map((j, i) => `${order(j).title}, ${hoursOn(n.day, n.days[i], { time: n.times[i], minutes: n.minutes[i] })}`).join('. ').replaceAll('.. ', '. ') }
      }
      case 'lateInvoices': return n.job ? { ...row(tx(`Cobra ${usd(n.owed)}`, `Collect ${usd(n.owed)}`), tx(`Venció el ${short(n.due)}`, `It was due ${short(n.due)}`) + (n.reminded ? tx(`. Recordatorio compartido el ${short(n.reminded)}`, `. Reminder shared ${short(n.reminded)}`) : '')), bad: true }
        : { fact: tx(`${n.count} facturas vencidas, ${usd(n.owed)}`, `${n.count} overdue invoices, ${usd(n.owed)}`), rest: null, about: tx(`La más antigua venció el ${short(n.due)}`, `The oldest was due ${short(n.due)}`), bad: true, quiet: true, to: 'money' }
      case 'review': return row(grouped.review, n.due && (n.due < today ? wasDue(n.due) : until(n.due)))
      case 'hold': return row(with_(checkNow(n.since), holdShort(order(n.job))))
      case 'noReport': return row(with_(tx(`Falta el informe del ${short(n.day)}`, `The ${short(n.day)} visit has no report`), alone(view) === null && n.people.length ? names(n.people) : ''))
      case 'nobody': return row(grouped.nobody)
      case 'plan': return row(n.first ? tx('Planea la primera visita', 'Plan the first visit') : tx('Planea la próxima visita', 'Plan the next visit'))
      case 'noneGoing': return row(tx(`Nadie va el ${short(n.day)}`, `Nobody is going on ${short(n.day)}`))
      case 'tasksDone': return row(tasksDone)
      case 'estimate': return row(n.draft ? tx('Termina el estimado', 'Finish the estimate') : grouped.estimate, wish(n.by))
      case 'changes': return row(tx(`Haz el precio nuevo de ${n.number}`, `Make the new price for ${n.number}`), wish(n.by))
      case 'expired': return row(expired(n.number), wish(n.by))
      case 'declined': return row(grouped.declined, wish(n.by))
      case 'answer': return row(tx(`Sin respuesta desde el ${short(n.since)}`, `No answer since ${short(n.since)}`), wish(n.by))
      case 'deposit': return row(tx(`Pide el depósito de ${usd(n.amount)}`, `Ask for the ${usd(n.amount)} deposit`))
      case 'invoice': {
        // After a deposit or a first invoice, only the rest is left to bill.
        const job = view.owner?.orders.find((o) => o.id === n.job), some = !n.draft && n.amount > 0 && !!view.owner && !!job && moneyOf(view.owner, job).asked > 0, missing = view.owner && n.job ? sum(gapsOf(view.owner, n.job).map((d) => d.amount)) : 0
        if (missing) return row(tx(`Faltan ${usd(missing)} de un pago que quitaste`, `${usd(missing)} missing from a payment you removed`))
        return row(n.draft ? tx('Termina la factura', 'Finish the invoice') : some ? tx(`Factura lo que falta: ${usd(n.amount)}`, `Bill the remaining ${usd(n.amount)}`) : grouped.invoice)
      }
      case 'group': return { fact: `${grouped[n.of]}: ${jobs(n.jobs.length)}`, rest: null, about: listed(n.jobs.slice(0, 2).map((j) => order(j).title).concat(n.jobs.length > 2 ? tx(`${n.jobs.length - 2} más`, `${n.jobs.length - 2} more`) : [])), bad: false, quiet: true, to: `jobs-${n.of}` }
    }
  }

  const step = (s: Next['step'] | { do: 'back' }): string => {
    switch (s.do) {
      case 'resume': return tx('Seguir', 'Resume')
      case 'assign': return tx('Asignar a alguien', 'Assign someone')
      case 'start': return tx('Empezar', 'Start work')
      case 'review': return view.me.role === 'crew' ? tx('Mandar a revisar', 'Send to be checked') : tx('Marcar por revisar', 'Mark ready to check')
      case 'done': return tx('Dar por terminado', 'Mark as done')
      case 'back': return tx('Falta algo', 'Something is missing')
      case 'report': return tx('Escribir informe', 'Write report')
      case 'plan': {
        // The page can show several visits, so it says which one.
        const visit = s.visit && view.visits.find((v) => v.id === s.visit)
        return !visit ? tx('Planear visita', 'Plan a visit') : visit.day === today ? tx('Cambiar visita de hoy', 'Change today’s visit') : tx(`Cambiar visita del ${short(visit.day)}`, `Change ${short(visit.day)} visit`)
      }
      case 'estimate': return s.paper ? tx('Terminar estimado', 'Finish estimate') : tx('Hacer estimado', 'Create estimate')
      case 'answer': return tx('Anotar la respuesta', 'Record the answer')
      case 'share': return s.kind === 'estimate' ? tx('Compartir estimado', 'Share estimate') : tx('Compartir factura', 'Share invoice')
      case 'reprice': return tx('Hacer precio nuevo', 'Make a new price')
      case 'deposit': return tx('Pedir el depósito', 'Ask for the deposit')
      case 'invoice': return s.paper ? tx('Terminar factura', 'Finish invoice') : tx('Hacer factura', 'Create invoice')
      case 'payment': return tx('Anotar un pago', 'Record a payment')
    }
  }
  const starts: Record<StartRow['do'], string> = { name: tx('Ponle nombre a tu negocio', 'Name your business'), crew: tx('Añade a tu equipo', 'Add your crew'), job: tx('Crea tu primer trabajo', 'Create your first job') }

  /** Several visits, in a few words: "today, 6:30 PM and Sat, Dec 26, 7:00 AM". */
  const visitDays = (all: Pick<Visit, 'day' | 'time'>[]) => listed(all.map((v) => (v.day === today ? tx('hoy', 'today') + (v.time ? `, ${hour(v.time)}` : '') : moment(v.day, v.time))))

  /** Down, so it never says that all of it is used while a photo still fits. */
  const mb = (bytes: number) => `${Math.floor(bytes / 1e6)} MB`
  /** What the photos and files take, and from 80% on what happens and what to do. */
  const roomWords = (r: Room) => {
    const state = roomState(r), used = tx(`Usan ${mb(r.used)} de ${mb(r.limit)}.`, `They use ${mb(r.used)} of ${mb(r.limit)}.`)
    if (state === 'fine') return { used, what: null }
    const now = state === 'full' ? tx('Ya no caben fotos ni archivos nuevos.', 'New photos and files don’t fit anymore.') : tx('Cuando se llene, nadie podrá añadir fotos ni archivos.', 'Once it’s full, nobody can add photos or files.')
    return { used, what: `${now} ${tx('Borra archivos que ya no necesites en sus trabajos, o pide más espacio a quien te instaló el programa.', 'Delete files you no longer need from their jobs, or ask whoever set up the app for you for more space.')}` }
  }
  /** For Today, only when little is left. */
  const roomLine = (r: Room): Line | null => {
    const state = roomState(r)
    return state === 'full' || state === 'last' ? { fact: state === 'full' ? tx('No caben más fotos ni archivos', 'There’s no room for more photos or files') : tx('Queda poco espacio para fotos y archivos', 'Little space left for photos and files'), rest: null, about: tx(`${mb(r.used)} de ${mb(r.limit)}. Mira qué hacer`, `${mb(r.used)} of ${mb(r.limit)}. See what to do`), bad: false, quiet: true, to: 'settings' } : null
  }
  return {
    visitDays, short, dated, hour, hours, hoursOn, moment, name, names, about, late, holdOf, snag, until, wasDue, dueLine, needLine, roomLine, roomWords, jobs, grouped,
    /** The fact and its reason in one sentence, for a screen reader or a single row. */
    sentence: (l: Line) => (l.rest ? `${l.fact}. ${l.rest}` : l.fact),
    /** For a choice of reasons, in their order. */
    causeList: CAUSES.map((id) => ({ id, name: causes[id] })),
    /** "Due dates" and, in red, "1 late". */
    dueTitle: (l: DueList) => ({ title: tx('Fechas límite', 'Due dates'), until: tx(`Hasta el ${dated(l.until)}`, `Through ${dated(l.until)}`), late: l.late ? tx(`${l.late} ${l.late === 1 ? 'atrasado' : 'atrasados'}`, `${l.late} late`) : null }),
    /** Without lines. `noDate` is a link to those jobs, or null. */
    dueEmpty: (l: DueList) => ({ text: tx(`Ningún trabajo vence hasta el ${dated(l.until)}.`, `No job is due by ${dated(l.until)}.`), noDate: l.noDate.length ? tx(`${jobs(l.noDate.length)} no ${l.noDate.length === 1 ? 'tiene' : 'tienen'} fecha límite`, `${jobs(l.noDate.length)} ${l.noDate.length === 1 ? 'has' : 'have'} no due date`) : null }),
    /** The page of a job: what its row Status and its row Due date say below their value. Each fact goes in one row, and what the status, the crew or the main button already say is left out. For the crew it is empty. */
    notesOf: (o: CrewOrder): { status: string | null; date: { text: string; bad: boolean } | null } => {
      const l = lineOf(view, o, today)
      if (!l) return { status: null, date: null }
      if (l.need) {
        const { why } = l.need
        // Status and Crew say these two.
        if (why === 'review' || why === 'nobody') return { status: null, date: null }
        // The main button already says to make a new price, so this says why.
        if (why === 'changes') return { status: tx(`Pidieron un cambio en ${l.need.number}`, `They asked for a change in ${l.need.number}`), date: null }
        return { status: why === 'hold' ? lookNow(l.need.since) : needLine(l.need).fact, date: null }
      }
      const due = l.due, line = dueLine(due)
      if (due.of !== 'job') return { status: null, date: { text: line.rest ? `${line.fact}. ${line.rest}` : line.fact, bad: line.bad } }
      if (due.state === 'unknown') return { status: null, date: { text: snag(due.snag!, o), bad: false } }
      const elsewhere = due.snag?.why === 'hold' || due.snag?.why === 'nobody', rest = elsewhere ? null : line.rest
      const text = due.days ? [line.fact, rest].filter(Boolean).join('. ') : rest
      return { status: due.snag?.why === 'hold' && due.snag.now ? lookNow(o.holdCheck && o.holdCheck < today ? o.holdCheck : null) : null, date: text ? { text, bad: line.bad } : null }
    },
    /** `day` is only the day, for beside "Due date". The date of an open job as its page says it: "Due Jan 9" and "Originally due Dec 30. The customer asked for the change.". Null without a date or once it closed. */
    dueOf: (o: CrewOrder): { text: string; day: string; first: string | null } | null =>
      o.due && !o.closed ? { day: waiting(o) ? tx(`Lo quieren para el ${short(o.due)}`, `They want it by ${short(o.due)}`) : o.due === today ? tx('Hoy', 'Today') : o.due === addDays(today, 1) ? tx('Mañana', 'Tomorrow') : short(o.due), text: waiting(o) ? tx(`Lo quieren para el ${short(o.due)}`, `They want it by ${short(o.due)}`) : until(o.due), first: o.first && o.first !== o.due ? tx(`La fecha original era el ${short(o.first)}`, `Originally due ${short(o.first)}`) + moveWhy(o) : null } : null,
    /** Who moved the date last and why, for the crew too. Null when it never moved. */
    movedLine: (o: CrewOrder): string | null => {
      const last = view.notes.filter((n) => n.job === o.id && n.data?.code === 'due' && n.data.from && n.data.to === o.due).sort((a, b) => a.at.localeCompare(b.at)).at(-1)
      return last?.data?.code === 'due' ? `${name(last.by)} ${dueEvent(last.data)}` : null
    },
    /** After the name of somebody. */
    dueEvent,
    holdEvent: (e: { hold: string; why?: Cause | null; check?: Day | null }) => {
      const why = holdOf({ hold: e.hold, holdWhy: e.why ?? null })
      return e.why || e.hold ? with_(tx('lo puso en pausa', 'put it on hold'), why) + (e.check ? tx(`. Se revisa el ${short(e.check)}`, `. Check on ${short(e.check)}`) : '') : tx('quitó la pausa', 'resumed it')
    },
    /** For this person, or null when they know it. */
    changed: (v: Visit): string | null => {
      const was = v.was[view.me.id]
      if (!was) return null
      if (was.off) return tx('Ya no vas.', 'You no longer go.') + (v.people.length ? tx(` ${v.people.length === 1 ? 'Va' : 'Van'} ${names(v.people)}.`, ` ${names(v.people)} ${v.people.length === 1 ? 'goes' : 'go'}.`) : '')
      const where = was.place && tx(`en ${was.place}`, `at ${was.place}`), when = (was.day !== v.day || was.time !== v.time) && tx(`el ${hourly(was.day, was.time, v.day)}`, hourly(was.day, was.time, v.day))
      return tx('Cambió. Era ', 'Changed. It was ') + [when, where].filter(Boolean).join(', ')
    },
    nextVisitLine: (v: Visit) => tx(`Próxima visita: ${moment(v.day, v.time)}`, `Next visit: ${moment(v.day, v.time)}`),
    /** Before planning: the same, still to happen. */
    willJoin: (ids: string[]) => (ids.length ? tx(`${names(ids)} ${ids.length === 1 ? 'entrará' : 'entrarán'} al equipo del trabajo.`, `${names(ids)} will join the job’s crew.`) : null),
    /** After planning: who is on the job from now on. Null when nobody was added. */
    joined: (ids: string[]) => (ids.length ? tx(`${names(ids)} ${ids.length === 1 ? 'entró' : 'entraron'} al equipo del trabajo.`, `${names(ids)} joined the job’s crew.`) : null),
    /** Beside a visit of somebody who is somewhere else at that time: who, and where. */
    clashAt: (c: Extract<Need, { why: 'clash' }>, visit: string) => { const many = c.people.length > 1, it = c.visits[0] === visit ? 1 : 0, other = order(c.jobs[it]).title, day = c.days[it], at = { time: c.times[it], minutes: c.minutes[it] }; return day === c.days[1 - it] ? tx(`${names(c.people)} también ${many ? 'tienen' : 'tiene'} ${other} a esa hora`, `${names(c.people)} also ${many ? 'have' : 'has'} ${other} at that time`) : tx(`${names(c.people)} también ${many ? 'tienen' : 'tiene'} ${other}, ${hoursOn(c.days[1 - it], day, at)}`, `${names(c.people)} also ${many ? 'have' : 'has'} ${other}, ${hoursOn(c.days[1 - it], day, at)}`) },
    /** The next visit of a job in a list, or that it has none. Null while there is nothing to plan. */
    planned: (o: CrewOrder): string | null => {
      if (o.stage !== 'open' || waiting(o) || held(o)) return null
      const next = nextVisit(view, o.id, today)
      return !next ? tx('Sin visita planeada', 'No visit planned') : next.day === today ? tx('Visita hoy', 'Visit today') : tx(`Visita ${dated(next.day)}`, `Visit ${dated(next.day)}`)
    },
    /** Why a late job is late, when it was on hold: "On hold Dec 5 to Dec 16: material". The last hold that lasted a day or more. */
    wasHeld: (o: CrewOrder): string | null => {
      if (!lateBy(view, o, today) || held(o)) return null
      const day = (at: string) => dayOf(Date.parse(at), view.zone)
      let from = null as { day: Day; why: string } | null, last: string | null = null
      for (const n of view.notes.filter((n) => n.job === o.id && n.data?.code === 'hold').sort((a, b) => a.at.localeCompare(b.at))) {
        const e = n.data as Extract<Event, { code: 'hold' }>
        if (e.why || e.hold) from = { day: from?.day ?? day(n.at), why: holdOf({ hold: e.hold, holdWhy: e.why ?? null }) }
        else if (from) { if (day(n.at) > from.day) last = with_(tx(`En pausa del ${short(from.day)} al ${short(day(n.at))}`, `On hold ${short(from.day)} to ${short(day(n.at))}`), from.why); from = null }
      }
      return last
    },
    /** The day of a to-do or a task: red only once it passed. */
    dayOf: (t: Pick<Task, 'done' | 'due'>) => (t.due && !t.done ? { text: t.due < today ? late(Math.round((Date.parse(today) - Date.parse(t.due)) / 86400_000)) : until(t.due), bad: t.due < today } : null),
    /** The words of the main button. */
    step,
    startTitle: tx('Para empezar', 'Get started'),
    startName: (r: StartRow) => starts[r.do],
  }

  /** The last reason to move the date of a job, after its first date. */
  function moveWhy(o: CrewOrder) {
    const why = view.notes.filter((n) => n.job === o.id && n.data?.code === 'due' && n.data.why).sort((a, b) => a.at.localeCompare(b.at)).at(-1)?.data
    const said = why?.code === 'due' && why.why ? moved[why.why] : ''
    return said && `. ${said}.`
  }
  /** The date too when the weekday is not enough: without an hour, more than six days away, or the same weekday of another week. */
  function hourly(day: Day, time: string | null, next: Day) {
    const apart = (other: Day) => Math.abs(Date.parse(day) - Date.parse(other)) / 86400_000
    return [format(day, { weekday: 'short' }), time && hour(time), (!time || apart(today) > 6 || (day !== next && apart(next) % 7 === 0)) && short(day)].filter(Boolean).join(', ')
  }
  function dueEvent({ from, to, why }: { from: Day | null; to: Day | null; why: Cause | null }) {
    const said = !from ? tx(`puso la fecha límite: ${short(to!)}`, `set the due date: ${short(to!)}`) : !to ? tx(`quitó la fecha límite, que era el ${short(from)}`, `removed the due date, which was ${short(from)}`) : tx(`movió la fecha del ${short(from)} al ${short(to)}`, `moved the date from ${short(from)} to ${short(to)}`)
    return why ? `${said}: ${why === 'other' ? tx('otra razón', 'other reason') : why === 'customer' ? tx('el cliente lo pidió', 'the customer asked') : cause(why)}` : said
  }
}
