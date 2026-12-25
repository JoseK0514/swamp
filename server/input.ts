import { MAX, type Action } from '../src/domain/actions.ts'
import type { PaperRequest } from '../src/domain/paper.ts'
import { CAUSES, FOLDERS, LENGTHS, ROLES, ZONES, type Visit } from '../src/domain/types.ts'

// Checks what a phone sends before any rule sees it. Unknown fields are refused, so nothing travels unnoticed.

export class BadInput extends Error {}
type Check<T> = (value: unknown) => T
const fail = (): never => { throw new BadInput('input') }

const text = (max: number, min = 0): Check<string> => (v) => {
  if (typeof v !== 'string') return fail()
  const clean = v.trim()
  // Half of an emoji cannot be saved.
  return clean.length < min || clean.length > max || clean.includes('\0') || /\p{Cs}/u.test(clean) ? fail() : clean
}
export const id: Check<string> = (v) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : fail())
const day: Check<string> = (v) => {
  if (typeof v !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(v)) return fail()
  const at = Date.parse(v)
  return Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== v ? fail() : v
}
const time: Check<string> = (v) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : fail())
const number = (min: number, max: number, decimals = 0): Check<number> => (v) =>
  typeof v === 'number' && v >= min && v <= max && Math.abs(v * 10 ** decimals - Math.round(v * 10 ** decimals)) < 1e-6 ? v : fail()
const money = number(0, MAX.money, 2)
const yes: Check<boolean> = (v) => (typeof v === 'boolean' ? v : fail())
const email: Check<string> = (v) => { const e = text(MAX.email, 3)(v).toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : fail() }
const oneOf = <T extends string>(...all: T[]): Check<T> => (v) => (all.includes(v as T) ? (v as T) : fail())
/** A field that may be left out. */
const maybe = <T>(check: Check<T>): Check<T | undefined> => (v) => (v === undefined ? undefined : check(v))
const orNull = <T>(check: Check<T>): Check<T | null> => (v) => (v === null ? null : check(v))
const list = <T>(check: Check<T>, max: number): Check<T[]> => (v) => (Array.isArray(v) && v.length <= max ? v.map(check) : fail())

type Shape = Record<string, Check<unknown>>
type Of<S extends Shape> = { [K in keyof S]: ReturnType<S[K]> }
function read(shape: Shape, v: unknown, partial: boolean) {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return fail()
  const given = v as Record<string, unknown>
  if (Object.keys(given).some((k) => !Object.hasOwn(shape, k))) return fail()
  return Object.fromEntries(Object.entries(shape).filter(([k]) => !partial || k in given).map(([k, check]) => [k, check(given[k])]))
}
const object = <S extends Shape>(shape: S): Check<Of<S>> => (v) => read(shape, v, false) as Of<S>
const some = <S extends Shape>(shape: S): Check<Partial<Of<S>>> => (v) => read(shape, v, true) as Partial<Of<S>>

/** With `from`, only the fields that changed. Without it, every field: a page from before `from` sends them all. */
const partly = <A, B>(part: Check<A>, whole: Check<B>): Check<A | B> => (v) => (Object.hasOwn(v as object, 'from') ? part(v) : whole(v))

