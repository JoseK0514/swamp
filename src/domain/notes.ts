import type { Event, Note, Now, Person, State } from './types.ts'

const PRIVATE: Event['code'][] = ['estimate', 'answer', 'invoice', 'payment', 'closed', 'refund']
/** Money and estimates are for the owners, whatever the row says. A manager does not see them either. */
export const forOwner = (n: Note) => n.private || (n.data !== null && PRIVATE.includes(n.data.code))

/** Adds what happened to the history of a job. The customer has no id, so `by` is null. */
export function note(s: State, me: Person, now: Now, job: string, data: Event, secret = PRIVATE.includes(data.code), id: string = crypto.randomUUID()): State {
  return { ...s, notes: [...s.notes, { id, job, by: me.id || null, at: now.at, kind: 'event', text: '', data, private: secret, unseen: false }] }
}

/** The history and conversation of a job, oldest first. */
export const notesOf = (s: { notes: Note[] }, job: string) => s.notes.filter((n) => n.job === job).sort((a, b) => a.at.localeCompare(b.at))
