import type pg from 'pg'
import type { Action } from '../src/domain/actions.ts'
import type { Person, State } from '../src/domain/types.ts'

// Who has to come in again with a new link after a change. One email signs in once for all of its companies, so its sessions are not of one company.

interface Ends { email: string; /** Also when they still work in another company. */ always: boolean }

/** `state` is what was saved. */
function endsAfter(before: State, state: State, action: Action): Ends[] {
  if (action.do !== 'signOutPhones' && action.do !== 'savePerson') return []
  const of = (s: State) => s.people.find((p) => p.id === action.id), old = of(before), now = of(state)
  if (action.do === 'signOutPhones') return now?.email ? [{ email: now.email, always: true }] : []
  const enters = (p?: Person) => (p?.active ? p.email : null), was = enters(old), is = enters(now)
  if (was === is) return []
  return [
    // This company refuses them already. In another one they may go on.
    ...(was ? [{ email: was, always: false }] : []),
    // They are back. A phone from before, kept alive by another company, does not come back with them.
    ...(is && old ? [{ email: is, always: true }] : []),
  ]
}

/** In the same transaction as the change, so both happen or neither one. */
export async function endSessions(db: pg.ClientBase, before: State, state: State, action: Action) {
  for (const { email, always } of endsAfter(before, state, action)) {
    if (!always && (await db.query('select company from people where email = $1 and active limit 1', [email])).rowCount) continue
    await db.query('delete from auth_sessions where "userId" in (select id from auth_users where email = $1)', [email])
    await db.query(`delete from auth_links where identifier like 'magic-link:%' and position($1 in lower(value)) > 0`, [JSON.stringify(email)])
  }
}
