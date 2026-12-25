import { balanceOf, estimateState, gapsOf, invoiceState, moneyOf, paidOf, sum, taxOf, totalOf, toPayOf } from './domain/money.ts'
import type { Day, Lang, Paper, State } from './domain/types.ts'
import { phaseOf } from './domain/work.ts'
import { zip } from './domain/zip.ts'
import { statesFor } from './states.ts'

// What an owner downloads: one zip with a list for each thing, which Excel, Numbers and Google Sheets open. Only for owners, prices included.

/** Vercel stops an answer at 4.5 MB. */
export const MAX_EXPORT = 4_000_000
/** What the server says before the download begins. */
export interface ExportCheck { name: string; fits: boolean }

type Cell = string | number | null
/** A cell that a spreadsheet would run as a formula, or change into a date or a number without its zeros. An apostrophe in front keeps it as words. */
const RISKY = /^\s*[=+\-@\uff1d\uff0b\uff0d\uff20]|^[\t\r\n]|^0\d+$|^\d{16,}$|^(\d{1,2}|\d{4})([-/])\d{1,4}(\2\d{1,4})?$|^\d+e\d+$|^\d{1,2}:\d{2}/i
/** An amount has its two decimals. Words go in quotes, so a comma or a new line stays inside. */
const cell = (c: Cell) => (c === null || c === '' ? '' : typeof c === 'number' ? c.toFixed(2) : /^\d{4}-\d{2}-\d{2}$/.test(c) ? c : `"${(RISKY.test(c) ? `'${c}` : c).replace(/"/g, '""')}"`)
/** The mark at the start tells Excel that the accents are UTF-8. */
const csv = (rows: Cell[][]) => '\ufeff' + rows.map((r) => r.map(cell).join(',') + '\r\n').join('')

const by = <T>(rows: T[], key: (row: T) => string) => { const all = new Map<string, T[]>(); for (const r of rows) { const k = key(r), own = all.get(k); if (own) own.push(r); else all.set(k, [r]) } return all }

/** `year` keeps the jobs, estimates, invoices and payments that have their date in it. Null is everything. Customers are always all of them. */
export function exportFiles(s: State, year: string | null, today: Day, lang: Lang): { name: string; text: string }[] {
  const tx = (es: string, en: string) => (lang === 'es' ? es : en), words = statesFor(tx)
  const inside = (day: Day) => year === null || day.startsWith(year)
  const places = new Map(s.places.map((p) => [p.id, p])), jobs = new Map(s.orders.map((o) => [o.id, o])), invoices = new Map(s.invoices.map((i) => [i.id, i]))
  // The money of each job looks only at its own papers, so many jobs do not take long.
  const estimates = by(s.estimates, (e) => e.job), billed = by(s.invoices, (i) => i.job), paid = by(s.payments, (p) => p.invoice), returned = by(s.refunds, (p) => p.invoice)
  const billsOf = (job: string) => { const own = billed.get(job) ?? []; return { estimates: estimates.get(job) ?? [], invoices: own, payments: own.flatMap((i) => paid.get(i.id) ?? []), refunds: own.flatMap((i) => returned.get(i.id) ?? []) } }
  const jobOf = (id: string) => { const o = jobs.get(id)!; return [places.get(o.place)?.name ?? '', o.number, o.title] }
  /** A finished paper keeps the customer and the job of its day, as its address and its tax. The last column of its list has the customer of today. */
  const asPaper = (r: { job: string; paper: Paper | null }) => (r.paper ? [r.paper.customer, r.paper.job.number, r.paper.job.title] : jobOf(r.job))
  const customer = tx('Cliente', 'Customer'), customerNow = tx('Cliente ahora', 'Customer now'), job = [customer, tx('Número del trabajo', 'Job number'), tx('Trabajo', 'Job')], date = tx('Fecha', 'Date'), what = tx('Descripción', 'Description'), status = tx('Estado', 'Status')
  const before = tx('Precio sin impuesto', 'Price before tax'), taxName = tx('Nombre del impuesto', 'Tax name'), rate = tx('Porcentaje del impuesto', 'Tax rate, %'), tax = tx('Impuesto', 'Tax'), total = 'Total'
  const paidNow = tx('Pagado hasta hoy', 'Paid to date'), returnedNow = tx('Devuelto hasta hoy', 'Returned to date'), balance = tx('Por pagar', 'Balance')
  // With the word in front, no spreadsheet reads 2026-001 as January.
  const invoiceName = tx('Factura', 'Invoice'), named = (number: string | null) => `${invoiceName} ${number}`
  const taxRate = (r: number | null) => (r ? String(r) : null)
  const finished = s.invoices.filter((i) => i.sent && inside(i.sent)).sort((a, b) => a.sent!.localeCompare(b.sent!) || a.number!.localeCompare(b.number!))
  const moneyIn = (id: string) => sum((paid.get(id) ?? []).map((p) => p.amount)), moneyBack = (id: string) => sum((returned.get(id) ?? []).map((p) => p.amount))
  const stateOf = (i: (typeof finished)[number]) => words.invoice[invoiceState(paid.get(i.id) ?? [], i, today)]
  const moves = [...s.payments.map((p) => ({ ...p, back: false })), ...s.refunds.map((p) => ({ ...p, back: true }))].filter((p) => inside(p.day)).sort((a, b) => a.day.localeCompare(b.day))

  const files: [string, Cell[], Cell[][]][] = [
    [tx('clientes', 'customers'), [customer, tx('Contacto', 'Contact'), tx('Teléfono', 'Phone'), tx('Correo', 'Email'), tx('Dirección', 'Address'), tx('Ciudad', 'City'), tx('Estado y ZIP', 'State and ZIP'), tx('Activo', 'Active')],
      [...s.places].sort((a, b) => a.name.localeCompare(b.name)).map((p) => [p.name, p.contact, p.phone, p.email, p.address, p.town, `${p.state} ${p.zip}`.trim(), p.active ? tx('Sí', 'Yes') : 'No'])],
    [tx('trabajos', 'jobs'), [...job, status, date, tx('Fecha límite', 'Due date'), tx('Cierre', 'Closed'), tx('Precio aprobado', 'Approved price'), paidNow, returnedNow, balance],
      s.orders.filter((o) => inside(o.issued)).sort((a, b) => a.issued.localeCompare(b.issued)).map((o) => { const m = moneyOf(billsOf(o.id), o); return [...jobOf(o.id), words.phase[phaseOf(o)], o.issued, o.due, o.closed, m.price, m.paid, m.returned, m.owed] })],
    [tx('estimados', 'estimates'), [tx('Estimado', 'Estimate'), date, tx('Válido hasta', 'Valid until'), ...job, what, before, tax, total, tx('Depósito', 'Deposit'), status, tx('Fecha de la respuesta', 'Answer date'), tx('Quién respondió', 'Who answered'), customerNow],
      s.estimates.filter((e) => e.sent && inside(e.sent)).sort((a, b) => a.sent!.localeCompare(b.sent!) || a.number!.localeCompare(b.number!)).map((e) => [e.number, e.sent, e.until, ...asPaper(e), e.what, e.amount, taxOf(e), totalOf(e), e.deposit, words.estimate[estimateState(estimates.get(e.job)!, e, today)], e.answered, e.who, jobOf(e.job)[0]])],
    [tx('facturas', 'invoices'), [invoiceName, date, tx('Vence', 'Due'), tx('Tipo', 'Type'), ...job, what, before, tax, total, tx('Ya pagado en otra factura', 'Already paid on another invoice'), paidNow, tx('Ya no se pide', 'No longer asked for'), tx('Falta de un pago que se quitó', 'Missing from a removed payment'), balance, returnedNow, status, tx('Cerrada el', 'Closed on'), customerNow],
      // What is missing is written again on that closed invoice, so it is not in its balance, and it is still money to collect.
      finished.map((i) => { const all = paid.get(i.id) ?? [], left = balanceOf(all, i), missing = i.closed ? sum(gapsOf(billsOf(i.job), i.job).filter((g) => g.invoice === i.id).map((g) => g.amount)) : 0, credits = sum([totalOf(i), -toPayOf(i)])
        return [named(i.number), i.sent, i.due, i.kind === 'deposit' ? tx('Depósito', 'Deposit') : tx('Trabajo', 'Work'), ...asPaper(i), i.what, i.amount, taxOf(i), totalOf(i), credits, paidOf(all, i.id), sum([toPayOf(i), -paidOf(all, i.id), -left, -missing]), missing, left, moneyBack(i.id), stateOf(i), i.closed, jobOf(i.job)[0]] })],
    // A deposit has no tax and is not work, so it is only in the invoices.
    [tx('impuesto', 'tax'), [invoiceName, date, customer, tx('Dirección en la factura', 'Address on the invoice'), taxName, rate, before, tax, total, paidNow, returnedNow, status, customerNow],
      finished.filter((i) => i.kind === 'work').map((i) => [named(i.number), i.sent, asPaper(i)[0], (i.paper?.address ?? '').replace(/\n/g, ', '), i.paper?.tax?.name ?? '', taxRate(i.paper ? i.paper.tax?.rate ?? null : i.taxRate), i.amount, taxOf(i), totalOf(i), moneyIn(i.id), moneyBack(i.id), stateOf(i), jobOf(i.job)[0]])],
    // What went back has a minus, so the column adds up to what the company collected.
    [tx('pagos-y-devoluciones', 'payments-and-refunds'), [date, tx('Tipo', 'Type'), invoiceName, ...job, tx('Cantidad', 'Amount'), tx('Cómo', 'How'), customerNow],
      moves.map((p) => { const i = invoices.get(p.invoice)!; return [p.day, p.back ? tx('Devolución', 'Refund') : tx('Pago', 'Payment'), named(i.number), ...asPaper(i), p.back ? -p.amount : p.amount, p.how, jobOf(i.job)[0]] })],
  ]
  return files.map(([name, head, rows]) => ({ name: `${name}.csv`, text: csv([head, ...rows]) }))
}

/** The whole file and its name, such as example-repair-co-2026.zip. */
export async function exportZip(s: State, year: string | null, today: Day, lang: Lang) {
  const company = (s.settings[0]?.company ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
  return { name: `${[company, year ?? (lang === 'es' ? 'todo' : 'everything')].filter(Boolean).join('-')}.zip`, data: await zip(exportFiles(s, year, today, lang), today) }
}
