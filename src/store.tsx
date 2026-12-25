import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { OlderReply, Reply } from '../server/api'
import { readAction, readPaper } from '../server/input'
import { inOrder, untilNextDay } from './answers'
import { act, type Action } from './domain/actions'
import { finishFile, MAX_COMPANY, privateByDefault, startFile, type Room } from './domain/files'
import { examples } from './domain/seed'
import { answerByLink, paperOf, type PaperStore, type PaperView } from './domain/paper'
import { dayOf, nowFor } from './domain/time'
import type { Day, Lang, State, View } from './domain/types'
import { unpack, viewFor } from './domain/view'
import { exportZip, type ExportCheck } from './export'
import { cleanName, fileUrl, sendFile, type SendOptions } from './files'
import type { Failure } from './labels'
import { olderJobs, type Older, type OlderQuery } from './older'
import { dataUrl } from './ui/photos'
import { forgetPlaces } from './ui/place'
import { belongTo, dropKept, keep, readKept } from './ui/typed'

// What the screens use. The live one talks to the server. The example one runs the same rules in this tab.

export const DEMO = import.meta.env.MODE === 'demo'
interface Store {
  today: Day
  view: View
  /** The newest copy at once. After an answer, `view` waits for the next drawing. */
  latest: () => View
  /** For an owner: what the photos and files take. */
  room?: Room
  /** Null when it was saved. */
  send: (action: Action) => Promise<Failure | null>
  addPhoto: (visit: string, id: string, picture: Blob) => Promise<Failure | null>
  photo: (id: string) => string
  /** The id comes from newId(). Sending the same file again with the same id is safe. */
  addFile: (file: File, where: Omit<SendOptions, 'company'>) => { done: Promise<Failure | null>; stop: () => void }
  /** The address of a file, for a link that opens in another tab. */
  fileUrl: (id: string) => string
  /** Prepares the lists of an owner, of a year or everything, and gives the address that downloads them. */
  takeData: (year: string | null, lang: Lang) => Promise<{ url: string; name: string } | Failure>
  /** Brings an older job whole into `view`, where it stays while somebody works on it. The page of a job does it by itself. */
  need: (job: string) => Promise<Failure | null>
  /** Lists of older jobs, only while `view.older` says that there are some. */
  older: { get: (query: OlderQuery) => Older | undefined; more: (query: OlderQuery) => Promise<Failure | null> }
  /** To another one of view.companies. Ids mean something else there, so it opens the first page. */
  switchCompany: (id: string) => void
  /** False when there was no connection. */
  signOut?: () => Promise<boolean>
  /** On every phone of this person, this one too. Null when it is done. */
  signOutAll?: () => Promise<Failure | null>
  /** Another company is on its way. What `view` has is still the one before: only its names may show. */
  opening?: { company: string; failed: boolean; retry: () => Promise<unknown> }
  /** Their session ended while they were writing. The page keeps the words, and they sign in over it. `later` closes that until they try to save. */
  ended?: { asks: boolean; later: () => void }
  /** Changes when somebody else comes in this tab. */
  round?: number
  /** The example preview only: look at it as another person, or as the customer. */
  become?: (id: string) => void
  /** The example preview only: what the customers received. */
  papers?: PaperStore & { list: () => { key: string; customer: string; paper: PaperView }[] }
  asCustomer?: boolean
}
const Context = createContext<Store>(null!)
export const useStore = () => useContext(Context)
/** The same rows, with a list of older jobs in place of `view`. */
export const With = ({ view, children }: { view: View; children: ReactNode }) => { const store = useStore(); return <Context value={{ ...store, view }}>{children}</Context> }
export const newId = () => crypto.randomUUID()

