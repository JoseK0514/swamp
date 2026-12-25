import { useEffect, useRef, useState } from 'react'
import { useLabels, type Failure } from '../labels'
import { useLang } from '../lang'
import type { Older, OlderQuery } from '../older'
import { useStore } from '../store'
import { Button } from './kit'

// The older jobs come from the server when somebody looks for them. Without a connection, the list says so in its place.

/** Some of the older jobs, or none with a null query. They come by themselves the first time, and `more` brings the next ones. */
export function useOlder(query: OlderQuery | null) {
  const { older, view } = useStore()
  const asked = query && view.older?.jobs ? query : null, key = asked && JSON.stringify(asked)
  const [failed, setFailed] = useState<{ key: string; failure: Failure } | null>(null)
  /** While they come again after a change, the ones before stay. */
  const last = useRef<{ key: string; list: Older } | null>(null)
  const got = asked ? older.get(asked) : undefined
  if (key && got) last.current = { key, list: got }
  const list = got ?? (last.current?.key === key ? last.current?.list : undefined)
  const [, draw] = useState(0), [lost, lose] = useState(0), now = useRef(key)
  now.current = key
  const more = async () => {
    const failure = await older.more(asked!)
    setFailed(failure && { key: key!, failure })
    draw((n) => n + 1)
    // A change made this answer old before it came. Only what is still on the screen asks once more.
    if (!failure && now.current === key && !older.get(asked!)) lose((n) => n + 1)
    return failure
  }
  const wrong = failed?.key === key ? failed : null
  useEffect(() => { if (key && !got && !wrong) void more() }, [key, !got, lost])
  // One that somebody opened again is with the others.
  const here = new Set(view.orders.map((o) => o.id)), again = (id: string) => here.has(id) && !view.older?.here.includes(id)
  const jobs = list?.view.orders.filter((o) => !again(o.id)).sort((a, b) => (b.closed ?? '').localeCompare(a.closed ?? '')) ?? []
  return { list, jobs, total: list?.total ?? 0, more, failure: wrong?.failure ?? null, waits: !!key && !list && !wrong }
}

/** What did not come, and a button to ask again. */
export function TryAgain({ failure, more }: { failure: Failure; more: () => Promise<unknown> }) {
  const { tx } = useLang()
  const { problem } = useLabels()
  return <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm"><p role="alert" className="text-soft">{failure === 'offline' ? tx('Sin conexión.', 'No connection.') : problem[failure]}</p><Button onClick={more}>{tx('Intentar otra vez', 'Try again')}</Button></div>
}

/** The page of an older job asks for it. "wait" while it comes, what went wrong, or null: then it is not here. */
export function useOlderJob(id: string, missing: boolean): 'wait' | { failure: Failure; more: () => Promise<unknown> } | null {
  const { need, view } = useStore()
  const [looked, setLooked] = useState<Failure | 'done' | null>(null)
  const more = async () => setLooked(await need(id) ?? 'done')
  const ask = missing && !!view.older?.jobs
  useEffect(() => { if (ask && !looked) void more() }, [ask])
  return !ask || looked === 'done' ? null : looked ? { failure: looked, more } : 'wait'
}

/** What somebody types, once they stop for a moment. */
export function useTyped(words: string) {
  const [still, setStill] = useState(words)
  useEffect(() => { const timer = setTimeout(() => setStill(words), 300); return () => clearTimeout(timer) }, [words])
  return still
}
