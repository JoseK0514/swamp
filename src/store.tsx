import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Reply } from '../server/api'
import { act, type Action } from './domain/actions'
import { seed } from './domain/seed'
import { dayOf } from './domain/time'
import type { Day, State, View } from './domain/types'
import { viewFor } from './domain/view'
import type { Failure } from './labels'
import { dataUrl } from './ui/photos'

// What the screens use. The live one talks to the server. The example one runs the same rules in this tab.

export const DEMO = import.meta.env.MODE === 'demo'
interface Store {
  today: Day
  view: View
  /** Null when it was saved. */
  send: (action: Action) => Promise<Failure | null>
  addPhoto: (visit: string, id: string, picture: Blob) => Promise<Failure | null>
  photo: (id: string) => string
  signOut?: () => Promise<void>
  /** The example preview only: look at it as another person. */
  become?: (id: string) => void
}
const Context = createContext<Store>(null!)
export const useStore = () => useContext(Context)
export const newId = () => crypto.randomUUID()

export function DemoStore({ children }: { children: ReactNode }) {
  const today = dayOf(Date.now())
  const now = useRef<State>(null!)
  now.current ??= seed(today)
  const pictures = useRef(new Map<string, string>())
  const [, draw] = useState(0)
  const [me, setMe] = useState('elena')
  const person = now.current.people.find((p) => p.id === me)!
  const keep = (s: State) => { now.current = s; draw((n) => n + 1) }
  const store: Store = {
    today,
    view: viewFor(now.current, person),
    send: async (action) => {
      const r = act(now.current, person, action, today)
      if (r.ok) keep(r.state)
      return r.ok ? null : r.problem
    },
    addPhoto: async (visit, id, picture) => {
      pictures.current.set(id, await dataUrl(picture))
      keep({ ...now.current, photos: [...now.current.photos, { id, visit }] })
      return null
    },
    photo: (id) => pictures.current.get(id) ?? '',
    become: setMe,
  }
  return <Context value={store}>{children}</Context>
}

async function call(path: string, init?: RequestInit, seconds = 15): Promise<Reply | 'signed-out' | 'offline'> {
  try {
    const r = await fetch(path, { ...init, signal: AbortSignal.timeout(seconds * 1000) })
    return r.ok ? ((await r.json()) as Reply) : r.status === 401 ? 'signed-out' : 'offline'
  } catch { return 'offline' }
}

export function LiveStore({ children, door, waiting }: { children: ReactNode; door: (enter: () => void) => ReactNode; waiting: (failed: boolean, retry: () => void) => ReactNode }) {
  const [reply, setReply] = useState<Reply | null>(null)
  const [out, setOut] = useState(false)
  const [failed, setFailed] = useState(false)
  /** Counts requests, so a slow old answer never replaces a newer one or signs anybody out. */
  const turn = useRef(0)

  const receive = useCallback((mine: number, r: Awaited<ReturnType<typeof call>>): Failure | null => {
    if (r === 'offline') return r
    const newest = mine === turn.current
    if (r === 'signed-out') { if (newest) { setOut(true); setReply(null) } return r }
    if (newest) setReply(r)
    return r.problem ?? null
  }, [])
  const refresh = useCallback(async () => {
    const mine = ++turn.current
    setFailed(false)
    if (receive(mine, await call('/api/work')) === 'offline') setFailed(true)
  }, [receive])
  useEffect(() => {
    void refresh()
    const back = () => { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', back)
    addEventListener('hashchange', back)
    return () => { document.removeEventListener('visibilitychange', back); removeEventListener('hashchange', back) }
  }, [refresh])

  const rest = useMemo(() => ({
    send: async (action: Action) => receive(++turn.current, await call('/api/work', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(action) })),
    addPhoto: async (visit: string, id: string, picture: Blob) => {
      const failure = receive(++turn.current, await call(`/api/photo?id=${id}&visit=${visit}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: picture }, 60))
      return failure === 'offline' ? 'photo' as const : failure
    },
    photo: (id: string) => `/api/photo?id=${id}`,
    signOut: async () => {
      const r = await fetch('/api/auth/sign-out', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => null)
      if (r?.ok) { turn.current++; setReply(null); setOut(true) }
    },
  }), [receive])

  if (out) return door(() => { setOut(false); void refresh() })
  if (!reply) return waiting(failed, () => void refresh())
  return <Context value={{ today: reply.today, view: reply.view, ...rest }}>{children}</Context>
}
