// Which comments somebody had in front of them, so only those count as read.

/** How often the page looks, in milliseconds. */
export const EVERY = 250
/** On the screen this long, in one piece, is read. */
const MOMENT = 1000
/** Between two requests, so going down a long list sends only a few. */
const PAUSE = 2000
/** The most that the server takes at once (server/input.ts). */
export const BATCH = 50

/** Counts the time of each one that `look` finds on the screen, and sends together the ones that are read. `send` says if it worked. */
export function reader(send: (ids: string[]) => Promise<boolean>) {
  const times = new Map<string, number>(), told = new Set<string>(), failed = new Set<string>()
  let ready: string[] = [], last = 0, sent = -PAUSE, busy = false
  const go = async () => {
    const batch = ready.slice(0, BATCH)
    ready = ready.slice(BATCH)
    busy = true
    const worked = await send(batch)
    busy = false
    if (!worked) for (const id of batch) failed.add(id)
  }
  return {
    look(now: number, there: string[]) {
      // A page that slept did not show anything meanwhile.
      const passed = Math.min(now - last, EVERY * 2)
      last = now
      for (const id of times.keys()) if (!there.includes(id)) times.delete(id)
      // Without a connection it does not insist. It asks again when somebody comes back to them.
      for (const id of failed) if (!there.includes(id)) { failed.delete(id); told.delete(id) }
      for (const id of there) {
        if (told.has(id)) continue
        const time = times.has(id) ? times.get(id)! + passed : 0
        times.set(id, time)
        if (time >= MOMENT) { told.add(id); ready.push(id) }
      }
      if (!ready.length || busy || now - sent < PAUSE) return
      sent = now
      void go()
    },
    /** The page goes away: what was read and still waits leaves now. */
    end() { while (ready.length) void go() },
  }
}

interface Span { top: number; bottom: number }
/** Most of it is on the screen, or it takes most of the screen, because a long one never fits. */
export const filled = (it: Span, screen: Span) => Math.min(it.bottom, screen.bottom) - Math.max(it.top, screen.top) >= 0.6 * Math.min(it.bottom - it.top, screen.bottom - screen.top) && screen.bottom > screen.top
/** What somebody can see of the page now, between its bar and the one of a phone, and over the keyboard. Null under a sheet or in another tab. */
export function screenNow(): Span | null {
  if (document.visibilityState !== 'visible' || document.querySelector('[role=dialog][data-state=open]')) return null
  const page = document.getElementById('main')!.getBoundingClientRect(), css = getComputedStyle(document.documentElement), size = (name: string) => parseFloat(css.getPropertyValue(name)) || 0
  const from = visualViewport?.offsetTop ?? 0, to = from + (visualViewport?.height ?? innerHeight)
  return { top: Math.max(page.top, 0, from - size('--bar')) + size('--bar'), bottom: Math.min(page.bottom, innerHeight - size('--floor'), to) }
}
