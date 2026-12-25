import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Reply } from '../server/api'
import { readAction } from '../server/input'
import { act, type Action } from './domain/actions'
import { finishFile, privateByDefault, startFile } from './domain/files'
import { examples } from './domain/seed'
import { nowFor } from './domain/time'
import type { Day, Problem, State, View } from './domain/types'
import { viewFor } from './domain/view'
import { cleanName, fileUrl, sendFile, type SendOptions } from './files'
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
  /** The id comes from newId(). Sending the same file again with the same id is safe. */
  addFile: (file: File, where: Omit<SendOptions, 'company'>) => { done: Promise<Failure | null>; stop: () => void }
  /** The address of a file, for a link that opens in another tab. */
  fileUrl: (id: string) => string
  /** To another one of view.companies. Ids mean something else there, so it opens the first page. */
  switchCompany: (id: string) => void
  signOut?: () => Promise<void>
  /** The example preview only: look at it as another person. */
  become?: (id: string) => void
}
const Context = createContext<Store>(null!)
export const useStore = () => useContext(Context)
export const newId = () => crypto.randomUUID()

export function DemoStore({ children }: { children: ReactNode }) {
  const all = useRef<Record<string, State>>(null!)
  all.current ??= examples(Date.now())
  const pictures = useRef(new Map<string, string>())
  const [, draw] = useState(0)
  const [{ me, company }, setWho] = useState({ me: 'elena', company: 'main' })
  const state = () => all.current[company]
  const person = state().people.find((p) => p.id === me)!
  const companies = Object.entries(all.current).filter(([, s]) => person.email && s.people.some((p) => p.active && p.email === person.email)).map(([id, s]) => ({ id, name: s.settings[0].company }))
  const keep = (s: State) => { all.current = { ...all.current, [company]: s }; draw((n) => n + 1) }
  const key = (id: string) => `${company}/${id}`
  /** Asked at each change, not at the last drawing. */
  const now = () => nowFor(state(), Date.now())
  const store: Store = {
    today: now().today,
    view: viewFor(state(), person, { company, companies }),
    send: async (action) => {
      // The example refuses the same words and amounts that the server does.
      try { readAction(JSON.parse(JSON.stringify(action))) } catch { return 'input' }
      const r = act(state(), person, action, now())
      if (r.ok) keep(r.state)
      return r.ok ? null : r.problem
    },
    addPhoto: async (visit, id, picture) => {
      pictures.current.set(key(id), await dataUrl(picture))
      keep({ ...state(), photos: [...state().photos, { id, visit }] })
      return null
    },
    photo: (id) => pictures.current.get(key(id)) ?? '',
    addFile: (file, { id, job, folder, private: hidden = privateByDefault(folder), onProgress }) => {
      const started = startFile(state(), person, { id, job, folder, name: cleanName(file.name), size: file.size, private: hidden }, now())
      const done = started.ok ? finishFile(started.state, person, id, now()) : started
      if (done.ok) {
        pictures.current.set(key(id), URL.createObjectURL(file))
        onProgress?.(1)
        keep(done.state)
      }
      return { done: Promise.resolve(done.ok ? null : done.problem), stop: () => {} }
    },
    fileUrl: (id) => {
      // The files of the example have a name and nothing inside.
      if (!pictures.current.has(key(id))) pictures.current.set(key(id), URL.createObjectURL(new Blob(['Example file / Archivo de ejemplo'], { type: 'text/plain;charset=utf-8' })))
      return pictures.current.get(key(id))!
    },
    switchCompany: (id) => { setWho({ me, company: id }); location.hash = 'today' },
    become: (id) => setWho({ me: id, company: 'main' }),
  }
  return <Context value={store}>{children}</Context>
}

/** The company somebody looked at last, on this phone. */
const remembered = {
  get: () => { try { return localStorage.getItem('company') } catch { return null } },
  set: (id: string | null) => { try { if (id) localStorage.setItem('company', id); else localStorage.removeItem('company') } catch { /* private mode */ } },
}

async function call(company: string | null, path: string, init?: RequestInit, seconds = 15): Promise<Reply | 'signed-out' | 'input' | 'noRoom' | 'offline'> {
  try {
    const r = await fetch(path, { ...init, headers: { ...init?.headers, ...(company && { 'x-company': company }) }, signal: AbortSignal.timeout(seconds * 1000) })
    return r.ok ? ((await r.json()) as Reply) : r.status === 401 ? 'signed-out' : r.status === 400 ? 'input' : r.status === 507 ? 'noRoom' : 'offline'
  } catch { return 'offline' }
}

