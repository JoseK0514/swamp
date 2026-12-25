import type pg from 'pg'
import { act, type Action } from '../src/domain/actions.ts'
import { draftToPay, moneyOf } from '../src/domain/money.ts'
import { addDays } from '../src/domain/time.ts'
import { DEFAULTS, type Day, type Person, type Rest, type State } from '../src/domain/types.ts'
import { addCompany, locked, save } from './data.ts'

// A made-up company with years of jobs, for server/older.check.ts. The rules themselves make each job, alone, so it is fast.

export const EMPTY: State = { settings: [], people: [], places: [], orders: [], tasks: [], visits: [], photos: [], estimates: [], invoices: [], payments: [], refunds: [], links: [], notes: [], files: [] }
const WORDS = 'the customer wants the back fence washed and a second coat near the gate before friday call first bring the long ladder'.split(' ')
const said = (seed: number, length: number) => { let s = '', i = seed; while (s.length < length) s += `${WORDS[(i = (i * 31 + 7) % 9973) % WORDS.length]} `; return s.trim() }

/** How each old job ended. Most of them are paid, and one in about fifty has something left. */
const ENDS = ['unpaid', 'billless', 'draft', 'extra', 'deposit', 'cancelled', 'settled', 'asked', 'partial', 'late payment', 'question', 'closed', 'closed work', 'billed again'] as const

