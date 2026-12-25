import { describe, expect, it } from 'vitest'
import { seed } from './domain/seed'
import type { State, View } from './domain/types'
import { pack, unpack, viewFor } from './domain/view'
import { current, leftOf, olderJobs, wordsOf, type OlderQuery } from './older'
import { foundLine } from './words'

const s = seed('2026-06-15'), at = { company: 'main', companies: [] }
const as = (id: string, state = s) => viewFor(state, state.people.find((p) => p.id === id)!, at)
const only = (...jobs: string[]): State => ({ ...s, orders: s.orders.filter((o) => jobs.includes(o.id)), invoices: s.invoices.filter((i) => jobs.includes(i.job)) })

describe('a view on its way to the page', () => {
  it('has nothing twice, and is the same one again in the page', () => {
    for (const id of ['elena', 'dana', 'marta']) {
      const view = as(id), sent = JSON.parse(JSON.stringify(pack(view)))
      expect(unpack(sent)).toEqual(view)
      if (view.owner) expect(JSON.stringify(sent).length).toBeLessThan(JSON.stringify(view).length * 0.7)
    }
  })
  it('also understands a server from before, which sends it whole', () => { const view = as('elena'); expect(unpack(JSON.parse(JSON.stringify(view)) as View)).toEqual(view) })
})

describe('the older jobs that the page asked for', () => {
  const [a, b, c] = s.orders.map((o) => o.id), asked: OlderQuery[] = []
  const pages = [only(a, b), only(b, c)]
  const list = () => olderJobs<'offline'>(async (q) => { asked.push(q); return { view: pack(as('elena', pages[q.skip ? 1 : 0])) as View, total: 3 } })
  it('puts the next ones after the ones before, each one once', async () => {
    const older = list()
    expect(older.get({})).toBeUndefined()
    await older.more({})
    await older.more({})
    expect(asked.map((q) => q.skip)).toEqual([undefined, 2])
    const { view, total } = older.get({})!
    expect(view.orders.map((o) => o.id)).toEqual([a, b, c])
    expect(view.owner!.orders.map((o) => o.id)).toEqual([a, b, c])
    expect(new Set(view.owner!.invoices.map((i) => i.id)).size).toBe(view.owner!.invoices.length)
    expect(total).toBe(3)
  })
  it('keeps nothing that comes after somebody left', async () => {
    const older = list(), coming = older.more({})
    older.clear()
    expect(await coming).toBeNull()
    expect(older.get({})).toBeUndefined()
  })
  it('says why nothing came, and keeps what it had', async () => {
    let off = false
    const older = olderJobs<'offline'>(async () => (off ? 'offline' : { view: as('elena', pages[0]), total: 3 }))
    await older.more({})
    off = true
    expect(await older.more({})).toBe('offline')
    expect(older.get({})!.view.orders).toHaveLength(2)
  })
  it('leaves an older job that is open out of the lists of now', () => {
    expect(current({ older: { jobs: 9, here: [a], number: '', who: [] } }, s.orders).map((o) => o.id)).not.toContain(a)
    expect(current({}, s.orders)).toBe(s.orders)
  })
  it('sends only words that the server takes', () => {
    expect(wordsOf('  Roof  21 ')).toEqual(['Roof', '21'])
    expect(wordsOf('')).toEqual([])
    expect(wordsOf('a '.repeat(500))).toHaveLength(12)
    expect(() => encodeURIComponent(wordsOf('😀'.repeat(300)).join())).not.toThrow()
  })
})

describe('what the search says to whoever cannot see it', () => {
  const says = (it: Partial<Parameters<typeof foundLine>[1]>, lang: 'en' | 'es' = 'en') => foundLine((es, en) => (lang === 'es' ? es : en), { count: 0, left: 0, more: '', ...it })
  it('counts also the older jobs that are not in the list yet', () => {
    expect([says({}), says({ count: 1 }), says({ count: 53 })]).toEqual(['Nothing matches.', '1 result', '53 results'])
    // Totals of 51, 100 and 163, with 50 and then 100 of them here.
    expect([[50, 1], [50, 50], [50, 113], [100, 63]].map(([count, left]) => says({ count, left }))).toEqual(['51 results, 50 in the list', '100 results, 50 in the list', '163 results, 50 in the list', '163 results, 100 in the list'])
    expect([says({ count: 50, left: 1 }, 'es'), says({ count: 1 }, 'es')]).toEqual(['51 resultados, 50 en la lista', '1 resultado'])
  })
  it('never leaves out why some are missing', () => {
    expect([says({ count: 3, more: 'No connection.' }), says({ more: 'No connection.' }), says({ count: 50, left: 9, more: 'No connection.' })]).toEqual(['3 results. No connection.', 'Nothing matches. No connection.', '59 results, 50 in the list. No connection.'])
  })
})
describe('page after page', () => {
  it('brings 51, 100, 151 and 5,000 with no repeated one, and then there are none left', async () => {
    for (const total of [51, 100, 151, 5000]) {
      const rows = Array.from({ length: total }, (_, i) => ({ ...s.orders[0], id: `o${i}` })), older = olderJobs<'offline'>(async (q) => ({ view: as('dana', { ...s, orders: rows.slice(q.skip ?? 0, (q.skip ?? 0) + 50) }), total }))
      const query = { words: ['roof'] }, left: number[] = []
      do { await older.more(query); left.push(leftOf(older.get(query))) } while (left.at(-1))
      expect(left).toHaveLength(Math.ceil(total / 50))
      expect(older.get(query)!.view.orders.map((o) => o.id)).toEqual(rows.map((o) => o.id))
    }
    expect(leftOf(undefined)).toBe(0)
  })
})
