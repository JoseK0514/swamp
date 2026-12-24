// Everything the software stores. Each list is one table in db/001_work_orders.sql, with the same names.

export type Lang = 'es' | 'en'
/** A calendar day in Puerto Rico, 2026-12-24. */
export type Day = string

export interface Person { id: string; name: string; email: string | null; role: 'owner' | 'crew'; active: boolean }
export interface Place { id: string; name: string; town: string; address: string; contact: string; phone: string; active: boolean }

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
  stage: 'open' | 'review' | 'done' | 'cancelled'
  closed: Day | null
  /** Owner only: the price the client suggested, and a private note. */
  limit: number | null
  note: string
}
export interface Task { id: string; job: string; position: number; what: string; done: Day | null; doneBy: string | null }
/** Planned while `report` is null. */
export interface Visit { id: string; job: string; day: Day; time: string | null; people: string[]; plan: string; report: string | null; by: string | null }
/** The picture itself is stored apart and opens only through /api/photo. */
export interface Photo { id: string; visit: string }

/** A draft while `sent` is null, then it waits for `answer`. Once sent it never changes: a new price is a new estimate. */
export interface Estimate { id: string; job: string; number: string | null; what: string; amount: number; taxRate: number | null; sent: Day | null; answer: 'approved' | 'declined' | 'withdrawn' | null; answered: Day | null; who: string }
/** A draft while `sent` is null. It gets its number when it is sent. */
export interface Invoice { id: string; job: string; number: string | null; what: string; amount: number; taxRate: number | null; sent: Day | null; due: Day | null; void: boolean }
export interface Payment { id: string; invoice: string; day: Day; amount: number; how: string }
export interface Settings { id: string; company: string; contact: string; taxRate: number | null; payDays: number }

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
}

export type CrewOrder = Omit<Order, 'limit' | 'note'>
export interface View {
  me: { id: string; name: string; role: Person['role'] }
  company: string
  people: { id: string; name: string }[]
  places: Place[]
  orders: CrewOrder[]
  tasks: Task[]
  visits: Visit[]
  photos: Photo[]
  /** Everything, prices included. Null for the crew. */
  owner: State | null
}

export type Problem = 'notAllowed' | 'gone' | 'sameNumber' | 'sameEmail' | 'missing' | 'locked' | 'tooMuch' | 'lastOwner' | 'future' | 'early' | 'waiting' | 'pending'