export function DemoStore({ children }: { children: ReactNode }) {
  const all = useRef<Record<string, State>>(null!)
  all.current ??= examples(Date.now())
  const pictures = useRef(new Map<string, string>())
  const [, draw] = useState(0)
  const [{ me, company, asCustomer }, setWho] = useState({ me: 'elena', company: 'main', asCustomer: false })
  const state = () => all.current[company]
  const person = state().people.find((p) => p.id === me)!
  const companies = Object.entries(all.current).filter(([, s]) => person.email && s.people.some((p) => p.active && p.email === person.email)).map(([id, s]) => ({ id, name: s.settings[0].company }))
  const keep = (s: State) => { all.current = { ...all.current, [company]: s }; draw((n) => n + 1) }
  const key = (id: string) => `${company}/${id}`
  /** Asked at each change, not at the last drawing. */
  const now = () => nowFor(state(), Date.now())
  /** The paper of a link that works. */
  const paperOn = (key: string) => {
    const s = state(), link = s.links.find((l) => l.key === key && !l.off), paper = link && paperOf(s, link, now().today)
    if (!link || !paper) throw new Error('link')
    return { link, paper }
  }
  const papers: Store['papers'] = {
    read: async (key) => ({ paper: paperOn(key).paper }),
    ask: async (key, request) => {
      const { link } = paperOn(key), ask = readPaper(JSON.parse(JSON.stringify(request)))
      if (ask.do === 'open') {
        if (!link.opened) keep({ ...state(), links: state().links.map((l) => (l === link ? { ...l, opened: now().at } : l)) })
        return { paper: paperOn(key).paper }
      }
      const r = answerByLink(state(), link, ask, now())
      if (r.ok) keep(r.state)
      return { paper: paperOn(key).paper, ...(!r.ok && r.problem !== 'missing' && { problem: r.problem }) }
    },
    // The newest first, also one that another price replaced.
    list: () => state().links.filter((l) => l.shared && !l.off).sort((a, b) => b.shared!.localeCompare(a.shared!)).flatMap((l) => {
      const s = state(), row = s.estimates.find((e) => e.id === l.estimate) ?? s.invoices.find((i) => i.id === l.invoice), paper = paperOf(s, l, now().today)
      return row?.paper && paper ? [{ key: l.key, customer: row.paper.customer, paper }] : []
    }),
  }
  const store: Store = {
    today: now().today, papers, asCustomer, room: person.role === 'owner' ? { used: state().files.reduce((n, f) => n + f.size, 0), limit: MAX_COMPANY } : undefined,
    view: viewFor(state(), person, { company, companies }),
    latest: () => viewFor(state(), person, { company, companies }),
    send: async (action) => {
      // The example refuses the same words and amounts that the server does.
      try { readAction(JSON.parse(JSON.stringify(action))) } catch { return 'input' }
      const r = act(state(), person, action, now())
      if (r.ok) keep(r.state)
      return r.ok ? null : r.problem
    },
    addPhoto: async (visit, id, picture) => {
      pictures.current.set(key(id), await dataUrl(picture))
      const s = state()
      keep({ ...s, photos: [...s.photos.filter((p) => p.id !== id), { id, visit }], visits: s.visits.map((v) => (v.coming.includes(id) ? { ...v, coming: v.coming.filter((x) => x !== id) } : v)) })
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
    takeData: async (year, lang) => {
      const { name, data } = await exportZip(state(), year, now().today, lang)
      return { name, url: URL.createObjectURL(new Blob([data], { type: 'application/zip' })) }
    },
    // The example has every job in its view.
    need: async () => null,
    older: { get: () => undefined, more: async () => null },
    switchCompany: (id) => { setWho({ me, company: id, asCustomer: false }); location.hash = 'today' },
    become: (id) => setWho(id === 'customer' ? { me: 'elena', company: 'main', asCustomer: true } : { me: id, company: 'main', asCustomer: false }),
  }
  return <Context value={store}>{children}</Context>
}

/** What the browser keeps, when it can. */
const saved = (where: () => Storage, key: string) => ({
  get: () => { try { return where().getItem(key) } catch { return null } },
  set: (value: string | null) => { try { if (value === null) where().removeItem(key); else where().setItem(key, value) } catch { /* private mode */ } },
})
/** The company of this tab, and the one that somebody chose last on this phone. Two tabs can be in two companies. */
const here = saved(() => sessionStorage, 'company'), last = saved(() => localStorage, 'company')
/** Whose things this tab has: a company and a person. */
const person = saved(() => sessionStorage, 'person')
/** Somebody of a company used this phone and did not sign out. The customer's page does not count a tap by them. */
const inside = saved(() => localStorage, 'inside')
/** Somebody signed out, here or in another tab. Without storage nobody knows. */
const signedOut = () => { try { return localStorage.getItem('inside') === null } catch { return false } }
const address = () => location.hash.slice(1) || 'today'
/** The job of the address: #job-ID, #job-ID-paper-ID with one of its papers open, or #job-ID-note-ID at one of its comments. */
export const jobIn = (screen: string): { job?: string; paper?: string } => { const [, job, paper] = screen.match(/^job-([\w-]+?)(?:-(?:paper|note)-([\w-]+))?$/) ?? []; return { job, paper } }

type Refusal = 'signed-out' | 'left' | 'input' | 'noRoom' | 'gone' | 'locked' | 'offline'
async function call<T = Reply>(company: string | null, path: string, init?: RequestInit, seconds = 15): Promise<T | Refusal> {
  try {
    const r = await fetch(path, { ...init, headers: { ...init?.headers, ...(company && { 'x-company': company }) }, signal: AbortSignal.timeout(seconds * 1000) })
    if (r.status === 401) return ((await r.json()) as { error?: string }).error === 'left' ? 'left' : 'signed-out'
    return r.ok ? ((await r.json()) as T) : r.status === 400 ? 'input' : r.status === 404 ? 'gone' : r.status === 409 ? 'locked' : r.status === 507 ? 'noRoom' : 'offline'
  } catch { return 'offline' }
}

interface Now {
  /** Null without a page of the company on the screen. */
  reply: Reply | null
  /** out: nobody is in. ended: their session ended, and the page is gone. over: it ended while they were writing, so they sign in over the page. later: they closed that. */
  door: 'out' | 'ended' | 'over' | 'later' | null
  failed: boolean
  /** The company that somebody asked for, until it comes. */
  next: string | null
  /** Changes when somebody else comes, so nothing of the one before stays open. */
  round: number
}
/** The session of this tab, outside of React: answers come between two drawings. */
function live(draw: (next: (now: Now) => Now) => void) {
  let now: Now = { reply: null, door: null, failed: false, next: null, round: 0 }
  const put = (change: Partial<Now>) => { now = { ...now, ...change }; draw(() => now) }
  /** It stays when the page is gone, for something that was still on its way. */
  let newest: Reply | null = null
  /** Null asks for the first one. The answer says which one it was. */
  let company = here.get() ?? last.get()
  /** The last older jobs that somebody opened without going to their page. */
  let needed: string[] = []
  /** Older jobs come only when they are named, so every request says which ones this page has open. */
  const open = () => [...new Set([jobIn(address()).job, ...needed])].filter((id) => id).join()
  /** What the newest reading asked for. */
  let carried = ''
  const older = olderJobs<Failure>(async (query) => {
    const r = await call<OlderReply>(company, '/api/work', { headers: { 'x-jobs': '', 'x-older': encodeURIComponent(JSON.stringify(query)) } })
    // Only a reading decides who has to sign in.
    if (r === 'signed-out' || r === 'left') { void refresh(); return 'signed-out' }
    return r
  })
  const names = (v?: View) => v && JSON.stringify([v.places, v.people])
  /** Ids mean something else for the next person, or in the next company. */
  const forget = () => { needed = []; older.clear() }
  /** How far the clock of this phone is from the one of the server. */
  let ahead = 0

  const order = inOrder<Reply, Failure>(async () => {
    carried = open()
    const asked = company, r = await call(asked, '/api/work', { headers: { 'x-jobs': carried } })
    if (r !== 'left' || !asked || asked !== company) return r
    // They only left the company that this tab remembers. Ids mean something else in the next one.
    company = null
    for (const place of [here, last]) if (place.get() === asked) place.set(null)
    forget()
    const other = await call(null, '/api/work', { headers: { 'x-jobs': '' } })
    if (typeof other !== 'string') location.hash = 'today'
    return other
  }, (r) => {
    if (r === 'signed-out' || r === 'left') {
      if (r === 'left' || signedOut()) return leave('out')
      // Their words are in the page, so it waits for them under the sign-in.
      return now.reply && keep(address()) ? put({ door: 'over', failed: false }) : leave('ended')
    }
    if (typeof r === 'string') return put({ failed: r === 'offline' })
    const view = unpack(r.view), { companyId, me } = view, who = `${companyId} ${me.id}`, before = person.get(), other = before !== null && before !== who && now.next !== companyId
    if (other) { forgetPlaces(); forget() }
    // Some became old, somebody opened one again, or a customer or a person has another name.
    else if (now.reply?.view.older?.jobs !== view.older?.jobs || (older.some() && names(now.reply?.view) !== names(view))) older.clear()
    person.set(who)
    belongTo(who)
    const kept = readKept()
    if (now.reply) { if (now.door) dropKept() } else if (kept && kept.at !== address()) history.replaceState(null, '', `#${kept.at}`)
    company = companyId
    here.set(company)
    inside.set('1')
    ahead = Date.now() - r.at
    // Only a reading brings the room. After a change, the one from before stays until the next.
    newest = { ...r, view, room: r.room ?? (view.owner && now.reply?.view.companyId === companyId ? now.reply.room : undefined) }
    put({ reply: newest, door: null, failed: false, next: null, round: now.round + Number(other) })
  })
  const { refresh } = order

  /** Takes the page away. After signing out, nothing of the company stays on the screen or in this browser. */
  function leave(door: 'out' | 'ended') {
    order.restart()
    forget()
    if (door === 'out') {
      company = null
      for (const place of [here, last, person, inside]) place.set(null)
      dropKept()
      forgetPlaces()
    }
    put({ reply: null, door, failed: false, next: null })
  }

  /** Somebody taken out of one company may still work in another. Only a reading decides who has to sign in. */
  const turnedAway = async (): Promise<Failure> => {
    const was = company, r = await refresh()
    return company && company !== was ? 'left' : r === 'signed-out' || r === 'left' ? 'signed-out' : 'offline'
  }
  const change = async (send: () => Promise<Reply | Failure>): Promise<Failure | null> => {
    const r = await order.change(send)
    if (typeof r !== 'string') {
      older.clear()
      // It can have changed one that was open. Only a reading says if it is still one of the older ones.
      if (now.reply?.view.older?.here.length) void refresh()
    }
    return r === 'signed-out' || r === 'left' ? turnedAway() : typeof r === 'string' ? r : r.problem ?? null
  }
  const post = (path: string, init: RequestInit, seconds?: number) => change(() => call(company, path, { method: 'POST', ...init, headers: { ...init.headers, 'x-jobs': open() } }, seconds))

  /** Another day began in the company since the last answer. */
  const newDay = () => !!now.reply && dayOf(Date.now() - ahead, now.reply.view.zone) !== now.reply.today
  return {
    refresh,
    /** The link worked. Without a connection now, the page says so and tries again. */
    enter: async () => { if (await refresh() === 'offline') put({ door: null }) },
    /** They closed the sign-in that was over their words. The next answer without a session opens it again. */
    later: () => put({ door: 'later' }),
    listen() {
      void refresh()
      const seen = () => {
        if (document.visibilityState === 'visible') { if (now.reply && !now.door) dropKept(); return void refresh() }
        // A phone can take the page away while somebody looks at something else.
        if (now.reply) keep(address())
      }
      const focused = () => { if (now.door || newDay()) void refresh(true) }
      const moved = (e: HashChangeEvent) => {
        // The link opened in this tab, in place of the page.
        if (now.door && now.reply && address().startsWith('entrar-')) { keep(new URL(e.oldURL).hash.slice(1) || 'today'); return leave('ended') }
        void refresh()
      }
      const elsewhere = (e: StorageEvent) => { if (now.reply && (e.key === 'inside' || e.key === null) && signedOut()) leave('out') }
      document.addEventListener('visibilitychange', seen)
      addEventListener('focus', focused)
      addEventListener('hashchange', moved)
      addEventListener('storage', elsewhere)
      return () => { document.removeEventListener('visibilitychange', seen); removeEventListener('focus', focused); removeEventListener('hashchange', moved); removeEventListener('storage', elsewhere) }
    },
    /** Reads again when the day of the company changes. Only without a connection does it try again, once a minute. A phone that slept reads when it wakes. */
    watchDay() {
      let timer: ReturnType<typeof setTimeout>, over = false
      const wait = () => { if (now.reply) timer = setTimeout(turn, newDay() ? 60_000 : untilNextDay(Date.now() - ahead, now.reply.view.zone) + 1000) }
      const turn = async () => { await refresh(true); if (!over) wait() }
      wait()
      return () => { over = true; clearTimeout(timer) }
    },
    actions: {
      // Nothing on a page asks before there is a first answer.
      latest: () => newest!.view,
      send: (action: Action) => post('/api/work', { headers: { 'content-type': 'application/json' }, body: JSON.stringify(action) }),
      addPhoto: async (visit: string, id: string, picture: Blob) => {
        const failure = await post(`/api/photo?id=${id}&visit=${visit}`, { headers: { 'content-type': 'image/jpeg' }, body: picture }, 60)
        return failure === 'offline' || failure === 'input' ? 'photo' as const : failure
      },
      // A picture cannot send a header.
      photo: (id: string) => `/api/photo?id=${id}&company=${company}`,
      addFile: (file: File, where: Omit<SendOptions, 'company'>) => {
        const { done, stop } = sendFile(file, { ...where, company: company!, jobs: open() })
        return { done: change(() => done), stop }
      },
      fileUrl: (id: string) => fileUrl(id, company!),
      takeData: async (year: string | null, lang: Lang) => {
        // A download cannot show a failure on the page, so the server says first if it will work.
        const url = `/api/export?${new URLSearchParams({ company: company!, lang, ...(year && { year }) })}`, r = await call<ExportCheck>(null, `${url}&check=1`, undefined, 60)
        if (r === 'signed-out' || r === 'left') { const why = await turnedAway(); return why === 'offline' ? 'noExport' as const : why }
        return typeof r === 'string' ? 'noExport' as const : r.fits ? { url, name: r.name } : 'bigExport' as const
      },
      need: async (id: string) => {
        if (jobIn(address()).job !== id) needed = [id, ...needed.filter((x) => x !== id)].slice(0, 5)
        // A change that was sent before this can take the place of the first reading, and its answer does not have the job.
        for (const _ of [1, 2]) {
          const r = await refresh(carried.split(',').includes(id))
          if (r || newest?.view.orders.some((o) => o.id === id)) return r === 'left' ? 'signed-out' : r
        }
        return null
      },
      older,
      switchCompany: (id: string) => {
        company = id
        forget()
        here.set(id)
        last.set(id)
        order.restart()
        put({ next: id, failed: false })
        location.hash = 'today'
        void refresh()
      },
      signOut: async () => {
        const r = await fetch('/api/auth/sign-out', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => null)
        if (!r?.ok) return false
        leave('out')
        return true
      },
      signOutAll: async (): Promise<Failure | null> => {
        const over = (r: Reply | Refusal) => r === 'left' || r === 'signed-out'
        const r = await call(company, '/api/work', { method: 'POST', headers: { 'content-type': 'application/json', 'x-jobs': '' }, body: JSON.stringify({ do: 'signOutPhones', id: newest!.view.me.id } satisfies Action) })
        if (typeof r !== 'string' ? r.problem : !over(r)) return typeof r === 'string' ? r as Failure : r.problem!
        // It was done before and its answer got lost, or this company does not have them any more. Only without any company is it done.
        if (over(r) && !over(await call(null, '/api/work', { headers: { 'x-jobs': '' } }))) return 'offline'
        leave('out')
        return null
      },
    },
  }
}

export function LiveStore({ children, door, waiting }: { children: ReactNode; door: (enter: () => Promise<void>, ended: boolean) => ReactNode; waiting: (failed: boolean, retry: () => Promise<unknown>) => ReactNode }) {
  const [now, draw] = useState<Now>({ reply: null, door: null, failed: false, next: null, round: 0 })
  const [session] = useState(() => live(draw))
  const { reply, failed, next, round } = now, today = reply?.today, zone = reply?.view.zone
  useEffect(() => session.listen(), [session])
  useEffect(() => session.watchDay(), [session, today, zone])

  // The sign-in page stays, with its button at work, until there is something to show in its place.
  if (!reply && now.door) return door(session.enter, now.door === 'ended')
  if (!reply) return waiting(failed, session.refresh)
  const opening = next ? { company: reply.view.companies.find((c) => c.id === next)?.name ?? '', failed, retry: session.refresh } : undefined
  const ended = now.door ? { asks: now.door === 'over', later: session.later } : undefined
  return <Context value={{ today: reply.today, view: reply.view, room: reply.room, opening, ended, round, ...session.actions }}>{children}</Context>
}
