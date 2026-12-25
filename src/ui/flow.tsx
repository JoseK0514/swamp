import { Children, Component, isValidElement, useCallback, useEffect, useLayoutEffect, useRef, type ComponentProps, type ReactNode, type Ref, type RefObject } from 'react'
import { cn } from '../lib/utils'

// How things arrive, change their size and leave. They know nothing about the store, and the customer's page uses them too.
// The times are in styles.css. What leaves is the old picture and not a live part of the page: nobody can press it, and it reads nothing that is already gone.

/** Calls `after` once, when the movement of this element ends or when there was none. A newer movement takes its place. */
const turns = new WeakMap<Element, object>()
function rest(el: HTMLElement, after: () => void) {
  const turn = {}
  turns.set(el, turn)
  void Promise.allSettled(el.getAnimations().map((a) => a.finished)).then(() => { if (turns.get(el) === turn) after() })
}
const clear = (el: HTMLElement) => { delete el.dataset.moving; Object.assign(el.style, { height: '', marginTop: '', opacity: '', overflow: '' }) }

/** The gap that a closed box would leave between its neighbors. */
function gapOf(el: HTMLElement) {
  const { display, flexDirection, rowGap } = getComputedStyle(el.parentElement!)
  if (/flex|grid/.test(display)) return display.includes('flex') && flexDirection.startsWith('row') ? 0 : parseFloat(rowGap) || 0
  const under = (x: Element | null) => (x ? parseFloat(getComputedStyle(x).marginBottom) || 0 : 0)
  return under(el) || under(el.previousElementSibling)
}
const shut = (el: HTMLElement) => ({ height: '0px', marginTop: `${-gapOf(el)}px`, opacity: '0', overflow: 'clip' })

/** Opens or closes a box from wherever it is now, or from another height. */
function go(el: HTMLElement, open: boolean, after: () => void = () => {}, before?: number) {
  const { height, marginTop, opacity } = getComputedStyle(el), from = before === undefined ? { height, marginTop, opacity } : { height: `${before}px`, marginTop: '0px', opacity: '1' }
  clear(el)
  const to = open ? { height: getComputedStyle(el).height, marginTop: '0px', opacity: '1' } : shut(el)
  Object.assign(el.style, from)
  void el.offsetHeight
  el.dataset.moving = open ? 'in' : 'out'
  Object.assign(el.style, to)
  rest(el, () => { if (open) clear(el); else delete el.dataset.moving; after() })
}

/** What is `inside` can change its height by itself, and its box moves with it. */
function follow(el: HTMLElement, inside: HTMLElement) {
  let last: { width: number; height: number } | null = null, ready = false
  // The letters of the page can arrive after its first drawing. That is no change to show.
  void document.fonts.ready.then(() => requestAnimationFrame(() => requestAnimationFrame(() => { ready = true })))
  const seen = new ResizeObserver(() => {
    const now = { width: inside.offsetWidth, height: inside.offsetHeight }
    // A box inside that is moving already takes this one with it.
    if (ready && last && now.width === last.width && now.height !== last.height && !inside.querySelector('[data-moving]')) go(el, true, undefined, el.dataset.moving ? el.offsetHeight : last.height)
    last = now
  })
  seen.observe(inside)
  return () => seen.disconnect()
}

