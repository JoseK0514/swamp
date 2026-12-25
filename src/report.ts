import type { Action } from './domain/actions'
import type { View } from './domain/types'
import type { Failure } from './labels'

// Sends a visit report and its photos from an open form. An answer can get lost, so a second try never saves it twice, never writes over somebody else and never leaves a photo behind.

export type Report = Omit<Extract<Action, { do: 'reportVisit' }>, 'from'>
/** What one form already did. `known`: the texts that it showed or sent. `sent`: the last thing that it sent. */
export interface Tries { known: string[]; sent: string | null }
interface Phone {
  send: (action: Action) => Promise<Failure | null>
  addPhoto: (visit: string, id: string, picture: Blob) => Promise<Failure | null>
  /** The newest copy, also between two drawings. */
  latest: () => View
}

export async function sendWords({ send, latest }: Pick<Phone, 'send' | 'latest'>, report: Report, first: boolean, tries: Tries): Promise<Failure | null> {
  const now = JSON.stringify(report), before = tries.sent
  tries.sent = now
  if (first) {
    if (!tries.known.includes(report.report)) tries.known.push(report.report)
    const failure = await send({ ...report, from: null })
    // Saved, or it was there already. After an earlier try with something else, that one may be what is there.
    if (failure || !before || before === now) return failure
  }
  let failure: Failure | null = null
  // The second time, the answer that refused it brought what is saved now.
  for (let i = 0; i < 2; i++) {
    const saved = latest().visits.find((v) => v.id === report.id)?.report ?? null
    failure = await send({ ...report, from: saved !== null && tries.known.includes(saved) ? saved : tries.known[0] })
    if (!tries.known.includes(report.report)) tries.known.push(report.report)
    if (failure !== 'changed') break
  }
  return failure
}

/** One photo that fails does not stop the others. Two in a row are the connection. `tell` hears how each one goes. */
export async function sendPhotos({ addPhoto, latest }: Pick<Phone, 'addPhoto' | 'latest'>, visit: string, photos: { id: string; picture: Blob }[], tell: (id: string, how: 'going' | 'there' | 'failed') => void = () => {}): Promise<Failure | null> {
  let found: Failure | null = null, last = false
  for (const p of photos) {
    if (latest().photos.some((x) => x.id === p.id)) continue
    tell(p.id, 'going')
    const failure = await addPhoto(visit, p.id, p.picture)
    tell(p.id, failure ? 'failed' : 'there')
    found ??= failure
    if (failure && (last || failure !== 'photo')) return failure
    last = !!failure
  }
  return found
}

/** All of it is saved, its photos aside. */
export function isSaved(view: View, r: Report): boolean {
  const v = view.visits.find((x) => x.id === r.id)
  return !!v && v.report === r.report && v.day === r.day && v.people.join() === r.people.join() && r.tasks.every((id) => view.tasks.some((t) => t.id === id && t.done)) && !(r.finished && view.orders.some((o) => o.id === r.job && o.stage === 'open'))
}
