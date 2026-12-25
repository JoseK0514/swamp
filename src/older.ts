import type { OlderReply } from '../server/api'
import type { OlderQuery } from '../server/input'
import type { View } from './domain/types'
import { unpack } from './domain/view'

// The older jobs are not in `view` (server/data.ts): the page asks for some of them when somebody looks for them. What came stays for a while, so going back finds the same list.

export type { OlderQuery }
/** Some older jobs as a view of their own, so the same rows draw them. `total` is how many there are. */
export interface Older { view: View; total: number }

const join = <T extends { id: string }>(a: T[], b: T[]) => { const has = new Set(a.map((x) => x.id)); return [...a, ...b.filter((x) => !has.has(x.id))] }
const lists = ['places', 'orders', 'visits', 'photos', 'files'] as const, money = ['orders', 'estimates', 'invoices', 'payments', 'refunds'] as const
function both(a: View, b: View): View {
  const joined = (names: readonly string[], x: object, y: object) => Object.fromEntries(names.map((n) => [n, join((x as Record<string, { id: string }[]>)[n], (y as Record<string, { id: string }[]>)[n])]))
  return { ...b, ...joined(lists, a, b), owner: a.owner && b.owner && { ...b.owner, ...joined(lists, a.owner, b.owner), ...joined(money, a.owner, b.owner) } }
}

/** `ask` gets the next ones from the server. */
export function olderJobs<F extends string>(ask: (query: OlderQuery) => Promise<OlderReply | F>) {
  const got = new Map<string, Older>()
  /** It changes when nothing that came before counts any more. */
  let era = 0
  return {
    get: (query: OlderQuery) => got.get(JSON.stringify(query)),
    /** Brings the first ones, or the ones after those that are here. Null when they came. */
    async more(query: OlderQuery): Promise<F | null> {
      const key = JSON.stringify(query), at = era, had = got.get(key)
      const r = await ask({ ...query, skip: had?.view.orders.length })
      if (typeof r === 'string') return r
      if (at !== era) return null
      const view = unpack(r.view)
      got.delete(key)
      got.set(key, { view: had ? both(had.view, view) : view, total: r.total })
      if (got.size > 30) got.delete(got.keys().next().value!)
      return null
    },
    some: () => got.size > 0,
    clear: () => { era++; got.clear() },
  }
}

/** The jobs of a list without the older ones that are here only because this page has them open: those are among the older ones. */
export const current = <T extends { id: string }>(view: Pick<View, 'older'>, orders: T[]): T[] => (view.older?.here.length ? orders.filter((o) => !view.older!.here.includes(o.id)) : orders)
/** How many of a list have not come yet. */
export const leftOf = (list?: Older) => (list ? Math.max(0, list.total - list.view.orders.length) : 0)
/** What the search sends: the words that the server can take. */
export const wordsOf = (typed: string) => [...typed.trim()].slice(0, 120).join('').split(/\s+/).filter(Boolean).slice(0, 12)
