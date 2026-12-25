import { approvedNow, closedOf, depositDue, estimateState, finishedOf, gapsOf, invoiceState, isOwed, leftToBill, liveOf, moneyOf, paidOf, pendingOf, sum, totalOf } from '../domain/money.ts'
import { linkOf, linkState } from '../domain/paper.ts'
import { dayOf, zoneOf } from '../domain/time.ts'
import type { Day, Estimate, Invoice, Lang, Order, State } from '../domain/types.ts'
import { paperWords, usd } from '../paperWords.ts'

// Where a finished paper stands with its customer and what is left to pay on a job, in the words of an owner. Without React, so the checks read the real sentences.

/** `said`: what the sentence already has, so no other row repeats it. */
export interface Standing { text: string; bad: boolean; said: Fact[] }
export type Fact = 'finished' | 'shared' | 'opened' | 'until' | 'due' | 'answer'
/** The money of a job in one row: the price, and under it what was paid and what is left. `late` is the first day to pay that passed. `opens` is the paper that it is about. */
export interface PriceRow { amount: string; waits: boolean; under: string | null; late: Day | null; opens: { estimate: string } | { invoice: string } }

export function standingOf({ lang, owner, today, short }: { lang: Lang; owner: State; today: Day; short: (day: Day) => string }) {
  const tx = (es: string, en: string) => (lang === 'es' ? es : en)
  const on = (at: string) => dayOf(Date.parse(at), zoneOf(owner))

  /** How far the link went. An owner who prints never shares a link, so an older paper only says when it was finished. */
  const shared = (id: string, sent: Day, a: boolean): Omit<Standing, 'bad'> => {
    const link = linkOf(owner, id), state = linkState(owner, id), fresh = sent === today && !owner.links.some((l) => l.off && (l.estimate === id || l.invoice === id))
    const finished = tx(`${a ? 'Terminada' : 'Terminado'} el ${short(sent)}.`, `Finished ${short(sent)}.`)
    if (state === 'opened') return { text: tx(`${a ? 'Abierta' : 'Abierto'} el ${short(on(link!.opened!))}.`, `Opened ${short(on(link!.opened!))}.`), said: ['opened'] }
    if (state === 'shared') return { text: tx(`${a ? 'Compartida' : 'Compartido'} el ${short(on(link!.shared!))}.`, `Shared ${short(on(link!.shared!))}.`), said: ['shared'] }
    if (state === 'stopped') return { text: tx(`Dejaste de ${a ? 'compartirla' : 'compartirlo'}.`, 'You stopped sharing it.'), said: [] }
    if (state === 'none') return { text: finished, said: ['finished'] }
    return fresh ? { text: tx(`${a ? 'Terminada' : 'Terminado'}. Todavía no ${a ? 'la' : 'lo'} has compartido.`, 'Finished. You haven’t shared it yet.'), said: [] }
      : { text: `${finished} ${tx('Todavía no has compartido este enlace.', 'You haven’t shared this link yet.')}`, said: ['finished'] }
  }
  const quoted = (said: string) => said && `“${said}”`

  /** `brief` is for a list: without what the customer wrote and without the last day. */
  function estimate(e: Estimate, brief = false): Standing {
    const state = estimateState(owner.estimates, e, today), day = e.answered ? short(e.answered) : '', words = brief ? '' : quoted(e.said)
    const plain = (text: string, ...said: Fact[]): Standing => ({ text, bad: false, said })
    switch (state) {
      case 'draft': return plain(tx('Borrador', 'Draft'))
      case 'approved': return plain(e.linkAt ? tx(`Aprobado por ${e.who} el ${day}, por el enlace.`, `Approved by ${e.who} on ${day}, by link.`) : tx(`Aprobado el ${day}.`, `Approved ${day}.`), 'answer')
      case 'changes': return plain(tx(`Pidieron un cambio el ${day}`, `Changes requested ${day}`) + (words ? `: ${words}` : '.'), 'answer')
      case 'declined': return plain(tx(`No aprobado el ${day}.`, `Declined ${day}.`) + (words && ` ${words}`), 'answer')
      case 'withdrawn': return plain(tx(`Retirado el ${day}.`, `Withdrawn ${day}.`), 'answer')
      case 'expired': return plain(tx(`Venció el ${short(e.until!)}.`, `Expired ${short(e.until!)}.`), 'until')
      case 'replaced': {
        const all = finishedOf(owner, e.job), by = all.find((x) => x.answer === 'approved' && x.replaces?.includes(e.id)) ?? all[all.findIndex((x) => x.id === e.id) + 1]
        return plain(tx(`Reemplazado por ${by.number}.`, `Replaced by ${by.number}.`))
      }
      case 'pending': {
        const { text, said } = shared(e.id, e.sent!, false), until = !brief && e.until && !text.includes(tx('Todavía', 'haven’t'))
        return plain(until ? `${text} ${tx(`Válido hasta el ${short(e.until!)}.`, `Valid until ${short(e.until!)}.`)}` : text, ...said, ...(until ? ['until' as const] : []))
      }
    }
  }

  /** `a`: "la factura". In a list the row of a deposit is called "Depósito". */
  function invoice(i: Invoice, a = true): Standing {
    const state = invoiceState(owner.payments, i, today), plain = (text: string, ...said: Fact[]): Standing => ({ text, bad: false, said })
    const back = paidOf(owner.refunds, i.id), returned = back ? ` ${tx(`Devolviste ${usd(back)}.`, `You returned ${usd(back)}.`)}` : ''
    switch (state) {
      case 'draft': return plain(tx('Borrador', 'Draft'))
      case 'closed': return plain(tx(`${a ? 'Cerrada' : 'Cerrado'} el ${short(i.closed!)} con lo pagado.`, `Closed ${short(i.closed!)} with what was paid.`) + returned)
      case 'void': return plain(tx(a ? 'Anulada.' : 'Anulado.', 'Voided.'))
      case 'covered': return plain(paperWords(lang).covered(i.paper!.credits))
      case 'paid': { const day = owner.payments.filter((p) => p.invoice === i.id).map((p) => p.day).sort().at(-1)!; return plain(tx(`${a ? 'Pagada' : 'Pagado'} el ${short(day)}.`, `Paid ${short(day)}.`) + returned) }
      case 'late': return { text: tx(`Venció el ${short(i.due!)}.`, `Was due ${short(i.due!)}.`), bad: true, said: ['due'] }
      case 'sent': case 'partial': {
        const { text, said } = shared(i.id, i.sent!, a)
        return text.includes(tx('Todavía', 'haven’t')) ? plain(text, ...said) : plain(`${text} ${tx(`Vence el ${short(i.due!)}.`, `Due ${short(i.due!)}.`)}`, ...said, 'due')
      }
    }
  }

  /** The days of a paper that its sentence does not have. */
  function days(p: Estimate | Invoice, said: Fact[]): { name: string; value: string }[] {
    const link = linkOf(owner, p.id), a = 'due' in p, waits = !a && ['pending', 'expired'].includes(estimateState(owner.estimates, p, today))
    const rows: [Fact, string, Day | null | undefined | false][] = [
      ['finished', tx(a ? 'Terminada' : 'Terminado', 'Finished'), p.sent],
      ['shared', tx(a ? 'Compartida' : 'Compartido', 'Shared'), link?.shared && on(link.shared)],
      ['opened', tx(a ? 'Abierta' : 'Abierto', 'Opened'), link?.opened && on(link.opened)],
      ['until', tx('Válido hasta', 'Valid until'), waits && p.until],
      ['due', tx('Vence', 'Due'), a && !p.void && p.due],
      ['answer', tx('Aprobado', 'Approved'), !a && p.answer === 'approved' && p.answered],
    ]
    // The name that an owner typed. By link, the sentence has it when it was approved.
    const who = !a && p.who && !(p.linkAt && p.answer === 'approved') && estimateState(owner.estimates, p, today) !== 'replaced' ? [{ name: tx('Contestó', 'Answered by'), value: p.who }] : []
    return [...rows.flatMap(([fact, name, day]) => (day && !said.includes(fact) ? [{ name, value: short(day) }] : [])), ...who]
  }

  /** What was paid and what is left, with tax. Never "Paid" while there is only a deposit. Null before there is a price or an invoice. */
  function paidLine(job: Pick<Order, 'id' | 'settled' | 'stage'>): string | null {
    const { price, paid, returned, left, over, asked } = moneyOf(owner, job)
    if (price === null && !asked && !paid) return null
    if (over) return tx(`Pagaron ${usd(over)} de más.`, `They paid ${usd(over)} too much.`)
    // Nothing more is asked for, and part of the price was never paid or went back.
    if (!left && paid && (returned || closedOf(owner, job.id).length)) return tx(`Pagado ${usd(paid)}.${returned ? ` Devuelto ${usd(returned)}.` : ''} No se pide más.`, `${usd(paid)} paid.${returned ? ` ${usd(returned)} returned.` : ''} Nothing more is asked for.`)
    const kept = sum([paid, -returned])
    if (left) return kept ? tx(`Pagado ${usd(kept)}. Faltan ${usd(left)}`, `${usd(kept)} paid. ${usd(left)} left`) : tx(`Faltan ${usd(left)}`, `${usd(left)} left`)
    if (!paid) return null
    return liveOf(owner, job.id, 'work').length && !leftToBill(owner, job.id) ? tx('Pagado', 'Paid') : tx(`Pagado ${usd(paid)}`, `${usd(paid)} paid`)
  }

  /** The row Price of a job. Null while there is no price that stands. */
  function price(job: Pick<Order, 'id' | 'settled' | 'stage'>): PriceRow | null {
    const m = moneyOf(owner, job), live = [...liveOf(owner, job.id), ...closedOf(owner, job.id)], owed = live.filter((i) => isOwed(invoiceState(owner.payments, i, today))).sort((a, b) => a.due!.localeCompare(b.due!))
    const waits = pendingOf(owner, job.id, today), last = approvedNow(owner, job.id).at(-1)
    if (m.price === null && !live.length) return waits ? { amount: usd(totalOf(waits)), waits: true, under: null, late: null, opens: { estimate: waits.id } } : null
    const late = owed.find((i) => i.due! < today)?.due ?? null, about = owed[0] ?? closedOf(owner, job.id).find((i) => i.id === gapsOf(owner, job.id)[0]?.invoice) ?? closedOf(owner, job.id).at(-1) ?? (last ? null : live.at(-1)!)
    // An invoice can ask for more than the approved price, or be the only one that says a price, also after it closed.
    const closed = liveOf(owner, job.id, 'work').length || m.price !== null ? 0 : sum(closedOf(owner, job.id).map(totalOf))
    return { amount: usd(Math.max(m.price ?? 0, closed, sum([m.paid, m.left, -m.over]))), waits: false, under: paidLine(job), late, opens: about ? { invoice: about.id } : { estimate: last!.id } }
  }
  return { estimate, invoice, days, paidLine, price }
}

/** The same amount on the same day, on any invoice of that job. It may be the same money written twice, so the form asks. The rules ask the same. `mine` is the id of the one in the form: after a lost answer it can be there already, and it is not another one. */
export const equalPayment = (owner: Pick<State, 'invoices' | 'payments'>, job: string, day: Day, amount: number, mine: string) => owner.payments.some((p) => p.id !== mine && p.day === day && p.amount === amount && owner.invoices.some((i) => i.id === p.invoice && i.job === job))
/** The estimate that a new deposit is about: the one that asks for it, else the last approved one with a deposit, else the last approved one. */
export function depositFrom(owner: Pick<State, 'estimates' | 'invoices'>, job: string): Estimate | null {
  const yes = approvedNow(owner, job)
  return depositDue(owner, job) ?? yes.filter((e) => e.deposit).at(-1) ?? yes.at(-1) ?? null
}