export function LiveStore({ children, door, waiting }: { children: ReactNode; door: (enter: () => void) => ReactNode; waiting: (failed: boolean, retry: () => void) => ReactNode }) {
  const [reply, setReply] = useState<Reply | null>(null)
  const [out, setOut] = useState(false)
  const [failed, setFailed] = useState(false)
  /** Counts requests, so a slow old answer never replaces a newer one or signs anybody out. */
  const turn = useRef(0)
  /** Changes on their way. A reading that starts meanwhile could show the time before them, so it waits for the last one. */
  const changes = useRef({ going: 0, again: false })
  /** Null asks for the first one. The answer says which one it was. */
  const company = useRef(remembered.get())

  const receive = useCallback(<F extends string>(mine: number, r: Reply | F): F | Problem | null => {
    const newest = mine === turn.current
    if (r === 'signed-out' && newest) { setOut(true); setReply(null) }
    if (typeof r === 'string') return r
    // An upload can end after somebody went to another company.
    if (newest && (company.current ?? r.view.companyId) === r.view.companyId) { company.current = r.view.companyId; setReply(r) }
    return r.problem ?? null
  }, [])
  const refresh = useCallback(async () => {
    if (changes.current.going) return void (changes.current.again = true)
    const mine = ++turn.current
    setFailed(false)
    let r = await call(company.current, '/api/work')
    // Perhaps they only left the company that this phone remembers. Ids mean something else in the next one.
    if (r === 'signed-out' && company.current && mine === turn.current) {
      company.current = null
      remembered.set(null)
      r = await call(null, '/api/work')
      if (typeof r !== 'string') location.hash = 'today'
    }
    if (receive(mine, r) === 'offline') setFailed(true)
  }, [receive])
  useEffect(() => {
    void refresh()
    const back = () => { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', back)
    addEventListener('hashchange', back)
    return () => { document.removeEventListener('visibilitychange', back); removeEventListener('hashchange', back) }
  }, [refresh])

  /** Somebody taken out of one company may still work in another. Only the reading decides who has to sign in. */
  const turnedAway = useCallback(async () => {
    await refresh()
    return company.current ? 'left' as const : 'signed-out' as const
  }, [refresh])
  const change = useCallback(async (path: string, init: RequestInit, seconds?: number) => {
    const mine = ++turn.current
    const now = changes.current
    // Two at once can answer in the other order, so the end is read again.
    if (now.going++) now.again = true
    const r = await call(company.current, path, { method: 'POST', ...init }, seconds)
    now.going--
    if (r === 'signed-out') return turnedAway()
    const failure = receive(mine, r)
    // Without an answer, perhaps it was saved.
    if (!now.going && (now.again || r === 'offline')) { now.again = false; void refresh() }
    return failure
  }, [receive, refresh, turnedAway])

  const rest = useMemo(() => ({
    send: (action: Action) => change('/api/work', { headers: { 'content-type': 'application/json' }, body: JSON.stringify(action) }),
    addPhoto: async (visit: string, id: string, picture: Blob) => {
      const failure = await change(`/api/photo?id=${id}&visit=${visit}`, { headers: { 'content-type': 'image/jpeg' }, body: picture }, 60)
      return failure === 'offline' || failure === 'input' ? 'photo' as const : failure
    },
    // A picture cannot send a header.
    photo: (id: string) => `/api/photo?id=${id}&company=${company.current}`,
    addFile: (file: File, where: Omit<SendOptions, 'company'>) => {
      const { done, stop } = sendFile(file, { ...where, company: company.current! })
      const end = async (r: Awaited<typeof done>): Promise<Failure | null> => {
        if (r === 'signed-out') return turnedAway()
        if (typeof r === 'string') return r
        // A change on its way brings a newer view than this one.
        if (changes.current.going) { changes.current.again = true; return null }
        return receive<never>(++turn.current, r)
      }
      return { done: done.then(end), stop }
    },
    fileUrl: (id: string) => fileUrl(id, company.current!),
    switchCompany: (id: string) => {
      company.current = id
      remembered.set(id)
      setReply(null)
      location.hash = 'today'
      changes.current = { going: 0, again: false }
      void refresh()
    },
    signOut: async () => {
      const r = await fetch('/api/auth/sign-out', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => null)
      if (r?.ok) { turn.current++; company.current = null; remembered.set(null); setReply(null); setOut(true) }
    },
  }), [receive, refresh, change, turnedAway])

  if (out) return door(() => { setOut(false); void refresh() })
  if (!reply) return waiting(failed, () => void refresh())
  return <Context value={{ today: reply.today, view: reply.view, ...rest }}>{children}</Context>
}
