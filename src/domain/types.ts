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

/** An owner sees everything. A manager runs all the work and never sees money or what is private. The crew sees its own jobs. */
export const ROLES = ['owner', 'manager', 'crew'] as const
export interface Person { id: string; name: string; email: string | null; role: (typeof ROLES)[number]; active: boolean }
/** Plans the work of everybody: an owner or a manager. */
export const runs = (p: Pick<Person, 'role'>) => p.role !== 'crew'
/** `town` is the city. `state` is two letters, and `zip` has five digits, or nine with a dash. Each one can be empty. */
export interface Place { id: string; name: string; town: string; state: string; zip: string; address: string; contact: string; phone: string; active: boolean; email: string | null; /** Of their papers. */ lang: Lang }
/** The crew gets a place without its email and language. */
export type SeenPlace = Omit<Place, 'email' | 'lang'> & Partial<Pick<Place, 'email' | 'lang'>>

/** Why a job stops or its date moves. It is stored as a code, so each person reads it in their language. */
export const CAUSES = ['material', 'customer', 'permit', 'weather', 'people', 'other'] as const
export type Cause = (typeof CAUSES)[number]

export interface Order {
  id: string
  /** The number on the customer's paper, or empty. One customer never has the same number twice. */
  number: string
  place: string
  title: string
  about: string
  issued: Day
  /** The day the customer expects it. While the job waits for its approval, it is only the day they want. */
  due: Day | null
  /** The first day that was promised. It stays when `due` moves. */
  first: Day | null
  crew: string[]
  /** The job waits for an approved estimate. `started` is the day it was approved, or the owner said to begin anyway. */
  quote: boolean
  started: Day | null
  /** The day the work began. Moving the card sets it, and so does the first finished task or visit. */
  begun: Day | null
  stage: 'open' | 'review' | 'done' | 'cancelled'
  closed: Day | null
  /** The work is stopped while `holdWhy` is not null. `hold` is a note as somebody wrote it, or empty. `holdCheck` is the day to look at it again. */
  hold: string
  holdWhy: Cause | null
  holdCheck: Day | null
  urgent: boolean
  /** Owner only: the price the client suggested, and a private note. */
  limit: number | null
  note: string
  /** Owner only: the day they said that this finished job has nothing more to bill. */
  settled: Day | null
}
/** Without a `job` it is a to-do of `who`, and `by` is the person who made it. `by` is null for the tasks of a job. */
export interface Task { id: string; job: string | null; position: number; what: string; done: Day | null; doneBy: string | null; who: string | null; due: Day | null; by: string | null }
/** What somebody still believes about a visit that changed. `place` is the customer when that is what changed, or null. `off`: this person no longer goes. */
export interface Was { day: Day; time: string | null; place: string | null; off?: true }
/** How long a visit can take, in minutes. */
export const LENGTHS = [30, 60, 90, 120, 180, 240, 360, 480] as const
/** Planned while `report` is null. `was`: by person, only whoever has not opened it since it changed. `minutes` is null when nobody said how long it takes. `coming`: photos of its report that are still on the phone of `by`. */
export interface Visit { id: string; job: string; day: Day; time: string | null; people: string[]; plan: string; report: string | null; by: string | null; was: Record<string, Was>; minutes: number | null; coming: string[] }
/** The picture itself is stored apart and opens only through /api/photo. */
export interface Photo { id: string; visit: string }

/** One line of a finished paper. Today there is always one: qty 1, unit ''. */
export interface Line { what: string; qty: number; unit: string; price: number; taxed: boolean; amount: number }
/** What a paper says around its number and dates, copied when it is finished. Null in a draft. It never changes. */
export interface Paper {
  lang: Lang
  company: string; contact: string; phone: string; legal: string; howToPay: string
  customer: string
  /** One or two rows, already joined. */
  address: string
  job: { number: string; title: string }
  lines: Line[]; subtotal: number; tax: { name: string; rate: number; amount: number } | null; total: number
  /** An estimate made after an approval: what it does with the approved ones, by number. */
  before: { replaces: boolean; numbers: string[] } | null
  /** An invoice for the work: the deposits that it subtracts, after tax. `paid`: it is what they paid on a closed invoice. */
  credits: { invoice: string; number: string; amount: number; paid?: true }[]
}
/** A draft while `sent` is null, then it waits for `answer`. Once finished it never changes: a new price is a new estimate. */
export interface Estimate {
  id: string; job: string; number: string | null; what: string; amount: number; taxRate: number | null; sent: Day | null
  /** The last day to approve by link. Null in a draft: 30 days after its date. Null once finished: it never expires. */
  until: Day | null
  deposit: number | null
  /** The approved estimates whose place it takes. Empty is extra work or a first price. Null: nobody said yet. */
  replaces: string[] | null
  answer: 'approved' | 'changes' | 'declined' | 'withdrawn' | null; answered: Day | null; who: string
  /** What the customer wrote with the answer. */
  said: string
  /** The moment of an answer that came by link. Null when an owner recorded it. */
  linkAt: string | null
  /** An answer by link that no owner opened yet. */
  unseen: boolean
  paper: Paper | null
}
/** A draft while `sent` is null. It gets its number when it is finished. A deposit has no tax, and the invoice for the work subtracts it. `void`: it asks for nothing more. `closed` is the day that an owner stopped asking for the rest and kept what was paid, and then it is `void` too. */
export interface Invoice { id: string; job: string; kind: 'work' | 'deposit'; number: string | null; what: string; amount: number; taxRate: number | null; sent: Day | null; due: Day | null; void: boolean; closed: Day | null; paper: Paper | null }
export interface Payment { id: string; invoice: string; day: Day; amount: number; how: string }
/** Money given back, of what an invoice received. */
export type Refund = Payment
/** The address of one paper for its customer. `key` is what opens it. `shared`: an owner used Share or Copy. `opened`: somebody tapped something on the page. A stopped one never works again. */
export interface Link { id: string; key: string; estimate: string | null; invoice: string | null; shared: string | null; opened: string | null; off: boolean }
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
  /** Without `why` and `hold`, the work goes on. Older lines have only `hold`. */
  | { code: 'hold'; hold: string; why?: Cause | null; check?: Day | null }
  | { code: 'due'; from: Day | null; to: Day | null; why: Cause | null }
  | { code: 'crew'; added: string[]; removed: string[] }
  /** Who was taken off a visit that is still to come. `day` is the day of the visit. */
  | { code: 'off'; visit: string; day: Day; people: string[] }
  | { code: 'task'; what: string; done: boolean }
  | { code: 'visit'; visit: string; day: Day; tasks: string[] }
  | { code: 'file'; file: string; name: string; folder: Folder; removed: boolean }
  // Private, always.
  | { code: 'estimate'; number: string; total: number }
  /** `link`: the customer answered by the link, as `who` and with the words `said`. */
  | { code: 'answer'; number: string; answer: Estimate['answer']; who?: string; said?: string; link?: true }
  | { code: 'invoice'; number: string; total: number; void: boolean }
  | { code: 'payment'; number: string; amount: number; removed: boolean; payment?: string }
  /** `paid` stays, and nobody asks for `left` any more. */
  | { code: 'closed'; number: string; paid: number; left: number }
  | { code: 'refund'; number: string; amount: number; removed: boolean; refund: string }