export function madeUp(jobs: number, today: Day, current = 150): State {
  const people: Person[] = [
    { id: 'olga', name: 'Olga Example', email: 'olga@example.com', role: 'owner', active: true }, { id: 'max', name: 'Max Sample', email: 'max@example.com', role: 'manager', active: true },
    { id: 'cruz', name: 'Cruz Test', email: 'cruz@example.com', role: 'crew', active: true }, { id: 'kim', name: 'Kim Model', email: null, role: 'crew', active: true },
  ]
  const [olga, , cruz] = people, settings = [{ id: 'main', company: 'Many Jobs Co.', ...DEFAULTS, zone: 'America/Chicago' as const, taxRate: 7 }]
  const all: State = { ...EMPTY, settings, people, places: [], orders: [], tasks: [], visits: [], photos: [], estimates: [], invoices: [], payments: [], refunds: [], links: [], notes: [], files: [] }
  const last: Record<string, string> = {}
  for (let i = 0; i < jobs; i++) {
    const old = i < jobs - current, end = old && i % 5 === 0 ? ENDS[(i / 5) % 100] : old && i % 7 === 3 ? 'refunded' : undefined
    const start = addDays(today, old ? -2200 + Math.floor((i / (jobs - current)) * 2090) : -(i % 60) - 5), n = (d: number) => addDays(start, d)
    const id = `j${i}`, place = `p${Math.floor(i / 2)}`
    let s: State = { ...EMPTY, settings, people, rest: { numbers: Object.values(last) } as Rest, places: [{ id: place, name: `Customer ${Math.floor(i / 2)} Example`, town: 'Kansas City', state: 'MO', zip: '64108', address: `${i} Example Street`, contact: 'Sam', phone: `816-555-${String(i % 100).padStart(4, '0')}`, active: true, email: null, lang: 'en' }] }
    const go = (action: Action, day: Day, me = olga) => {
      const r = act(s, me, action, { today: day, at: `${day}T15:00:00.000Z` })
      if (!r.ok) throw new Error(`${action.do} ${id}: ${r.problem}`)
      s = r.state
    }
    const estimate = (e: string, amount: number, day: Day, deposit: number | null = null, replaces: string[] | null = null) => { go({ do: 'sendEstimate', id: e, estimate: { job: id, what: said(i, 240), amount, taxRate: 7, until: null, deposit, replaces }, day, total: Math.round(amount * 107) / 100, from: null }, day) }
    const bill = (b: string, amount: number, day: Day, kind: 'work' | 'deposit' = 'work', pay = 1) => {
      const { asked, toAsk } = moneyOf(s, s.orders[0]), total = draftToPay(s, { job: id, kind, amount, taxRate: kind === 'work' ? 7 : null })
      go({ do: 'sendInvoice', id: b, invoice: { job: id, kind, what: said(i, 120), amount, taxRate: 7 }, day, due: addDays(day, 30), total, from: null, seen: { asked, toAsk } }, day)
      if (pay) go({ do: 'addPayment', id: `${b}-pay`, payment: { invoice: b, day: end === 'late payment' ? addDays(today, -10) : addDays(day, 3), amount: pay === 1 ? total : Math.round(total * pay), how: 'Check' } }, end === 'late payment' ? addDays(today, -10) : addDays(day, 3))
    }
    go({ do: 'addOrder', id, order: { number: `A-${1000 + i}`, place, title: `${said(i, 22)} ${i}`, about: said(i + 1, 120), issued: start, crew: [cruz.id], urgent: false, limit: null, note: '', quote: true, due: null }, tasks: [0, 1, 2].map((t) => ({ id: `${id}-t${t}`, what: said(i + t, 30) })) }, start)
    const doing = old ? 6 : i % 6
    if (doing > 0) estimate(`${id}-e`, 900, n(0), end === 'deposit' ? 200 : null)
    if (doing > 1) go({ do: 'answerEstimate', id: `${id}-e`, answer: 'approved', day: n(1), who: 'Sam', due: n(20) }, n(1))
    if (end === 'deposit') bill(`${id}-d`, 200, n(1), 'deposit')
    if (end === 'extra') { estimate(`${id}-x`, 1200, n(2), null, [`${id}-e`]); go({ do: 'answerEstimate', id: `${id}-x`, answer: 'approved', day: n(2), who: 'Sam' }, n(2)) }
    if (doing > 2) for (const v of [2, 3]) {
      go({ do: 'planVisit', id: `${id}-v${v}`, visit: { job: id, day: n(v), time: '09:00', people: null, plan: said(i, 40) } }, n(1))
      if (doing > v) { go({ do: 'reportVisit', id: `${id}-v${v}`, job: id, day: n(v), people: [cruz.id], report: said(i + v, 120), tasks: [`${id}-t${v - 2}`], from: null }, n(v), cruz); for (const x of [0, 1, 2]) s = { ...s, photos: [...s.photos, { id: `${id}-v${v}-${x}`, visit: `${id}-v${v}` }] } }
    }
    for (const [x, me] of [olga, cruz].entries()) go({ do: 'comment', id: `${id}-c${x}`, job: id, text: said(i + x, 80), private: false }, n(4), me)
    if (end !== 'question') go({ do: 'seeComments', id }, n(4))
    if (end === 'closed' || end === 'billed again') bill(`${id}-c`, 300, n(4), 'work', 0.5)
    const close = (day: Day) => { const { paid, owed } = moneyOf(s, s.orders[0]); go({ do: 'closeOrder', id, seen: { paid, owed } }, day) }
    const back = (invoice: string, amount: number, day: Day) => go({ do: 'addRefund', id: `${invoice}-back`, refund: { invoice, day, amount, how: 'Check' } }, day)
    if (end === 'closed' || end === 'billed again') close(n(8))
    if (end === 'closed') back(`${id}-c`, 40, n(9))
    if (end === 'billed again') { go({ do: 'moveOrder', id, to: 'working', day: n(9) }, n(9)); go({ do: 'moveOrder', id, to: 'done', day: n(9) }, n(9)) }
    if (end === 'cancelled') go({ do: 'cancelOrder', id }, n(5))
    else if (end === 'closed' || end === 'billed again') { /* Above. */ }
    else if (doing > 4) go({ do: 'moveOrder', id, to: 'done', day: n(5) }, n(5))
    if (end === 'settled') go({ do: 'settleOrder', id, settled: true }, n(5))
    else if (end === 'draft') go({ do: 'saveDraft', id: `${id}-i`, invoice: { job: id, what: 'Draft', amount: 900, taxRate: 7 } }, n(5))
    else if (doing > 5 && end !== 'billless' && end !== 'cancelled' && end !== 'closed') bill(`${id}-i`, 900, n(end === 'billed again' ? 10 : 5), 'work', end === 'unpaid' ? 0 : end === 'partial' || end === 'closed work' ? 0.5 : 1)
    if (end === 'closed work') close(n(9))
    if (end === 'refunded') back(`${id}-i`, 12.34, n(9))
    if (end === 'asked') { estimate(`${id}-y`, 50, n(6), null, []); s = { ...s, estimates: s.estimates.map((e) => (e.id === `${id}-y` ? { ...e, answer: 'declined', answered: n(7), who: 'Sam', unseen: true } : e)) } }
    for (const { number } of [...s.estimates, ...s.invoices]) if (number) last[number.slice(0, number.indexOf('-'))] = number
    s = { ...s, files: [{ id: `${id}-f`, job: id, folder: 'other', name: `Permit ${i}.pdf`, type: 'application/pdf', size: 1000, by: olga.id, at: `${n(1)}T15:00:00.000Z`, private: i % 2 === 0, ready: true }] }
    if (i % 2) s = { ...s, places: [] }
    for (const name of Object.keys(EMPTY) as (keyof typeof EMPTY)[]) if (name !== 'settings' && name !== 'people') for (const row of s[name] as unknown[]) (all[name] as unknown[]).push(row)
  }
  return all
}

/** Saves all of it at once. `save` goes row by row, which is right for one change. */
export async function fillMany(pool: pg.Pool, id: string, s: State) {
  await addCompany(pool, { id, name: id })
  const { settings, people, photos, rest: _, ...more } = s
  await locked(pool, id, async (db) => {
    await save(db, id, EMPTY, { ...EMPTY, settings, people })
    const snake = (row: object) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), v]))
    for (const [name, rows] of Object.entries(more)) if (rows.length) {
      const columns = Object.keys(snake(rows[0])).map((c) => `"${c}"`).join(', ')
      await db.query(`insert into ${name} (company, ${columns}) select $1, ${columns} from json_populate_recordset(null::${name}, $2)`, [id, JSON.stringify(rows.map(snake))])
    }
    await db.query(`insert into photos (company, id, visit, size, data) select $1, p ->> 'id', p ->> 'visit', 1, '' from json_array_elements($2) as p`, [id, JSON.stringify(photos)])
    await db.query('update links set key = md5(company || id) where company = $1', [id])
  })
  await pool.query('analyze')
}
