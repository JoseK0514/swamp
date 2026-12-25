import { act } from './actions.ts'
import { balanceOf, estimateState, invoiceState, sum, toPayOf, totalOf } from './money.ts'
import { zoneOf } from './time.ts'
import type { Day, Lang, Line, Link, Now, Paper, Person, State, Zone } from './types.ts'

// What a customer gets from one link, and what they can answer. It is written field by field: a new field stays hidden until somebody adds it here.

export { freeze } from './freeze.ts'

export type PaperStatus = 'pending' | 'approved' | 'changes' | 'declined' | 'withdrawn' | 'expired' | 'replaced' | 'sent' | 'partial' | 'late' | 'covered' | 'paid' | 'closed' | 'void'
export interface PaperView {
  kind: 'estimate' | 'deposit' | 'invoice'
  state: PaperStatus
  number: string; lang: Lang; company: string; zone: Zone
  /** Outside the paper: today's phone of Settings, else the paper's. The paper's how to pay, else today's. Never printed. */
  phone: string; howToPay: string
  /** Null when it is replaced, withdrawn or void: then nobody can print it, approve it or pay it. */
  body: {
    date: Day; contact: string; phone: string; legal: string; howToPay: string; customer: string; address: string; job: { number: string; title: string }
    lines: Line[]; subtotal: number; tax: Paper['tax']; total: number
    /** Of an estimate. */
    before: Paper['before']; until: Day | null; deposit: number | null
    /** `at` and `who` only when it came by link: a name that an owner typed stays inside. */
    answer: { is: 'approved' | 'changes' | 'declined'; day: Day; at: string | null; who: string } | null
    /** Of an invoice. In an estimate they are null, [], total, [], 0, total, null and []. `dropped`: what nobody asks for any more, because it closed with what was paid. `returned`: money that the company gave back. */
    due: Day | null; credits: { number: string; amount: number; paid: boolean }[]; toPay: number; payments: { day: Day; amount: number }[]; dropped: number; left: number; paidOn: Day | null; returned: { day: Day; amount: number }[]
  } | null
}
/** `id` comes from newId() once for each answer, and stays the same while the page tries again. */
export interface LinkAnswer { id: string; answer: 'approved' | 'changes' | 'declined'; name: string; said: string; total: number }
export type PaperRequest = { do: 'open' } | ({ do: 'answer' } & LinkAnswer)
/** `closed`: it had an answer, or it can no longer be answered. `changed`: the page showed another total. */
export interface PaperReply { paper: PaperView; problem?: 'closed' | 'changed' }
/** Throws an Error whose message is 'link', 'slow' or 'offline'. */
export interface PaperStore { read(key: string): Promise<PaperReply>; ask(key: string, request: PaperRequest): Promise<PaperReply> }

type Papers = Pick<State, 'settings' | 'estimates' | 'invoices' | 'payments' | 'refunds'>
const copy = (p: Paper) => ({
  contact: p.contact, phone: p.phone, legal: p.legal, howToPay: p.howToPay, customer: p.customer, address: p.address, job: { number: p.job.number, title: p.job.title },
  lines: p.lines.map(({ what, qty, unit, price, taxed, amount }) => ({ what, qty, unit, price, taxed, amount })), subtotal: p.subtotal, tax: p.tax && { name: p.tax.name, rate: p.tax.rate, amount: p.tax.amount }, total: p.total,
  before: p.before && { replaces: p.before.replaces, numbers: [...p.before.numbers] },
})