const order = { number: text(MAX.number), place: id, title: text(MAX.title, 1), about: text(MAX.about), issued: day, crew: list(id, 30), urgent: yes, limit: orNull(money), note: text(MAX.about) }
const { crew: _, ...orderWords } = order
const bill = { job: id, what: text(MAX.bill, 1), amount: money, taxRate: orNull(number(0, 100, 3)) }
const cash = number(0.01, MAX.money, 2)
const kind = oneOf('work', 'deposit')
/** What `sendEstimate` and `sendInvoice` compare. */
/** With its tax, a price can pass the largest one that a field takes. */
const whole = number(0, MAX.money * 2, 2)
const seenTotal = { total: whole, from: orNull(whole) }
const minutes: Check<Visit['minutes']> = orNull((v) => (LENGTHS.includes(v as (typeof LENGTHS)[number]) ? (v as number) : fail()))
const only = { id }
const person = { name: text(80, 1), email: orNull(email), role: oneOf(...ROLES), active: yes }
const hold = orNull(object({ why: oneOf(...CAUSES), note: text(MAX.hold), check: orNull(day) }))
/** The most different things that one form may have sent. */
const seen = 50
const planned = object({ day, time: orNull(time), plan: text(MAX.plan), minutes: maybe(minutes) })
const todo = object({ what: text(MAX.task, 1), who: id, due: orNull(day) })
export const companyName = text(80, 1)
/** Two letters, or nothing. */
const state: Check<string> = (v) => { const s = text(2)(v).toUpperCase(); return /^([A-Z]{2})?$/.test(s) ? s : fail() }
const zip: Check<string> = (v) => { const z = text(10)(v); return /^(\d{5}(-\d{4})?)?$/.test(z) ? z : fail() }
const place = { name: text(120, 1), town: text(80), state, zip, address: text(300), contact: text(120), phone: text(40), active: yes, email: orNull(email), lang: oneOf('es', 'en') }
const settings = { company: companyName, contact: text(300), zone: oneOf(...ZONES), state, taxName: text(40, 1), taxRate: orNull(number(0, 100, 3)), payDays: number(0, 365), phone: text(MAX.phone), legal: text(MAX.legal), howToPay: text(MAX.howToPay) }
const folder = oneOf(...FOLDERS)
/** Letters of any language, without the signs that a computer reads as a path or that turn the text around. */
export const fileName: Check<string> = (v) => { const name = text(200, 1)(v); return /[/\\\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name) ? fail() : name }

/** Many amounts together. */
const added = number(0, Number.MAX_SAFE_INTEGER / 100, 2)
const estimateDraft = object({ ...bill, until: orNull(day), deposit: orNull(cash), replaces: orNull(list(id, seen)) }), invoiceDraft = object({ ...bill, kind })