/** Brings something into view, whole when it fits. When it does not, the `most` important part of it comes, or its start. */
export function bring(el: HTMLElement, most?: HTMLElement | null) {
  let up = el.parentElement
  while (up && !(up.scrollHeight > up.clientHeight && /auto|scroll/.test(getComputedStyle(up).overflowY))) up = up.parentElement
  const fits = el.offsetHeight <= (up?.clientHeight ?? innerHeight)
  ;(fits ? el : most ?? el).scrollIntoView({ block: fits || most ? 'nearest' : 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}
/** Waits for the boxes that are opening or closing now. */
export const settled = (after: () => void) => void Promise.allSettled([...document.querySelectorAll('[data-moving]')].flatMap((x) => x.getAnimations().map((a) => a.finished))).then(after)

/** Takes a box from another height to its own, for something that took the place of something else. */
export const from = (el: HTMLElement, height: number) => { if (Math.abs(height - el.offsetHeight) > 1) go(el, true, undefined, height) }

type GrowProps = Omit<ComponentProps<'div'>, 'ref'> & { /** Without it, the box is open while it has something inside. */ open?: boolean; /** Closed, the fields inside stay in the form. */ keep?: boolean; /** Once open, it comes into view. For something that the person has to read. */ show?: boolean }
/** A box that opens, closes and changes its height without a jump. Leave it in its place all the time and change what is inside: `<Grow>{wrong && <p>…</p>}</Grow>`. `className` is for the inside. Its parent stacks things one under the other. */
export function Grow({ open, keep, show, className, children, id, ...more }: GrowProps) {
  const on = open ?? (children !== null && children !== undefined && children !== false && children !== '')
  const box = useRef<HTMLDivElement>(null), was = useRef(on), old = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const el = box.current!, turned = was.current !== on
    was.current = on
    if (!on) {
      const inside = keep ? el.firstElementChild as HTMLElement : old.current
      old.current = null
      if (!turned) {
        if (inside) inside.hidden = true
        return void Object.assign(el.style, shut(el))
      }
      if (!inside) return
      inside.inert = true
      if (!keep) el.append(inside)
      return go(el, false, () => { if (keep) inside.hidden = true; else inside.remove() })
    }
    const inside = (keep ? el.firstElementChild : el.lastElementChild) as HTMLElement
    for (const x of [...el.children]) if (x !== inside) x.remove()
    old.current = inside
    inside.inert = inside.hidden = false
    if (turned) go(el, true, () => { if (show) bring(el) })
    return follow(el, inside)
  }, [on, keep, show])
  return <div ref={box} id={id} className="grow-box">{(on || keep) && <div {...more} className={cn('flow-root', className)}>{children}</div>}</div>
}

/** The sheet or the question that somebody closed slides away, while the page below already answers. The answer is its `ref`, and `also` another one that it has. */
export function useLeave(also?: Ref<HTMLDivElement>) {
  const at = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = at.current
    if (el) return () => {
      // One that Radix keeps until it is gone has already left.
      if (el.dataset.state === 'closed') return
      const scrolled = [...el.querySelectorAll('*')].flatMap((x) => (x.scrollTop ? [[x, x.scrollTop] as const] : []))
      queueMicrotask(() => {
        if (el.isConnected) return
        for (const name of ['id', 'role', 'aria-labelledby', 'aria-describedby']) el.removeAttribute(name)
        el.inert = true
        el.ariaHidden = 'true'
        el.dataset.state = 'closed'
        document.body.append(el)
        for (const [x, top] of scrolled) x.scrollTop = top
        rest(el, () => el.remove())
      })
    }
  }, [])
  return useCallback((el: HTMLDivElement | null) => {
    at.current = el
    if (typeof also === 'function') also(el)
    else if (also) also.current = el
  }, [also])
}

/** The rows that React took away in this drawing, and who was under them. */
const gone: { el: HTMLElement; up: Element; next: Node | null }[] = []
function Row({ list, children }: { list: { first: boolean; many: boolean }; children: ReactNode }) {
  const at = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = at.current!
    if (!list.first && !list.many) { Object.assign(el.style, shut(el)); go(el, true) }
    const inside = el.firstElementChild, still = inside && follow(el, inside as HTMLElement)
    return () => {
      still?.()
      if (!list.many) gone.push({ el, up: el.parentElement!, next: el.nextSibling })
      // Their list went away too.
      queueMicrotask(() => { gone.length = 0 })
    }
  }, [list])
  return <div ref={at} className="grow-box">{children}</div>
}

