import { inflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { act, type Action } from './domain/actions.ts'
import { moneyNow } from './domain/attention.ts'
import { sum } from './domain/money.ts'
import { seed } from './domain/seed.ts'
import type { State } from './domain/types.ts'
import { zip } from './domain/zip.ts'
import { exportFiles, exportZip, MAX_EXPORT } from './export.ts'

const TODAY = '2026-12-24', NOW = { today: TODAY, at: `${TODAY}T18:00:00.000Z` }
const run = (s: State, ...actions: Action[]) => actions.reduce((all, a) => { const r = act(all, all.people[0], a, NOW); if (!r.ok) throw new Error(`${a.do}: ${r.problem}`); return r.state }, s)
/** Reads what a spreadsheet would. */
function rowsOf(text: string) {
  const rows: string[][] = [['']]
  let quoted = false
  for (let i = text.startsWith('\ufeff') ? 1 : 0; i < text.length; i++) {
    const c = text[i], row = rows.at(-1)!
    if (quoted) { if (c !== '"') row[row.length - 1] += c; else if (text[i + 1] === '"') { row[row.length - 1] += c; i++ } else quoted = false }
    else if (c === '"') quoted = true
    else if (c === ',') row.push('')
    else if (c === '\n') rows.push([''])
    else if (c !== '\r') row[row.length - 1] += c
  }
  const [head, ...rest] = rows.slice(0, -1)
  return rest.map((r) => { expect(r.length).toBe(head.length); return Object.fromEntries(head.map((h, i) => [h, r[i]])) })
}
const list = (s: State, name: string, year: string | null = null, lang: 'es' | 'en' = 'en') => rowsOf(exportFiles(s, year, TODAY, lang).find((f) => f.name === `${name}.csv`)!.text)
const add = (rows: Record<string, string>[], column: string) => sum(rows.map((r) => Number(r[column])))
/** The first ones by hand from the format, not with our own code. */
function unzip(data: Uint8Array) {
  const b = Buffer.from(data), end = b.length - 22, files: Record<string, string> = {}
  expect(b.readUInt32LE(end)).toBe(0x06054b50)
  let at = b.readUInt32LE(end + 16)
  for (let n = b.readUInt16LE(end + 10); n > 0; n--) {
    const size = b.readUInt32LE(at + 20), whole = b.readUInt32LE(at + 24), name = b.subarray(at + 46, at + 46 + b.readUInt16LE(at + 28)).toString(), start = b.readUInt32LE(at + 42)
    expect([b.readUInt32LE(at), b.readUInt32LE(start), b.readUInt32LE(start + 14)]).toEqual([0x02014b50, 0x04034b50, b.readUInt32LE(at + 16)])
    const from = start + 30 + b.readUInt16LE(start + 26), text = inflateRawSync(b.subarray(from, from + size))
    expect(text.length).toBe(whole)
    files[name] = text.toString()
    at += 46 + name.length
  }
  return files
}
/** The ramp closed with a part paid, and $200.00 of it went back. A new deposit is paid, and an invoice is void. */
const busy = () => run(seed(TODAY),
  { do: 'closeOrder', id: 'o9', seen: { paid: 1200, owed: 1325.2 } },
  { do: 'addRefund', id: 'r1', refund: { invoice: 'i3', day: TODAY, amount: 200, how: 'Check 7' } },
  { do: 'sendInvoice', id: 'dep', invoice: { job: 'o3', kind: 'deposit', what: 'Deposit', amount: 1000, taxRate: null }, day: TODAY, due: '2027-01-20', total: 1000, from: null, seen: { asked: 0, toAsk: 3370.5 } },
  { do: 'addPayment', id: 'pd', payment: { invoice: 'dep', day: TODAY, amount: 1000, how: '' } },
  { do: 'sendInvoice', id: 'w1', invoice: { job: 'o3', kind: 'work', what: 'Wall', amount: 2000, taxRate: 7 }, day: TODAY, due: '2027-01-20', total: 1140, from: null, seen: { asked: 1000, toAsk: 2370.5 } },
  { do: 'addPayment', id: 'pw', payment: { invoice: 'w1', day: TODAY, amount: 140, how: '' } })

describe('the lists of an owner', () => {
  it('add up to what Money says', () => {
    const s = busy(), money = moneyNow(s, TODAY), invoices = list(s, 'invoices'), moves = list(s, 'payments-and-refunds')
    expect(add(invoices, 'Balance')).toBe(money.owed)
    expect(add(invoices.filter((r) => r.Status === 'Overdue'), 'Balance')).toBe(money.late)
    expect(add(list(s, 'payments-and-refunds', '2026'), 'Amount')).toBe(money.collected)
    expect(add(moves, 'Amount')).toBe(sum([add(invoices, 'Paid to date'), -add(invoices, 'Returned to date')]))
    expect(add(list(s, 'jobs'), 'Balance')).toBe(money.owed)
    for (const r of invoices) expect(sum([r.Total, `-${r['Already paid on another invoice']}`, `-${r['Paid to date']}`, `-${r['No longer asked for']}`].map(Number)), r.Invoice).toBe(Number(r.Balance))
  })
  it('say how a closed invoice, its refund, a deposit and a voided one stand', () => {
    const s = run(busy(), { do: 'sendInvoice', id: 'gone', invoice: { job: 'o5', kind: 'work', what: 'Wrong', amount: 10, taxRate: null }, day: TODAY, due: '2027-01-20', total: 10, from: null, seen: (({ asked, toAsk }) => ({ asked, toAsk }))({ asked: 0, toAsk: 0 }) }, { do: 'voidInvoice', id: 'gone' }), rows = list(s, 'invoices')
    const row = (n: string) => rows.find((r) => r.Invoice === n)!
    expect(row('Invoice 2026-013')).toMatchObject({ Type: 'Work', Customer: 'Sample Bakery', 'Job number': 'A-1029', 'Price before tax': '2360.00', Tax: '165.20', Total: '2525.20', 'Paid to date': '1200.00', 'No longer asked for': '1325.20', Balance: '0.00', 'Returned to date': '200.00', Status: 'Closed', 'Closed on': TODAY })
    expect(row('Invoice 2026-014')).toMatchObject({ Type: 'Deposit', Total: '1000.00', 'Paid to date': '1000.00', Status: 'Paid' })
    expect(row('Invoice 2026-015')).toMatchObject({ Total: '2140.00', 'Already paid on another invoice': '1000.00', 'Paid to date': '140.00', Balance: '1000.00', Status: 'Unpaid' })
    expect(row('Invoice 2026-016')).toMatchObject({ Total: '10.00', 'No longer asked for': '10.00', Balance: '0.00', Status: 'Voided' })
    expect(list(s, 'tax').find((r) => r.Invoice === 'Invoice 2026-013')).toMatchObject({ 'Tax name': 'Sales tax', 'Tax rate, %': '7', Tax: '165.20', Status: 'Closed' })
    expect(list(s, 'tax').some((r) => r.Invoice === 'Invoice 2026-014')).toBe(false)
    expect(list(s, 'payments-and-refunds').find((r) => r.Type === 'Refund')).toMatchObject({ Date: TODAY, Invoice: 'Invoice 2026-013', Amount: '-200.00', How: 'Check 7' })
  })
  it('of a year have only what is dated in it, and every customer', () => {
    const s = busy(), old: State = { ...s, invoices: s.invoices.map((i) => (i.id === 'i1' ? { ...i, sent: '2025-12-31' } : i)), payments: s.payments.map((p) => (p.invoice === 'i1' ? { ...p, day: '2026-01-01' } : p)) }
    const [a, b, all] = ['2025', '2026', null].map((y) => list(old, 'invoices', y).length)
    expect([a, a + b]).toEqual([1, all])
    expect([list(old, 'payments-and-refunds', '2025').length, list(old, 'customers', '2025').length]).toEqual([0, s.places.length])
    expect(exportFiles(old, '1999', TODAY, 'en').map((f) => rowsOf(f.text).length)).toEqual([s.places.length, 0, 0, 0, 0, 0])
  })
  it('are in the language of the person, without ids, private notes or drafts', () => {
    const s = busy(), secret: State = { ...s, orders: s.orders.map((o) => ({ ...o, note: 'SECRETO', limit: 98765 })) }, es = exportFiles(secret, null, TODAY, 'es')
    expect(es.map((f) => f.name)).toEqual(['clientes.csv', 'trabajos.csv', 'estimados.csv', 'facturas.csv', 'impuesto.csv', 'pagos-y-devoluciones.csv'])
    expect(es[3].text.split('\r\n')[0]).toContain('Número del trabajo')
    expect(list(secret, 'facturas', null, 'es').find((r) => r.Factura === 'Factura 2026-013')).toMatchObject({ Tipo: 'Trabajo', Estado: 'Cerrada', 'Por pagar': '0.00' })
    const text = es.map((f) => f.text).join()
    expect(text).not.toMatch(/SECRETO|98765|null|undefined|NaN|"(o|i|e)\d+"/)
    expect(list(secret, 'facturas', null, 'es').length).toBe(s.invoices.filter((i) => i.sent).length)
  })
  it('never have a formula, and keep zeros, commas, quotes, new lines and accents', () => {
    const words = ['=1+1', '+1 816-555-0114', '-5', '@SUM(A1)', '\t=1', ' =1+1', '\uff1d1', '\r=1', '0042', '12-1', '1/2', '2026-001', '12345678901234567890', '3e5'], safe = ['816-555-0114', '(816) 555-0114', '5% off', 'O’Neil, "Bob"\nsecond line', 'Peña y Núñez', '1 Example St', '0']
    const s = seed(TODAY), base = s.places[0], filled: State = { ...s, places: [...words, ...safe].map((contact, i) => ({ ...base, id: `c${i}`, name: `Name ${String(i).padStart(2, '0')}`, contact })).concat(s.places) }
    const rows = list(filled, 'customers').filter((r) => r.Customer.startsWith('Name '))
    expect(rows.map((r) => r.Contact)).toEqual([...words.map((w) => `'${w}`), ...safe])
    expect(exportFiles(filled, null, TODAY, 'en').every((f) => f.text.startsWith('\ufeff'))).toBe(true)
    // Outside of quotes there are only amounts and days.
    for (const f of exportFiles(filled, null, TODAY, 'en')) for (const c of f.text.slice(1).replace(/"([^"]|"")*"/g, '').split(/,|\r\n/)) expect(c).toMatch(/^(-?\d+\.\d\d|\d{4}-\d\d-\d\d)?$/)
  })
})

describe('the zip', () => {
  it('opens, with every file whole', async () => {
    const files = [{ name: 'a.csv', text: 'ñ'.repeat(5000) }, { name: 'empty.csv', text: '' }]
    const data = await zip(files, TODAY)
    expect(unzip(data)).toEqual(Object.fromEntries(files.map((f) => [f.name, f.text])))
    // The known sum of these nine signs.
    expect(Buffer.from(await zip([{ name: 'x', text: '123456789' }], TODAY)).readUInt32LE(14)).toBe(0xcbf43926)
  })
  it('has a name with plain letters', async () => {
    const s = seed(TODAY), named = async (company: string, year: string | null, lang: 'es' | 'en' = 'en') => (await exportZip({ ...s, settings: [{ ...s.settings[0], company }] }, year, TODAY, lang)).name
    expect([await named('Peña & Hijos, "Inc."\r\n', '2026'), await named('日本', null), await named('日本', null, 'es')]).toEqual(['pena-hijos-inc-2026.zip', 'everything.zip', 'todo.zip'])
  })
  it('of 5,000 jobs fits in one answer of the host, and is ready soon', async () => {
    const s = busy(), JOBS = 5000, WORDS = 'replace broken kitchen tile paint front wall sign install hallway light repair ramp door lock window frame gutter clean drain pipe valve pump filter panel outlet switch'.split(' ')
    let r = 7
    const next = (n: number) => (r = (r * 48271) % 2147483647) % n, say = (n: number) => Array.from({ length: n }, () => WORDS[next(WORDS.length)]).join(' ')
    const order = s.orders.find((o) => o.id === 'o9')!, estimate = s.estimates.find((e) => e.paper)!, invoice = s.invoices.find((i) => i.id === 'i3')!
    const many = <T>(make: (n: number) => T) => Array.from({ length: JOBS }, (_, n) => make(n)), day = () => `20${20 + next(7)}-${String(1 + next(12)).padStart(2, '0')}-${String(1 + next(28)).padStart(2, '0')}`
    const big: State = { ...s, places: Array.from({ length: 1500 }, (_, n) => ({ ...s.places[0], id: `c${n}`, name: say(2), contact: say(2), phone: `816-555-${next(10000)}`, email: `${say(1)}${n}@example.com`, address: `${next(9999)} ${say(2)}` })),
      orders: many((n) => ({ ...order, id: `j${n}`, number: `A-${n}`, place: `c${next(1500)}`, title: say(6), issued: day() })),
      estimates: many((n) => ({ ...estimate, id: `e${n}`, job: `j${n}`, number: `E2026-${n}`, what: say(25), sent: day(), amount: next(900000) / 100, paper: { ...estimate.paper!, total: next(900000) / 100 } })),
      invoices: many((n) => ({ ...invoice, id: `i${n}`, job: `j${n}`, number: `2026-${n}`, what: say(25), sent: day(), closed: null, void: false, amount: next(900000) / 100, paper: { ...invoice.paper!, address: `${next(9999)} ${say(2)}\n${say(1)}, MO 64${next(999)}` } })),
      payments: Array.from({ length: JOBS * 2 }, (_, n) => ({ id: `p${n}`, invoice: `i${n % JOBS}`, day: day(), amount: next(90000) / 100, how: `Check ${next(9999)}` })), refunds: [] }
    const start = performance.now(), { data } = await exportZip(big, null, TODAY, 'es'), took = performance.now() - start
    expect(data.length).toBeLessThan(MAX_EXPORT / 2)
    expect(took).toBeLessThan(5000)
    expect(rowsOf(unzip(data)['facturas.csv']).length).toBe(JOBS)
  }, 20_000)
})
