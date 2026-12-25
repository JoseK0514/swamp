import pg from 'pg'
import { afterAll, beforeAll, expect, inject, it } from 'vitest'
import { act, type Action } from '../src/domain/actions.ts'
import { GROUPS, jobsOf, moneyNow, needsOf, scheduleOf, todayOf } from '../src/domain/attention.ts'
import { draftToPay, invoiceState, moneyOf, nextNumber, totalOf, balanceOf, billingOf } from '../src/domain/money.ts'
import { addDays, nowFor } from '../src/domain/time.ts'
import { DEFAULTS, type Person, type State } from '../src/domain/types.ts'
import { viewFor } from '../src/domain/view.ts'
import { nextJob } from '../src/domain/work.ts'
import { load, loadCurrent, loadOlder } from './data.ts'
import { EMPTY, fillMany } from './many.ts'

// Small companies that nobody planned: random actions through the real rules. A copy without the older jobs has to say the same as one with everything, on any later day and for each role.
// `SEED=5 N=60 npm run test:db -- server/same.check.ts` tries others.

const pool = new pg.Pool({ connectionString: inject('url') })
let seed = 1
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
const int = (n: number) => Math.floor(rnd() * n), pick = <T,>(a: readonly T[]): T => a[int(a.length)], chance = (p: number) => rnd() < p
const people: Person[] = [
  { id: 'olga', name: 'Olga', email: 'o@example.com', role: 'owner', active: true }, { id: 'max', name: 'Max', email: 'm@example.com', role: 'manager', active: true },
  { id: 'cruz', name: 'Cruz', email: 'c@example.com', role: 'crew', active: true }, { id: 'kim', name: 'Kim', email: null, role: 'crew', active: true }]