/** The conversation and the history of a job. A comment has `text`, an event has `data`. The crew never receives a private one. `by` is null when it was the customer. `unseen`: the crew wrote it, and no owner or manager has read it yet. */
export interface Note { id: string; job: string; by: string | null; at: string; kind: 'comment' | 'event'; text: string; data: Event | null; private: boolean; unseen: boolean }

/** `taxName` is what the business calls its tax on paper. The software never decides if something is taxed. */
export interface Settings { id: string; company: string; contact: string; zone: Zone; state: string; taxName: string; taxRate: number | null; payDays: number; /** On every paper, and the customer can call it. */ phone: string; /** A license or other words for every paper. */ legal: string; howToPay: string }
/** What a company has until its owner chooses. */
export const DEFAULTS: Omit<Settings, 'id' | 'company'> = { contact: '', zone: 'America/New_York', state: '', taxName: 'Sales tax', taxRate: null, payDays: 30, phone: '', legal: '', howToPay: '' }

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
  refunds: Refund[]
  links: Link[]
  notes: Note[]
  files: File[]
  /** Only in a copy without the older jobs (server/data.ts). Without it, everything is here. */
  rest?: Rest
}
/** A job stays in every copy for this many days after it closes, and as long as it is open. An owner's copy also keeps the ones with something left to do about money. The others are the older ones. */
export const RECENT = 90
/** What the rules and the totals need from the jobs that a copy does not have. */
export interface Rest {
  /** The highest number of the estimates and of the invoices of each year, in the whole company. */
  numbers: string[]
  /** The highest number of a job in the whole company, or empty. */
  job: string
  /** What was collected each year in the payments that are not here. */
  paid: Record<string, number>
  /** What went back each year in the refunds that are not here. */
  back: Record<string, number>
  /** The finished invoices of the older jobs. */
  bills: number
  /** How many jobs are older, for an owner, for a manager and for each person of the crew. */
  older: { owner: number; manager: number; crew: Record<string, number> }
  /** Closed for longer than `RECENT`, and here because somebody asked for them. */
  asked: string[]
  /** Closed for longer than `RECENT`, and an owner still has something to do or to see there. Nobody else may learn it. */
  left: string[]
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
  people: { id: string; name: string; active: boolean }[]
  places: SeenPlace[]
  orders: CrewOrder[]
  tasks: Task[]
  visits: Visit[]
  photos: Photo[]
  notes: Note[]
  /** Only the ones that finished arriving. */
  files: File[]
  /** Everything, prices included. Null for everybody who is not an owner. */
  owner: State | null
  /** How many jobs of this person are older and not in these lists, and the ones of them that are here because this page asked. `number` is the highest number of a job and `who` are the people in the crew of the older ones, only for whoever runs the jobs. Missing when everything is here. */
  older?: { jobs: number; here: string[]; number: string; who: string[] }
}

export type Problem = 'notAllowed' | 'gone' | 'sameNumber' | 'sameEmail' | 'missing' | 'locked' | 'tooMuch' | 'lastOwner' | 'ownAccess' | 'future' | 'early' | 'waiting' | 'pending' | 'changed' | 'past' | 'beforeOrder' | 'reason' | 'checkDay' | 'fileType' | 'fileSize' | 'full' | 'choose' | 'total' | 'highDeposit' | 'badDates' | 'again' | 'credited' | 'depositOpen' | 'stillOwed' | 'overRefund' | 'refunded' | 'usedOwed' | 'creditBack'
export type Result = { ok: true; state: State } | { ok: false; problem: Problem }