/** A finished paper as its customer sees it, or null for a draft and for one that is not there. The print and "See the paper" draw it too. */
export function paperOf(s: Papers, of: { estimate?: string | null; invoice?: string | null }, today: Day): PaperView | null {
  const set = s.settings[0]
  const around = (p: Paper) => ({ lang: p.lang, company: p.company, zone: zoneOf(s), phone: set?.phone || p.phone, howToPay: p.howToPay || (set?.howToPay ?? '') })
  if (of.estimate) {
    const e = s.estimates.find((x) => x.id === of.estimate)
    if (!e?.sent || !e.paper) return null
    const state = estimateState(s.estimates, e, today) as PaperStatus, total = e.paper.total
    const is = e.answer === 'withdrawn' ? null : e.answer
    return {
      kind: 'estimate', state, number: e.number!, ...around(e.paper),
      body: state === 'replaced' || state === 'withdrawn' ? null : {
        date: e.sent, ...copy(e.paper), until: e.until, deposit: e.deposit,
        answer: is && { is, day: e.answered!, at: e.linkAt, who: e.linkAt ? e.who : '' },
        due: null, credits: [], toPay: total, payments: [], dropped: 0, left: total, paidOn: null, returned: [],
      },
    }
  }
  const i = s.invoices.find((x) => x.id === of.invoice)
  if (!i?.sent || !i.paper) return null
  const state = invoiceState(s.payments, i, today) as PaperStatus
  const listed = (rows: State['payments']) => rows.filter((p) => p.invoice === i.id).map(({ day, amount }) => ({ day, amount })).sort((a, b) => a.day.localeCompare(b.day)), payments = listed(s.payments)
  return {
    kind: i.kind === 'deposit' ? 'deposit' : 'invoice', state, number: i.number!, ...around(i.paper),
    body: state === 'void' ? null : {
      date: i.sent, ...copy(i.paper), before: null, until: null, deposit: null, answer: null,
      due: i.due, credits: i.paper.credits.map(({ number, amount, paid }) => ({ number, amount, paid: !!paid })), toPay: toPayOf(i), payments, dropped: state === 'closed' ? sum([toPayOf(i), ...payments.map((p) => -p.amount)]) : 0, left: balanceOf(s.payments, i), paidOn: state === 'paid' ? payments.at(-1)?.day ?? null : null, returned: listed(s.refunds),
    },
  }
}

/** Where the address of a paper stands. `none` is a paper from before links. */
export type LinkState = 'none' | 'finished' | 'shared' | 'opened' | 'stopped'
/** The link that works, of an estimate or of an invoice. Both never have the same id. */
export const linkOf = (s: Pick<State, 'links'>, paper: string): Link | undefined => s.links.find((l) => !l.off && (l.estimate === paper || l.invoice === paper))
export function linkState(s: Pick<State, 'links'>, paper: string): LinkState {
  const live = linkOf(s, paper)
  if (live) return live.opened ? 'opened' : live.shared ? 'shared' : 'finished'
  return s.links.some((l) => l.estimate === paper || l.invoice === paper) ? 'stopped' : 'none'
}

/** Whoever has the link. It has no id, so `by` is null in the history. It never comes from a request. */
const CUSTOMER: Person = { id: '', name: '', email: null, role: 'owner', active: true }
export type LinkResult = { ok: true; state: State } | { ok: false; problem: 'closed' | 'changed' | 'missing' }
/** The customer's answer, with the same rule as the owner's. The caller already found the link and knows that it works. */
export function answerByLink(s: State, link: Pick<Link, 'estimate'>, ask: LinkAnswer, now: Now): LinkResult {
  // It arrived before and its answer was lost, also when an owner took it back since then.
  if (s.notes.some((n) => n.id === ask.id)) return { ok: true, state: s }
  const e = s.estimates.find((x) => x.id === link.estimate), name = ask.name.trim(), said = ask.said.trim()
  if (!e || estimateState(s.estimates, e, now.today) !== 'pending') return { ok: false, problem: 'closed' }
  if (ask.total !== totalOf(e)) return { ok: false, problem: 'changed' }
  if (ask.answer === 'approved' ? !/[\p{L}\p{N}].*[\p{L}\p{N}]/su.test(name) || name.length > 120 : ask.answer === 'changes' && !said) return { ok: false, problem: 'missing' }
  // Without `due` the job keeps the date that it has.
  const r = act(s, CUSTOMER, { do: 'answerEstimate', id: e.id, answer: ask.answer, day: now.today, who: name, said }, now, { id: ask.id })
  return r.ok ? r : { ok: false, problem: 'closed' }
}
