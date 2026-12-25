// Everything the software stores for one company. Each list is one table in db/, with the same names.

export type Lang = 'es' | 'en'
/** A calendar day where the company is, 2026-12-24. */
export type Day = string
/** When something happens: the day where the company is and the exact moment, 2026-12-24T15:04:05.000Z. */
export interface Now { today: Day; at: string }

/** Where a company can be, the mainland first, from east to west. */
export const ZONES = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu', 'America/Puerto_Rico'] as const
export type Zone = (typeof ZONES)[number]

export interface Company { id: string; name: string }

export interface Person { id: string; name: string; email: string | null; role: 'owner' | 'crew'; active: boolean }
/** `town` is the city. `state` is two letters, and `zip` has five digits, or nine with a dash. Each one can be empty. */
export interface Place { id: string; name: string; town: string; state: string; zip: string; address: string; contact: string; phone: string; active: boolean }

export interface Order {
  id: string
  /** The number on the client's paper. */
  number: string
  place: string
  title: string
  about: string
  issued: Day
  /** Days allowed to finish, counted from `issued`, or from `started` when the job waited for an estimate. */
  days: number | null
  crew: string[]
  /** The job waits for an approved estimate. `started` is the day it was approved, or the owner said to begin anyway. */
  quote: boolean
  started: Day | null
  /** The day the work began. Moving the card sets it, and so does the first finished task or visit. */
  begun: Day | null
  stage: 'open' | 'review' | 'done' | 'cancelled'
  closed: Day | null
  /** Why the work is stopped, such as waiting for materials. Empty when it is not. */
  hold: string
  urgent: boolean
  /** Owner only: the price the client suggested, and a private note. */
  limit: number | null
  note: string
  /** Owner only: the day they said that this finished job has nothing more to bill. */
  settled: Day | null
}
export interface Task { id: string; job: string; position: number; what: string; done: Day | null; doneBy: string | null; who: string | null; due: Day | null }
/** Planned while `report` is null. */
export interface Visit { id: string; job: string; day: Day; time: string | null; people: string[]; plan: string; report: string | null; by: string | null }
/** The picture itself is stored apart and opens only through /api/photo. */
export interface Photo { id: string; visit: string }

/** A draft while `sent` is null, then it waits for `answer`. Once sent it never changes: a new price is a new estimate. */
export interface Estimate { id: string; job: string; number: string | null; what: string; amount: number; taxRate: number | null; sent: Day | null; answer: 'approved' | 'declined' | 'withdrawn' | null; answered: Day | null; who: string }
/** A draft while `sent` is null. It gets its number when it is sent. */
export interface Invoice { id: string; job: string; number: string | null; what: string; amount: number; taxRate: number | null; sent: Day | null; due: Day | null; void: boolean }
export interface Payment { id: string; invoice: string; day: Day; amount: number; how: string }
/** The five places of the board, and `cancelled` outside it. */
export type Phase = 'quote' | 'todo' | 'working' | 'review' | 'done' | 'cancelled'

export const FOLDERS = ['plans', 'permits', 'contracts', 'receipts', 'photos', 'other'] as const
export type Folder = (typeof FOLDERS)[number]
/** `job` is null for a file of the business, which only the owner sees. `ready` is false while it is still arriving. */
export interface File { id: string; job: string | null; folder: Folder; name: string; type: string; size: number; by: string | null; at: string; private: boolean; ready: boolean }

/** What happened, as a code and its values. The screens put it in words. People, visits and files are ids. */
export type Event =
  | { code: 'created' }
  | { code: 'moved'; from: Phase; to: Phase }
  | { code: 'hold'; hold: string }
  | { code: 'crew'; added: string[]; removed: string[] }
  | { code: 'task'; what: string; done: boolean }
  | { code: 'visit'; visit: string; day: Day; tasks: string[] }
  | { code: 'file'; file: string; name: string; folder: Folder; removed: boolean }
  // Private, always.
  | { code: 'estimate'; number: string; total: number }
  | { code: 'answer'; number: string; answer: Estimate['answer'] }
  | { code: 'invoice'; number: string; total: number; void: boolean }
  | { code: 'payment'; number: string; amount: number; removed: boolean }
/** The conversation and the history of a job. A comment has `text`, an event has `data`. The crew never receives a private one. */
export interface Note { id: string; job: string; by: string | null; at: string; kind: 'comment' | 'event'; text: string; data: Event | null; private: boolean }

/** `taxName` is what the business calls its tax on paper. The software never decides if something is taxed. */
export interface Settings { id: string; company: string; contact: string; zone: Zone; state: string; taxName: string; taxRate: number | null; payDays: number }
/** What a company has until its owner chooses. */
export const DEFAULTS: Omit<Settings, 'id' | 'company'> = { contact: '', zone: 'America/New_York', state: '', taxName: 'Sales tax', taxRate: null, payDays: 30 }

export interface State {
  settings: Settings[]
  people: Person[]
  places: Place[]
  orders: Order[]
  tasks: Task[]
  visits: Visit[]
  photos: Photo[]
  estimates: Estimate[]
  invoices: Invoice[]
  payments: Payment[]
  notes: Note[]
  files: File[]
}

export type CrewOrder = Omit<Order, 'limit' | 'note' | 'settled'>
export interface View {
  me: { id: string; name: string; role: Person['role'] }
  /** The name of the business. */
  company: string
  companyId: string
  /** Every company of this person, for the switcher. */
  companies: Company[]
  /** The hours of notes and files are shown in this zone, never in the one of the phone. */
  zone: Zone
  people: { id: string; name: string }[]
  places: Place[]
  orders: CrewOrder[]
  tasks: Task[]
  visits: Visit[]
  photos: Photo[]
  notes: Note[]
  /** Only the ones that finished arriving. */
  files: File[]
  /** Everything, prices included. Null for the crew. */
  owner: State | null
}

export type Problem = 'notAllowed' | 'gone' | 'sameNumber' | 'sameEmail' | 'missing' | 'locked' | 'tooMuch' | 'lastOwner' | 'ownAccess' | 'future' | 'early' | 'waiting' | 'pending' | 'fileType' | 'fileSize' | 'full'
export type Result = { ok: true; state: State } | { ok: false; problem: Problem }
