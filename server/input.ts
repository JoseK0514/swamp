import type { Action } from '../src/domain/actions.ts'

// Checks what a phone sends before any rule sees it. Unknown fields are refused, so nothing travels unnoticed.

export class BadInput extends Error {}
type Check<T> = (value: unknown) => T
const fail = (): never => { throw new BadInput('input') }

const text = (max: number, min = 0): Check<string> => (v) => {
  if (typeof v !== 'string') return fail()
  const clean = v.trim()
  return clean.length < min || clean.length > max || clean.includes('\0') ? fail() : clean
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
const money = number(0, 9_999_999, 2)
const yes: Check<boolean> = (v) => (typeof v === 'boolean' ? v : fail())
const email: Check<string> = (v) => { const e = text(200, 3)(v).toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : fail() }
const oneOf = <T extends string>(...all: T[]): Check<T> => (v) => (all.includes(v as T) ? (v as T) : fail())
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

const order = { number: text(40, 1), place: id, title: text(120, 1), about: text(4000), issued: day, days: orNull(number(1, 730)), crew: list(id, 30), limit: orNull(money), note: text(4000) }
const bill = { job: id, what: text(2000, 1), amount: money, taxRate: orNull(number(0, 100, 2)) }
const only = { id }

const ACTIONS: { [K in Action['do']]: Check<Omit<Extract<Action, { do: K }>, 'do'>> } = {
  addOrder: object({ id, order: object({ ...order, quote: yes }), tasks: list(object({ id, what: text(200, 1) }), 60) }),
  editOrder: object({ id, set: some(order) }),
  startOrder: object({ id, day }),
  holdOrder: object(only),
  closeOrder: object({ id, day }),
  reopenOrder: object(only),
  cancelOrder: object(only),
  addTask: object({ id, job: id, what: text(200, 1) }),
  removeTask: object(only),
  planVisit: object({ id, visit: object({ job: id, day, time: orNull(time), people: list(id, 30), plan: text(1000) }) }),
  removeVisit: object(only),
  saveEstimate: object({ id, estimate: object(bill) }),
  dropEstimate: object(only),
  sendEstimate: object({ id, day }),
  answerEstimate: object({ id, answer: oneOf('approved', 'declined', 'withdrawn'), day, who: text(120) }),
  undoAnswer: object(only),
  saveDraft: object({ id, invoice: object(bill) }),
  dropDraft: object(only),
  sendInvoice: object({ id, day }),
  voidInvoice: object(only),
  addPayment: object({ id, payment: object({ invoice: id, day, amount: number(0.01, 9_999_999, 2), how: text(120) }) }),
  removePayment: object(only),
  savePerson: object({ id, person: object({ name: text(80, 1), email: orNull(email), role: oneOf('owner', 'crew'), active: yes }) }),
  savePlace: object({ id, place: object({ name: text(120, 1), town: text(80), address: text(300), contact: text(120), phone: text(40), active: yes }) }),
  saveSettings: object({ company: text(80, 1), contact: text(300), taxRate: orNull(number(0, 100, 2)), payDays: number(0, 365) }),
  setTask: object({ id, done: yes }),
  reportVisit: object({ id, job: id, day, people: list(id, 30), report: text(4000, 1), tasks: list(id, 60) }),
  askReview: object(only),
}

export function readAction(v: unknown): Action {
  const { do: name, ...rest } = (typeof v === 'object' && v ? v : {}) as { do?: unknown }
  if (typeof name !== 'string' || !Object.hasOwn(ACTIONS, name)) return fail()
  return { do: name, ...ACTIONS[name as Action['do']](rest) } as Action
}