/** Slides what is in `of` to its new place when `order` changes. What left fades first, and then the others take its room. For something that cannot be a Flow, such as the rows of a table: put it around them. */
export class Places extends Component<{ of: RefObject<HTMLElement | null>; order: string; /** The rows of a Flow close by themselves. */ flow?: boolean; children: ReactNode }> {
  getSnapshotBeforeUpdate = (before: { order: string }) => (before.order === this.props.order ? null : new Map([...this.props.of.current?.children ?? []].map((x) => [x, x.getBoundingClientRect()])))
  componentDidUpdate(_: unknown, __: unknown, tops: Map<Element, DOMRect> | null) {
    const up = this.props.of.current, was = [...tops?.keys() ?? []] as HTMLElement[]
    // From the last one, so each row finds the one that was under it.
    for (const { el, next } of gone.filter((g) => g.up === up && !g.el.isConnected).reverse()) {
      up!.insertBefore(el, next?.parentNode === up ? next : null)
      el.inert = true
      delete el.dataset.sliding
      el.style.translate = ''
      go(el, false, () => el.remove())
    }
    // The row of a table cannot close, so it only fades.
    if (!this.props.flow) for (const el of was.filter((x) => !x.isConnected && !x.inert).reverse()) {
      up!.insertBefore(el, was.slice(was.indexOf(el) + 1).find((x) => x.parentNode === up) ?? null)
      el.inert = true
      el.ariaHidden = 'true'
      delete el.dataset.sliding
      el.style.translate = ''
      el.dataset.leaving = ''
      rest(el, () => { const now = this.getSnapshotBeforeUpdate({ order: '' }); el.remove(); this.slide(now) })
    }
    this.slide(tops)
  }
  slide(tops: Map<Element, DOMRect> | null) {
    const here = [...tops ?? []].filter(([x]) => x.isConnected && !(x as HTMLElement).inert) as [HTMLElement, DOMRect][]
    // One that is still on its way starts from where somebody sees it now.
    for (const [el] of here) if (el.dataset.sliding !== undefined) Object.assign(el.style, { transition: 'none', translate: '' })
    // A long list moves only what somebody can see, and one screen more on each side for whoever scrolls meanwhile.
    const near = ({ top, bottom }: DOMRect) => bottom > -innerHeight && top < innerHeight * 2
    const by = here.map(([el, old]) => { const now = el.getBoundingClientRect(); return near(old) || near(now) ? old.top - now.top : 0 })
    here.forEach(([el], i) => {
      if (Math.abs(by[i]) > 1) { el.dataset.sliding = ''; Object.assign(el.style, { transition: 'none', translate: `0 ${by[i]}px` }) } else { delete el.dataset.sliding; el.style.transition = '' }
    })
    void this.props.of.current?.offsetHeight
    here.forEach(([el], i) => { if (Math.abs(by[i]) > 1) { Object.assign(el.style, { transition: '', translate: '0 0' }); rest(el, () => { delete el.dataset.sliding; el.style.translate = '' }) } })
  }
  render = () => this.props.children
}
/** A list whose rows open when they arrive, close when they leave, slide when their order changes and grow with what is in them. Each child needs its key. When many change at once it is another list, and nothing moves. */
export function Flow({ children, className }: { children: ReactNode; className?: string }) {
  const at = useRef<HTMLDivElement>(null), before = useRef<string[] | null>(null)
  const rows = Children.toArray(children).filter(isValidElement), keys = rows.map((r) => String(r.key))
  const list = useRef({ first: true, many: false }).current
  if (before.current) list.many = keys.filter((k) => !before.current!.includes(k)).length + before.current.filter((k) => !keys.includes(k)).length > 6
  useEffect(() => { before.current = keys; list.first = false })
  return <div ref={at} className={className}><Places flow of={at} order={keys.join('\n')}>{rows.map((r) => <Row key={r.key} list={list}>{r}</Row>)}</Places></div>
}

/** For a row that changed in its place: the first drawing says nothing, and each new `value` washes over it once. Put the answer in its `ref`. */
export function useSettle<T extends HTMLElement>(value: unknown) {
  const at = useRef<T>(null), was = useRef(value)
  useEffect(() => {
    const el = at.current
    if (!el || was.current === value) return
    was.current = value
    delete el.dataset.settle
    void el.offsetHeight
    el.dataset.settle = ''
    rest(el, () => { delete el.dataset.settle })
  }, [value])
  return at
}

/** The mark of something that worked. It draws itself once: big for a finished paper, a payment or an answer, small beside words. The words always say it too. */
export const Done = ({ big, className }: { big?: boolean; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" data-big={big || undefined} className={cn('done shrink-0 text-brand', big ? 'size-14' : 'size-5', className)}>
    <circle cx="12" cy="12" r="5" pathLength="1" stroke="currentColor" strokeWidth="10" transform="rotate(-90 12 12)" /><path d="M7.6 12.4l3 2.9 5.8-6.1" pathLength="1" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
