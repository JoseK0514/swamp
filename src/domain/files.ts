import { note } from './notes.ts'
import { runs, type File, type Folder, type Now, type Person, type Result, type State } from './types.ts'

// What may be stored as a file, and who may add and see it. The picture or paper itself is kept by server/storage.ts.

/** Files by the end of their name. HTML and SVG are left out, because they can carry a program. */
export const ALLOWED: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
  txt: 'text/plain',
  dwg: 'image/vnd.dwg',
  dxf: 'image/vnd.dxf',
  zip: 'application/zip',
}
export const MAX_FILE = 25 * 1024 ** 2
// The free storage has 1 GB for all companies together, and one that passes it loses all of it for 30 days. What is left is for the daily copies.
/** The photos and files of one company. */
export const MAX_COMPANY = 600_000_000
/** The photos and files of all companies. */
export const MAX_STORE = 900_000_000
/** The photos of one company that are in the database: without a storage, and from before there was one. */
export const MAX_INSIDE = 300_000_000
/** What the photos and files of a company take, and how much they may. The limit is lower when other companies fill the storage. */
export interface Room { used: number; limit: number }
/** From `low` on, Settings says what to do. From `last` on, Today asks for it too. `full`: a photo does not fit. */
export const roomState = ({ used, limit }: Room): 'fine' | 'low' | 'last' | 'full' => (limit - used < 1_000_000 ? 'full' : used >= limit * 0.95 ? 'last' : used >= limit * 0.8 ? 'low' : 'fine')

const ending = (name: string) => name.toLowerCase().match(/[^.]\.([a-z]+)$/)?.[1] ?? ''
/** The type comes from the name. Phones and browsers do not agree on the type of a plan or a sheet. */
export const typeOf = (name: string): string | null => (Object.hasOwn(ALLOWED, ending(name)) ? ALLOWED[ending(name)] : null)
export const isPicture = (type: string) => ['image/jpeg', 'image/png', 'image/webp'].includes(type)

export const privateByDefault = (folder: Folder) => folder === 'contracts' || folder === 'receipts'

/** Plain letters, with the words of "TileReceipt_2.pdf" apart. */
const plain = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
const has = (words: string) => new RegExp(`(?<![a-z])(${words})(?![a-z])`)
// Words about money, in the names that people give to their files. They count before the ending, because a receipt is often a picture.
const RECEIPT = has('receipts?|recibos?|invoices?|facturas?|bills?|billing|payments?|pagos?|paid|deposits?|depositos?')
const CONTRACT = has('estimates?|estimados?|quotes?|quotations?|cotizacion|cotizaciones|bids?|prices?|pricing|precios?|costs?|costos?|contracts?|contratos?|proposals?|propuestas?')
const PERMIT = has('permits?|permisos?|licen[cs]es?|licencias?')
const PLAN = has('plans?|planos?|drawings?|dibujos?|layouts?|measurements?|medidas?')

/** The folder that a file most likely belongs in. The person can change it. */
export function guessFolder(name: string): Folder {
  const words = plain(name)
  return RECEIPT.test(words) ? 'receipts' : CONTRACT.test(words) ? 'contracts' : PERMIT.test(words) ? 'permits'
    : /\.(dwg|dxf)$/.test(words) || PLAN.test(words) ? 'plans' : /\.(jpe?g|png|webp|heic)$/.test(words) ? 'photos' : 'other'
}
/** What an owner adds starts private when its name speaks of money, or when nobody can tell what it is. The owner opens it to the crew in its row. */
export const startsPrivate = (name: string, folder: Folder) => folder === 'other' || privateByDefault(folder) || privateByDefault(guessFolder(name))

type Where = Pick<File, 'job' | 'folder' | 'private'>
const jobOf = (s: Pick<State, 'orders'>, person: Person, job: string | null) => s.orders.find((o) => o.id === job && (runs(person) || (o.stage !== 'cancelled' && o.crew.includes(person.id))))

export function mayAdd(s: State, person: Person, { job, folder, private: hidden }: Where): boolean {
  if (person.role === 'owner') return job === null || s.orders.some((o) => o.id === job)
  const o = jobOf(s, person, job)
  return !!o && (runs(person) || o.stage !== 'done') && !hidden && !privateByDefault(folder)
}
/** A file that is still arriving shows to nobody. A private one, or one of the business, shows only to owners. */
export function maySee(s: Pick<State, 'orders'>, person: Person, file: File): boolean {
  return file.ready && (person.role === 'owner' || (!file.private && !!jobOf(s, person, file.job)))
}

/** The first step: the row is saved before the file arrives. Trying again with the same id begins again, perhaps in another folder. `room` counts the photos and the other companies too. */
export function startFile(s: State, me: Person, file: Pick<File, 'id' | 'job' | 'folder' | 'name' | 'size' | 'private'>, now: Now, room?: Room): Result {
  const { id, job, folder, name, size } = file
  const old = s.files.find((f) => f.id === id), others = s.files.filter((f) => f !== old)
  if (old && (old.by !== me.id || old.job !== job || old.name !== name || old.size !== size)) return { ok: false, problem: 'gone' }
  if (old?.ready) return { ok: true, state: s }
  if (!mayAdd(s, me, file)) return { ok: false, problem: 'notAllowed' }
  const type = typeOf(name)
  if (!type) return { ok: false, problem: 'fileType' }
  if (size < 1 || size > MAX_FILE) return { ok: false, problem: 'fileSize' }
  const used = room ? room.used - (old?.size ?? 0) : others.reduce((n, f) => n + f.size, 0)
  if (used + size > (room?.limit ?? MAX_COMPANY)) return { ok: false, problem: 'full' }
  return { ok: true, state: { ...s, files: [...others, { id, job, folder, name, type, size, by: me.id, at: now.at, private: file.private || (me.role === 'owner' && startsPrivate(name, folder)), ready: false }] } }
}
/** The last step, once the file is in its place. Only the person who sent it can finish it. */
export function finishFile(s: State, me: Person, id: string, now: Now): Result {
  const f = s.files.find((x) => x.id === id)
  if (!f || f.by !== me.id) return { ok: false, problem: 'gone' }
  if (f.ready) return { ok: true, state: s }
  if (!mayAdd(s, me, f)) return { ok: false, problem: 'notAllowed' }
  const state = { ...s, files: s.files.map((x) => (x.id === id ? { ...f, ready: true } : x)) }
  return { ok: true, state: f.job ? note(state, me, now, f.job, { code: 'file', file: id, name: f.name, folder: f.folder, removed: false }, f.private) : state }
}
