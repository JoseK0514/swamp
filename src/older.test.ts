import { describe, expect, it } from 'vitest'
import { seed } from './domain/seed'
import type { State, View } from './domain/types'
import { pack, unpack, viewFor } from './domain/view'
import { current, olderJobs, wordsOf, type OlderQuery } from './older'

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