const amounts = [0, 0.01, 0.1, 0.29, 33.33, 100, 100.1, 199.99, 1000.55, 900], rates = [null, 0, 7, 8.875, 11.5]
const cents = (n: number) => Math.round(n * 100) / 100
function randomAction(s: State, today: string, n: () => string): { a: Action; me: Person; byLink?: boolean } {
  const me = chance(0.75) ? people[0] : pick(people), o = pick(s.orders), inv = pick(s.invoices), est = pick(s.estimates), pay = pick(s.payments), ref = pick(s.refunds), vis = pick(s.visits), day = chance(0.7) ? today : addDays(today, -int(20))
  const list: (() => Action | null)[] = [
    () => ({ do: 'addOrder', id: n(), order: { number: chance(0.3) ? '' : `${pick(['A-', 'a-', '', 'B'])}${int(30)}`, place: pick(s.places).id, title: 'T', about: '', issued: day, crew: [pick(['cruz', 'kim'])], urgent: false, limit: null, note: '', quote: chance(0.5), due: chance(0.5) ? addDays(today, int(30)) : null }, tasks: [{ id: n(), what: 'x' }] }),
    () => o && ({ do: 'editOrder', id: o.id, set: { place: pick(s.places).id, number: `${pick(['A-', 'a-', '', 'B'])}${int(30)}` } }),
    () => o && ({ do: 'moveOrder', id: o.id, to: pick(['todo', 'working', 'review', 'done', 'done', 'done']), day }),
    () => o && ({ do: 'moveOrder', id: o.id, to: 'done', day }),
    () => o && ({ do: 'startOrder', id: o.id, day }), () => o && ({ do: 'cancelOrder', id: o.id }),
    () => { if (!o) return null; const { paid, owed } = moneyOf(s, o); return { do: 'closeOrder', id: o.id, seen: { paid, owed } } },
    () => o && ({ do: 'settleOrder', id: o.id, settled: chance(0.8) }),
    () => o && ({ do: 'planVisit', id: chance(0.8) || !vis ? n() : vis.id, visit: { job: o.id, day: addDays(today, int(9) - 2), time: '09:00', people: null, plan: '', minutes: 60 } }),
    () => o && ({ do: 'reportVisit', id: chance(0.4) || !vis ? n() : vis.id, job: o.id, day, people: ['cruz'], report: 'r', tasks: [], from: null }),
    () => o && ({ do: 'comment', id: n(), job: o.id, text: 'c', private: false }), () => o && ({ do: 'seeComments', id: o.id }), () => o && ({ do: 'seeComments', id: o.id, notes: s.notes.filter((x) => x.job === o.id && x.unseen && chance(0.6)).map((x) => x.id) }),
    ...Array.from({ length: 3 }, () => () => { if (!o) return null; const old = s.estimates.filter((e) => e.job === o.id && e.answer === 'approved' && !s.estimates.some((x) => x.answer === 'approved' && x.replaces?.includes(e.id))), amount = pick(amounts), taxRate = pick(rates), draft = s.estimates.find((e) => e.job === o.id && !e.sent); return { do: 'sendEstimate' as const, id: draft?.id ?? n(), estimate: { job: o.id, what: 'w', amount, taxRate, until: chance(0.5) ? addDays(day, int(200)) : null, deposit: chance(0.4) ? cents(amount / 3) || null : null, replaces: old.length ? (chance(0.5) ? [] : old.map((x) => x.id)) : null }, day, total: totalOf({ amount, taxRate }), from: draft ? totalOf(draft) : null } }),
    () => o && ({ do: 'saveEstimate', id: n(), estimate: { job: o.id, what: 'w', amount: 5, taxRate: null } }), () => est && ({ do: 'dropEstimate', id: est.id }),
    ...Array.from({ length: 3 }, () => () => est && ({ do: 'answerEstimate' as const, id: est.id, answer: pick(['approved', 'approved', 'approved', 'changes', 'declined', 'withdrawn'] as const), day: today, who: 'w', said: 'x' })),
    () => est && ({ do: 'undoAnswer', id: est.id }), () => est && ({ do: 'seeAnswer', id: est.id }),
    () => o && ({ do: 'saveDraft', id: n(), invoice: { job: o.id, what: 'w', amount: pick(amounts), taxRate: pick(rates), kind: pick(['work', 'deposit']) } }), () => inv && ({ do: 'dropDraft', id: inv.id }),
    ...Array.from({ length: 4 }, () => () => { if (!o) return null; const kind = pick(['work', 'work', 'deposit'] as const), m = moneyOf(s, o), amount = kind === 'deposit' && m.toAsk ? cents(m.toAsk * pick([1, 0.5, 0.333])) : chance(0.5) ? s.estimates.find((e) => e.job === o.id && e.answer === 'approved')?.amount ?? pick(amounts) : pick(amounts), taxRate = kind === 'deposit' ? null : pick(rates), draft = s.invoices.find((i) => i.job === o.id && !i.sent), i = { job: o.id, kind, what: 'w', amount, taxRate }; return { do: 'sendInvoice' as const, id: draft?.id ?? n(), invoice: i, day, due: addDays(day, 30), total: draftToPay(s, i), from: draft ? totalOf(draft) : null, seen: { asked: m.asked, toAsk: m.toAsk } } }),
    () => inv && ({ do: 'voidInvoice', id: inv.id }),
    ...Array.from({ length: 5 }, () => () => { if (!inv) return null; const left = balanceOf(s.payments, inv); return { do: 'addPayment' as const, id: n(), payment: { invoice: inv.id, day, amount: chance(0.7) && left > 0 ? left : cents(Math.max(left, 1) * 0.37) || 0.01, how: '' } } }),
    () => pay && ({ do: 'removePayment', id: pay.id }),
    () => { if (!inv) return null; const p = cents(s.payments.filter((x) => x.invoice === inv.id).reduce((a, b) => a + b.amount, 0)); return p ? { do: 'addRefund', id: n(), refund: { invoice: inv.id, day, amount: chance(0.5) ? p : cents(p * 0.41) || 0.01, how: '' } } : null },
    () => ref && ({ do: 'removeRefund', id: ref.id }), () => ref && ({ do: 'removeRefund', id: ref.id }),
    () => ({ do: 'saveTodo', id: n(), todo: { what: 'x', who: pick(['olga', 'max', 'cruz']), due: addDays(today, int(10)) } }), () => { const t = pick(s.tasks); return t ? { do: 'setTask', id: t.id, done: chance(0.8) } : null },
    () => vis && ({ do: 'removeVisit', id: vis.id }), () => est && ({ do: 'makeLink', id: n(), estimate: est.id }), () => inv && ({ do: 'makeLink', id: n(), invoice: inv.id }),
  ]
  for (;;) { const a = pick(list)(); if (a) return { a, me, byLink: a.do === 'answerEstimate' && chance(0.3) } }
}
const start = '2024-11-20'
function company(jobs: number): { s: State; end: string } {
  let k = 0
  const n = () => `x${k++}`
  let s: State = { ...EMPTY, settings: [{ id: 'main', company: 'C', ...DEFAULTS, zone: pick(['America/New_York', 'Pacific/Honolulu']) }], people, places: ['p0', 'p1', 'p2'].map((id) => ({ id, name: id, town: '', state: '', zip: '', address: '', contact: '', phone: '', active: true, email: null, lang: 'en' as const })) }
  let today = start
  for (let step = 0; step < jobs; step++) {
    today = addDays(today, chance(0.4) ? int(4) : 0)
    const { a, me, byLink } = randomAction(s, today, n)
    const r = act(s, byLink ? { ...me, id: '', role: 'owner' } : me, a, { today, at: `${today}T18:00:00.000Z` })
    if (r.ok) s = r.state
  }
  // Postgres keeps the order of seq: drafts that were finished move, so the order of the lists is only compared from the database.
  return { s, end: today }
}
const N = Number(process.env.N ?? 12), all: { id: string; end: string }[] = []
beforeAll(async () => {
  seed = Number(process.env.SEED ?? 7)
  await pool.query('truncate companies cascade')
  for (let i = 0; i < N; i++) { const { s, end } = company(150 + int(400)), id = `c${i}`; await fillMany(pool, id, s); all.push({ id, end }) }
}, 300_000)
afterAll(() => pool.end())
const bad: Record<string, string[]> = {}
const same = (what: string, where: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) (bad[what] ??= []).push(`${where}: partial ${JSON.stringify(a)?.slice(0, 700)} whole ${JSON.stringify(b)?.slice(0, 700)}`) }
const ids = (r: { id: string }[]) => r.map((x) => x.id).sort()
let olders = 0, lefts = 0
it('says the same without the older jobs as with everything', async () => {
  for (const { id, end } of all) {
    const whole = await load(pool, id)
    for (const ahead of [0, 1, 45, 91, 92, 130, 250, 400]) {
      const day = addDays(end, ahead), at = Date.parse(`${day}T${pick(['03', '16', '23'])}:30:00Z`), part = await loadCurrent(pool, id, at, []), { today } = nowFor(whole, at)
      const asked = whole.orders.length ? [pick(whole.orders).id] : [], here = await loadCurrent(pool, id, at, asked)
      lefts += part.rest!.left.length
      for (const who of people.slice(0, 3)) {
        const w = viewFor(whole, who), at0 = `${id}+${ahead} ${who.id}`, older = await loadOlder(pool, id, at, who, {}), old = viewFor(older.state, who)
        for (const [tag, p] of [['', viewFor(part, who)], ['asked ', viewFor(here, who)]] as const) {
          const where = tag + at0
          same('today', where, todayOf(p, today), todayOf(w, today)); same('needs', where, needsOf(p, today), needsOf(w, today))
          for (const g of [...GROUPS, 'noDate'] as const) same('jobsOf', where, jobsOf(p, today, g), jobsOf(w, today, g))
          same('nextJob', where, who.role === 'crew' ? 0 : nextJob(p), who.role === 'crew' ? 0 : nextJob(w))
          same('count', where, p.older!.jobs, older.total)
          const cur = p.orders.filter((o) => !p.older!.here.includes(o.id))
          same('union', where, ids([...cur, ...old.orders]), ids(w.orders))
          for (const place of ['p0', 'p1', 'p2']) { const q = await loadOlder(pool, id, at, who, { place }); same('place', where, ids([...cur.filter((o) => o.place === place), ...viewFor(q.state, who).orders]), ids(w.orders.filter((o) => o.place === place))) }
          if (p.owner && w.owner) {
            same('money', where, moneyNow(p.owner, today), moneyNow(w.owner, today))
            for (const y of ['2024', '2025', '2026']) { same('no', where, nextNumber(p.owner.invoices, `${y}-05-05`, '', p.owner.rest), nextNumber(w.owner.invoices, `${y}-05-05`)); same('noE', where, nextNumber(p.owner.estimates, `${y}-05-05`, 'E', p.owner.rest), nextNumber(w.owner.estimates, `${y}-05-05`, 'E')); same('moneyYear', where, moneyNow(p.owner, `${y}-12-30`).collected, moneyNow(w.owner, `${y}-12-30`).collected) }
            const now = new Set(cur.map((o) => o.id)), over = (s: State) => s.invoices.filter((i) => ['paid', 'covered', 'closed', 'void'].includes(invoiceState(s.payments, i, today))), rest = (s: State) => ids(s.invoices.filter((i) => !over(s).includes(i)))
            same('unpaid list', where, rest({ ...p.owner, invoices: p.owner.invoices.filter((i) => now.has(i.job)) }), rest(w.owner))
            same('paid count', where, over(p.owner).filter((i) => now.has(i.job)).length + p.owner.rest!.bills, over(w.owner).length)
            const paid = viewFor((await loadOlder(pool, id, at, who, { paid: true })).state, who).owner!
            same('paid list', where, ids([...over(p.owner).filter((i) => now.has(i.job)), ...paid.invoices.filter((i) => over(paid).includes(i))]), ids(over(w.owner)))
            for (const o of old.owner!.orders) { same('billing', where, [billingOf(old.owner!, o, today), moneyOf(old.owner!, o)], [billingOf(w.owner, o, today), moneyOf(w.owner, o)]) }
          }
        }
        olders += older.total
        for (const v of w.visits.slice(0, 6)) { const week = addDays(v.day, -int(7)), q = viewFor((await loadOlder(pool, id, at, who, { week })).state, who), p = viewFor(part, who), inn = (x: { day: string }) => x.day >= week && x.day <= addDays(week, 6); same('week', at0, ids([...scheduleOf(p, today), ...scheduleOf(q, today)].filter(inn)), ids(scheduleOf(w, today).filter(inn))) }
      }
    }
  }
  // It means nothing if no job got old, or if none of the old ones had something left.
  expect([olders > 100, lefts > 50]).toEqual([true, true])
  expect(Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, v.slice(0, 2)]))).toEqual({})
}, 600_000)
it('does the same with an action', async () => {
  const wrong: string[] = []
  let did = 0
  const strip = (s: State, was: State) => Object.fromEntries((Object.keys(EMPTY) as (keyof typeof EMPTY)[]).map((name) => { const old = new Set((was[name] as object[]).map((r) => JSON.stringify(r))), now = new Set((s[name] as { id: string }[]).map((r) => r.id)); return [name, [...(s[name] as { id: string }[]).filter((r) => !old.has(JSON.stringify(r))).map((r) => ({ ...r, ...((name === 'notes' || name === 'links') && { id: 0, key: 0 }) })).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))), ...(was[name] as { id: string }[]).filter((r) => !now.has(r.id)).map((r) => `gone ${r.id}`)]] }))
  const namesIn = (v: unknown): string[] => (typeof v === 'string' ? (v && v.length <= 40 ? [v] : []) : typeof v === 'object' && v ? Object.values(v).flatMap(namesIn) : [])
  for (const { id, end } of all) {
    const whole = await load(pool, id)
    let k = 0
    for (let j = 0; j < 60; j++) {
      const today = addDays(end, pick([100, 200, 300])), now = { today, at: `${today}T18:00:00.000Z` }, { a, me } = randomAction(whole, today, () => (chance(0.1) ? `x${int(100)}` : `new${k++}`))
      const part = await loadCurrent(pool, id, Date.parse(now.at), namesIn(a)), x = act(whole, me, a, now), y = act(part, me, a, now)
      if (x.ok !== y.ok || (!x.ok && !y.ok && x.problem !== y.problem)) { wrong.push(`${id} ${JSON.stringify(a)} whole ${x.ok || x.problem} partial ${y.ok || y.problem}`); continue }
      if (x.ok) did++
      if (x.ok && y.ok) { const p = JSON.stringify(strip(x.state, whole)), q = JSON.stringify(strip(y.state, part)); if (p !== q) wrong.push(`${id} ${JSON.stringify(a)}\n whole ${p}\n part ${q}`) }
    }
  }
  expect(wrong.slice(0, 3)).toEqual([])
  expect(did).toBeGreaterThan(100)
}, 600_000)
it('keeps a done job whose later invoice subtracts a payment that went away', async () => {
  const day = '2025-03-03', later = Date.parse('2026-06-15T18:00:00.000Z')
  let s: State = { ...EMPTY, settings: [{ id: 'main', company: 'C', ...DEFAULTS, zone: 'America/New_York' }], people, places: [{ id: 'p0', name: 'p0', town: '', state: '', zip: '', address: '', contact: '', phone: '', active: true, email: null, lang: 'en' }] }
  const go = (a: Action) => { const r = act(s, people[0], a, { today: day, at: `${day}T18:00:00.000Z` }); if (!r.ok) throw new Error(`${a.do}: ${r.problem}`); s = r.state }
  const bill = (id: string) => { const { asked, toAsk } = moneyOf(s, s.orders[0]), invoice = { job: 'j', kind: 'work' as const, what: 'w', amount: 1000, taxRate: null }; go({ do: 'sendInvoice', id, invoice, day, due: day, total: draftToPay(s, invoice), from: null, seen: { asked, toAsk } }) }
  go({ do: 'addOrder', id: 'j', order: { number: '1', place: 'p0', title: 'T', about: '', issued: day, crew: [], urgent: false, limit: null, note: '', quote: false, due: null }, tasks: [] })
  go({ do: 'sendEstimate', id: 'e', estimate: { job: 'j', what: 'w', amount: 1000, taxRate: null, until: null, deposit: null, replaces: null }, day, total: 1000, from: null })
  go({ do: 'answerEstimate', id: 'e', answer: 'approved', day, who: 'w' })
  bill('i'); go({ do: 'addPayment', id: 'a', payment: { invoice: 'i', day, amount: 400, how: '' } }); go({ do: 'closeOrder', id: 'j', seen: { paid: 400, owed: 600 } })
  go({ do: 'moveOrder', id: 'j', to: 'working', day }); bill('n'); go({ do: 'addPayment', id: 'b', payment: { invoice: 'n', day, amount: 600, how: '' } }); go({ do: 'moveOrder', id: 'j', to: 'done', day })
  const here = async (id: string) => { await fillMany(pool, id, s); return (await loadCurrent(pool, id, later, [])).orders.map((o) => o.id) }
  expect([moneyOf(s, s.orders[0]).left, await here('paid')]).toEqual([0, []])
  go({ do: 'removePayment', id: 'a' })
  expect([moneyOf(s, s.orders[0]).left, await here('missing')]).toEqual([400, ['j']])
  go({ do: 'settleOrder', id: 'j', settled: true })
  expect(await here('settled')).toEqual([])
})
