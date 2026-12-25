import { dayOf } from './domain/time'
import type { Zone } from './domain/types'

// Several requests can be on their way at once, and their answers come in any order. This says which one shows.
// An answer has the whole view, so an old one would undo on the screen what a newer one brought. It shows only if it was asked after everything that is already here.

const PATIENCE = 3000

/** `read` asks for the view. `show` gets the answers that count, and also why the newest reading failed. */
export function inOrder<T extends object, F extends string>(read: () => Promise<T | F>, show: (answer: T | F) => void) {
  /** Numbers of requests: the last one, the one on the screen, and the last one that was asked when a change was answered. */
  let asked = 0, shown = 0, saved = 0
  /** Something is saved that the screen does not have yet. */
  let behind = false
  /** It changes when somebody goes to another company or signs out. What was asked before shows nothing. */
  let era = 0
  let reading: { turn: number; end: Promise<F | null> } | null = null
  const counts = (mine: number) => mine > saved && mine > shown
  const put = (mine: number, answer: T) => { shown = mine; behind = false; show(answer) }

  /** Reads again. `join`: one that already left is good too, if it has all that was saved. */
  const refresh = (join = false): Promise<F | null> => {
    if (join && reading && reading.turn > saved) return reading.end
    const mine = ++asked, at = era
    const end = (async () => {
      const answer = await read()
      if (at !== era) return null
      const last = reading?.turn === mine
      if (last) reading = null
      if (typeof answer === 'string') { if (last) show(answer); return answer }
      if (counts(mine)) { put(mine, answer); return null }
      return behind ? refresh(true) : null
    })()
    reading = { turn: mine, end }
    return end
  }

  /** Sends a change. It ends when the screen has it, so nothing goes back to how it was for a moment. It never waits for another change, only for a reading, and that one has a limit of time. */
  const change = async (send: () => Promise<T | F>): Promise<T | F> => {
    const mine = ++asked, at = era
    const answer = await send()
    if (at !== era) return answer
    if (typeof answer === 'string') {
      // Perhaps it was saved. A reading says it, and until then nothing goes back. Without a connection nobody waits long for it.
      if (answer === 'offline') {
        saved = asked
        behind = true
        let timer: ReturnType<typeof setTimeout>
        await Promise.race([refresh(true), new Promise((done) => { timer = setTimeout(done, PATIENCE) })]).finally(() => clearTimeout(timer))
      }
      return answer
    }
    const good = counts(mine)
    saved = asked
    if (good) put(mine, answer)
    else {
      behind = true
      // Without a connection now, this answer is better than one from before it.
      if (await refresh(true) && behind && at === era) show(answer)
    }
    return answer
  }
  return { refresh, change, restart: () => { era++; saved = shown = asked; behind = false; reading = null } }
}

/** How long until the day changes there. It asks the calendar of that place, so a day of 23 or 25 hours is right too. */
export function untilNextDay(at: number, zone: Zone): number {
  const day = dayOf(at, zone)
  let before = 0, after = 26 * 3600_000
  while (after - before > 1) { const middle = Math.floor((before + after) / 2); if (dayOf(at + middle, zone) === day) before = middle; else after = middle }
  return after
}
