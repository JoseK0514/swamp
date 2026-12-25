import { useEffect, useRef } from 'react'

// Back closes what is open over the page, one at a time, and only then leaves the page.
// Each open thing adds one step to the history with the same address, and Back takes that one.
// The state of a step has `steps`, how many of ours are under it, and `place`, the name that ui/place.tsx gives to its page.

interface Layer { leave: () => void; /** It will stay, to ask first or because it is saving. */ stays: () => boolean }
const open: Layer[] = []
/** The address of the page below what is open. */
let page = ''
/** Our own way back is on its way. It closes nothing. */
let leaving = false

/** How many of our steps are under the current place of the history. */
const steps = (): number => history.state?.steps ?? 0
/** As many steps as open things. */
function settle() {
  if (leaving) return
  if (steps() > open.length) { leaving = true; return history.go(open.length - steps()) }
  // In a frame without history, Back leaves the page, as always.
  try { while (steps() < open.length) { page = location.href; history.pushState({ ...history.state, steps: steps() + 1 }, '') } } catch { /* nothing to do */ }
}

addEventListener('popstate', () => {
  const own = leaving
  leaving = false
  if (own || !open.length) return settle()
  // Somebody went to another page, or forward.
  if (location.href !== page || steps() >= open.length) return
  const top = open.at(-1)!
  if (top.stays()) settle()
  top.leave()
})
// Chrome skips a step that we added while nobody touched the page, and then Back leaves the site.
addEventListener('beforeunload', (e) => { if (open.some((l) => l.stays())) e.preventDefault() })
// The page was loaded again while something was open.
settle()

/** Opens a screen from something that covers the page. The new screen takes the place of our step, so Forward finds it too. */
export const goTo = (screen: string) => { if (steps()) location.replace(`#${screen}`); else location.hash = screen }

/** For something that covers the page, as long as it is open. */
export function OnBack({ leave, stays = () => false }: { leave: () => void; stays?: () => boolean }) {
  const now = useRef({ leave, stays })
  useEffect(() => { now.current = { leave, stays } })
  useEffect(() => {
    const layer: Layer = { leave: () => now.current.leave(), stays: () => now.current.stays() }
    open.push(layer)
    settle()
    return () => {
      open.splice(open.indexOf(layer), 1)
      // Later, because another one may open at once in its place, or the page may change.
      queueMicrotask(settle)
    }
  }, [])
  return null
}