const ACTIONS: { [K in Action['do']]: Check<Omit<Extract<Action, { do: K }>, 'do'>> } = {
  addOrder: object({ id, order: object({ ...order, quote: yes, due: orNull(day) }), tasks: list(object({ id, what: text(MAX.task, 1) }), MAX.tasks) }),
  editOrder: object({ id, set: some(order), crew: maybe(object({ add: list(id, 30), remove: list(id, 30) })), from: maybe(list(some(orderWords), seen)) }),
  setDue: object({ id, due: orNull(day), why: orNull(oneOf(...CAUSES)), from: maybe(list(orNull(day), seen)) }),
  startOrder: object({ id, day }),
  holdOrder: object(only),
  moveOrder: object({ id, to: oneOf('todo', 'working', 'review', 'done'), day, from: maybe(oneOf('todo', 'working', 'review', 'done')) }),
  setHold: object({ id, hold, from: maybe(list(hold, seen)) }),
  cancelOrder: object(only),
  closeOrder: object({ id, seen: object({ paid: added, owed: added, returned: maybe(added), stage: maybe(oneOf('open', 'review', 'done', 'cancelled')), closes: maybe(list(id, 1000)), voids: maybe(list(id, 1000)), estimate: maybe(orNull(id)) }) }),
  settleOrder: object({ id, settled: yes }),
  addTask: object({ id, job: id, what: text(MAX.task, 1) }),
  editTask: object({ id, set: some({ what: text(MAX.task, 1), who: orNull(id), due: orNull(day) }) }),
  removeTask: object({ id, from: maybe(list(todo, seen)) }),
  saveTodo: object({ id, todo, from: maybe(list(todo, seen)) }),
  planVisit: object({ id, visit: object({ job: id, day, time: orNull(time), people: orNull(list(id, 30)), plan: text(MAX.plan), minutes: maybe(minutes) }), from: maybe(list(planned, seen)) }),
  removeVisit: object({ id, from: maybe(list(planned, seen)) }),
  saveEstimate: object({ id, estimate: object({ ...bill, until: maybe(orNull(day)), deposit: maybe(orNull(cash)), replaces: maybe(orNull(list(id, seen))) }), was: maybe(list(orNull(estimateDraft), seen)) }),
  dropEstimate: object({ id, was: maybe(list(orNull(estimateDraft), seen)) }),
  sendEstimate: object({ id, estimate: estimateDraft, day, ...seenTotal, was: maybe(list(orNull(estimateDraft), seen)) }),
  answerEstimate: object({ id, answer: oneOf('approved', 'changes', 'declined', 'withdrawn'), day, who: text(MAX.who), said: maybe(text(MAX.said)), due: maybe(orNull(day)) }),
  undoAnswer: object({ id, line: maybe(orNull(id)) }),
  seeAnswer: object(only),
  saveDraft: object({ id, invoice: object({ ...bill, kind: maybe(kind) }), was: maybe(list(orNull(invoiceDraft), seen)) }),
  dropDraft: object({ id, was: maybe(list(orNull(invoiceDraft), seen)) }),
  sendInvoice: object({ id, invoice: invoiceDraft, day, due: day, ...seenTotal, seen: object({ asked: added, toAsk: added }), was: maybe(list(orNull(invoiceDraft), seen)) }),
  voidInvoice: object(only),
  addPayment: object({ id, payment: object({ invoice: id, day, amount: cash, how: text(MAX.who) }), again: maybe(yes) }),
  removePayment: object(only),
  addRefund: object({ id, refund: object({ invoice: id, day, amount: cash, how: text(MAX.who) }) }),
  removeRefund: object(only),
  makeLink: (v) => { const a = object({ id, estimate: maybe(id), invoice: maybe(id) })(v); return (a.estimate === undefined) === (a.invoice === undefined) ? fail() : a },
  markShared: object(only),
  stopLink: object(only),
  savePerson: partly(object({ id, person: some(person), from: list(some(person), seen) }), object({ id, person: object(person) })),
  savePlace: partly(object({ id, place: some(place), from: list(some(place), seen) }), object({ id, place: object({ ...place, email: maybe(place.email), lang: maybe(place.lang) }) })),
  saveSettings: partly(some({ ...settings, from: list(some(settings), seen) }), object({ ...settings, phone: maybe(settings.phone), legal: maybe(settings.legal), howToPay: maybe(settings.howToPay) })),
  setTask: object({ id, done: yes }),
  // Without words only when there is a photo, or when this corrects one. src/domain/actions.ts looks at the photos that are already there.
  reportVisit: (v) => {
    const a = object({ id, job: id, day, people: list(id, 30), report: text(MAX.report), tasks: list(id, MAX.tasks), finished: maybe(yes), photos: maybe(list(id, MAX.photos)), from: maybe(orNull(text(MAX.report))) })(v)
    return a.report || a.photos?.length || typeof a.from === 'string' ? a : fail()
  },
  seeVisit: object(only),
  seeComments: object({ id, notes: maybe(list(id, seen)) }),
  comment: object({ id, job: id, text: text(MAX.comment, 1), private: yes }),
  removeComment: object(only),
  editFile: object({ id, set: some({ name: fileName, folder, private: yes }) }),
  removeFile: object(only),
  signOutPhones: object(only),
}
/** Words of a customer, without the signs that turn the text around them. */
const plain = (max: number): Check<string> => (v) => text(max)(text(max)(v).replace(/[\u202a-\u202e\u2066-\u2069]/g, ''))
/** What the customer's page sends. src/domain/paper.ts decides the rest. */
export const readPaper: Check<PaperRequest> = (v) => {
  const { do: name, ...rest } = (typeof v === 'object' && v ? v : {}) as { do?: unknown }
  if (name === 'open') return { do: 'open', ...object({})(rest) }
  return name === 'answer' ? { do: 'answer', ...object({ id, answer: oneOf('approved', 'changes', 'declined'), name: plain(MAX.who), said: plain(MAX.said), total: money })(rest) } : fail()
}
/** Which older jobs: with all of these words (`names`: only in the number, the title and the customer), of a customer, with a person in the crew, with a visit in the week that begins that day, or with a finished invoice. `skip` are the ones that the page already has. */
export interface OlderQuery { words?: string[]; names?: boolean; place?: string; who?: string; week?: string; paid?: boolean; skip?: number }
export const readOlder: Check<OlderQuery> = object({ words: maybe(list(text(MAX.title, 1), 12)), names: maybe(yes), place: maybe(id), who: maybe(id), week: maybe(day), paid: maybe(yes), skip: maybe(number(0, 1e6)) })
/** What a phone says about a file before sending it. src/domain/files.ts decides the rest. */
export const readFile = object({ id, job: orNull(id), folder, name: fileName, type: text(200), size: number(0, Number.MAX_SAFE_INTEGER), private: yes })

export function readAction(v: unknown): Action {
  const { do: name, ...rest } = (typeof v === 'object' && v ? v : {}) as { do?: unknown }
  if (typeof name !== 'string' || !Object.hasOwn(ACTIONS, name)) return fail()
  return { do: name, ...ACTIONS[name as Action['do']](rest) } as Action
}
