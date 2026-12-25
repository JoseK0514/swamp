import { useEffect, useLayoutEffect, useState, type ComponentProps } from 'react'

// Going back opens a page as it was left: at the same height, with the same tab and filter, and with the keyboard on the row that was opened.
// Each step of the history has a name in its state. A step without one is a page that somebody opened now, and it starts at the top.

interface Place { address: string; top: number; /** The page that was opened from here. */ next: string; kept: Record<string, unknown> }
const read = (): Record<string, Place> => { try { return JSON.parse(sessionStorage.getItem('places') ?? '{}') } catch { return {} } }
const places = read()
let here = ''
/** A link of ours that goes back to this address, instead of the button of the browser. */
let returning = ''

const main = () => document.getElementById('main')
const address = () => location.hash.slice(1) || 'today'
/** Says where the person is now, and if it is a place where they were before. */
function enter() {
  const known = places[history.state?.place], back = returning === address() ? Object.values(places).reverse().find((p) => p.address === returning) : undefined
  returning = ''
  here = known ? history.state.place : crypto.randomUUID()
  if (!known) history.replaceState({ ...history.state, place: here }, '')
  const old = known ?? back
  // The newest one is the last one.
  delete places[here]
  places[here] = { address: address(), top: old?.top ?? 0, next: old?.next ?? '', kept: { ...old?.kept } }
  return { screen: address(), place: here, back: !!old }
}
const leave = () => { Object.assign(places[here] ?? {}, { top: main()?.scrollTop || scrollY, next: address() }) }
const store = () => { try { sessionStorage.setItem('places', JSON.stringify(Object.fromEntries(Object.entries(places).slice(-50)))) } catch { /* Without storage it works until the page loads again. */ } }

/** Somebody else comes, or this person signed out. What they were looking for is not for the next one. */
export const forgetPlaces = () => { for (const place of Object.keys(places)) delete places[place]; try { sessionStorage.removeItem('places') } catch { /* It was never there. */ } }

/** The page of the address, and whether the person came back to it. It puts the page at its height before anybody sees it. */
export function useScreen() {
  const [now, setNow] = useState(enter)
  useEffect(() => {
    // The browser would do it too early, before the list is there.
    const before = history.scrollRestoration
    history.scrollRestoration = 'manual'
    const go = () => { leave(); setNow(enter()) }
    const close = () => { Object.assign(places[here] ?? {}, { top: main()?.scrollTop || scrollY }); store() }
    addEventListener('hashchange', go)
    addEventListener('pagehide', close)
    return () => { history.scrollRestoration = before; removeEventListener('hashchange', go); removeEventListener('pagehide', close) }
  }, [])
  useLayoutEffect(() => { const { top } = places[now.place]; main()?.scrollTo(0, top); scrollTo(0, top) }, [now])
  return now
}
/** The link that opened the next page from here, for the focus of somebody who came back. */
export const leftBy = () => [...main()?.querySelectorAll<HTMLElement>('a[href^="#"]') ?? []].find((a) => a.getAttribute('href') === `#${places[here]?.next}`)

/** A value of a page that is still there when the person comes back to it: a tab, a filter, a list that was opened whole. A link from the menu starts it again. */
export function useKept<T>(name: string, first: T | (() => T)) {
  const [place] = useState(() => places[here])
  const [value, set] = useState<T>(() => (place && name in place.kept ? place.kept[name] as T : first instanceof Function ? first() : first))
  useEffect(() => { if (place) place.kept[name] = value })
  return [value, set] as const
}

/** The link at the top of a page that goes back to the one above. It opens it as it was left. */
export const BackLink = ({ to, onClick, ...rest }: ComponentProps<'a'> & { to: string }) => (
  <a {...rest} href={`#${to}`} onClick={(e) => { onClick?.(e); if (!e.metaKey && !e.ctrlKey && !e.shiftKey) returning = to }} />
)
