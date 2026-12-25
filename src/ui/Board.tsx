import { animate, LayoutGroup, motion, MotionConfig, useMotionValue } from 'motion/react'
import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent as Press, type ReactNode } from 'react'
import { useLang } from '../lang'
import { cn } from '../lib/utils'
import { bring } from './flow'

// Columns with cards that move between them. Built on Kanban Board by Liro UI, 21st.dev/@uvain/components/kanban-board.
// The rules choose the order inside a column, so a card is dropped on a column and not between two cards.

export interface Card { id: string; name: string }
export interface Column<C extends Card> { id: string; name: string; mark: ReactNode; cards: C[]; empty: string; /** Nothing can be put here. A card dropped on it stays, and the screen says why. */ locked?: boolean; foot?: ReactNode }
interface Lift { id: string; from: string; width: number; height: number; /** The hand let it go, and it is on its way to its place. */ landing?: boolean }

/** The same time and easing as `--move` and `--arriving` in styles.css, for the library that moves the cards. */
const MOVE = { duration: 0.22, ease: [0.22, 0.8, 0.3, 1] as [number, number, number, number] }
const AT_ONCE = { duration: 0 }
/** This close to the side of the board, in pixels, a card in the hand scrolls it. */
const EDGE = 72

export function Board<C extends Card>({ label, columns, draw, onMove, onOpen }: { label: string; columns: Column<C>[]; draw: (card: C) => ReactNode; /** The answer says if the card moved. */ onMove: (id: string, to: string) => Promise<boolean>; onOpen: (id: string) => void }) {
  const { tx } = useLang()
  const [lift, setLift] = useState<Lift | null>(null)
  const [over, setOver] = useState<string | null>(null)
  /** The card that the keyboard is carrying, and the column it is above. */
  const [held, setHeld] = useState<{ id: string; at: number } | null>(null)
  const [said, setSaid] = useState('')
  const x = useMotionValue(0), y = useMotionValue(0)
  const places = useRef(new Map<string, HTMLElement>())
  const press = useRef<{ id: string; from: string; x: number; y: number; box: DOMRect } | null>(null)
  const moved = useRef(false)
  const target = useRef<string | null>(null)
  const board = useRef<HTMLDivElement>(null)
  /** The card that had the focus last, and its column. */
  const last = useRef<{ id: string; at: string } | null>(null)
  const put = async (id: string, from: string, to: string) => {
    const name = (c: string) => columns.find((x) => x.id === c)?.name
    const moved = await onMove(id, to)
    setSaid(moved ? tx(`Ahora está en ${name(to)}.`, `Now in ${name(to)}.`) : tx(`Sigue en ${name(from)}.`, `Still in ${name(from)}.`))
  }
  const drop = useRef(put)
  drop.current = put

  // A card that moves is drawn again in its new column, and the keyboard goes with it.
  useEffect(() => {
    const was = last.current
    const now = was && columns.find((c) => c.cards.some((x) => x.id === was.id))
    if (!was || !now || now.id === was.at) return
    was.at = now.id
    if (document.activeElement && document.activeElement !== document.body) return
    // First the card goes to its place, and then the page follows it.
    const card = board.current?.querySelector<HTMLElement>(`[data-card="${was.id}"]`)
    card?.querySelector('a')?.focus({ preventScroll: true })
    setTimeout(() => { if (card?.contains(document.activeElement)) bring(card) }, MOVE.duration * 1000)
  }, [columns])

  useEffect(() => {
    const at = (left: number) => { for (const [id, el] of places.current) { const r = el.getBoundingClientRect(); if (left >= r.left && left <= r.right) return id } return target.current }
    const move = (e: PointerEvent) => {
      const p = press.current
      if (!p) return
      if (!moved.current) {
        // A few pixels first, so a click still opens the job.
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return
        moved.current = true
        setLift({ id: p.id, from: p.from, width: p.box.width, height: p.box.height })
      }
      x.set(e.clientX - (p.x - p.box.left))
      y.set(e.clientY - (p.y - p.box.top))
      pointer = e.clientX
      aim()
      if (!frame) frame = requestAnimationFrame(slide)
    }
    let pointer = 0, frame = 0
    const aim = () => { const next = at(pointer); if (next !== target.current) { target.current = next; setOver(next) } }
    const slide = () => {
      const el = board.current
      if (!el || !press.current) return void (frame = 0)
      const { left, right } = el.getBoundingClientRect()
      const near = pointer > right - EDGE ? pointer - right + EDGE : pointer < left + EDGE ? pointer - left - EDGE : 0
      if (near) { el.scrollLeft += Math.sign(near) * Math.min(14, Math.abs(near) / 5); aim() }
      frame = requestAnimationFrame(slide)
    }
    /** The card goes from the hand to where the list has it now, also when it stays in its column. */
    const land = async (id: string) => {
      await new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)))
      const to = press.current ? null : board.current?.querySelector(`[data-card="${id}"]`)?.getBoundingClientRect(), how = matchMedia('(prefers-reduced-motion: reduce)').matches ? AT_ONCE : MOVE
      if (to) await Promise.all([animate(x, to.left, how), animate(y, to.top, how)])
      // Meanwhile the hand may have another one.
      setLift((now) => (now?.id === id && now.landing ? null : now))
    }
    const end = (save: boolean) => {
      const p = press.current
      press.current = null
      if (p && moved.current) {
        if (save && target.current && target.current !== p.from) void drop.current(p.id, p.from, target.current)
        setLift((now) => now && { ...now, landing: true })
        void land(p.id)
      }
      target.current = null
      setOver(null)
    }
    // Only the click of this same drag is stopped.
    const rest = () => setTimeout(() => { if (!press.current) moved.current = false })
    const up = () => { end(true); rest() }, stop = () => { end(false); rest() }
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape' && press.current) end(false) }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', stop); addEventListener('keydown', key)
    return () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', stop); removeEventListener('keydown', key); cancelAnimationFrame(frame) }
  }, [x, y])

  // A finger scrolls the page. On a touch screen the menu of the card moves it.
  const start = (e: Press<HTMLElement>, id: string, from: string) => {
    // What a card opens over the page is not inside it.
    if (!e.currentTarget.contains(e.target as Node) || e.button !== 0 || e.pointerType === 'touch' || (e.target as HTMLElement).closest('button')) return
    moved.current = false
    target.current = from
    press.current = { id, from, x: e.clientX, y: e.clientY, box: e.currentTarget.getBoundingClientRect() }
  }
  const keys = (e: KeyboardEvent<HTMLElement>, card: C, at: number) => {
    if (!e.currentTarget.contains(e.target as Node) || (e.target as HTMLElement).closest('button')) return
    if (e.key === ' ') {
      e.preventDefault()
      if (held?.id !== card.id) { setHeld({ id: card.id, at }); return setSaid(tx(`${card.name}, en la mano. Muévelo con las flechas y suéltalo con la barra espaciadora.`, `Picked up ${card.name}. Move it with the arrow keys and drop it with space.`)) }
      setHeld(null)
      return void (held.at === at ? setSaid(tx('Sin cambios.', 'Nothing changed.')) : put(card.id, columns[at].id, columns[held.at].id))
    }
    if (held?.id !== card.id) return
    if (e.key === 'Escape') { setHeld(null); setSaid(tx('Sin cambios.', 'Nothing changed.')) }
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    let next = held.at + step
    while (step && columns[next]?.locked && next !== at) next += step
    if (step && columns[next]) { e.preventDefault(); setHeld({ ...held, at: next }); setSaid(columns[next].name) }
  }
  const leave = (e: FocusEvent<HTMLElement>, id: string) => {
    if (e.currentTarget.contains(e.relatedTarget)) return
    // Without a next place, the page took it away, or the person pressed on nothing.
    if (e.relatedTarget) last.current = null
    if (held?.id === id) { setHeld(null); setSaid(tx('Sin cambios.', 'Nothing changed.')) }
  }
  const up = lift && columns.flatMap((c) => c.cards).find((c) => c.id === lift.id)
  return (
    <MotionConfig reducedMotion="user" transition={MOVE}>
      {/* The names of the columns stay under the bar. Below this width the columns scroll sideways, and then the names go with them. */}
      <div ref={board} role="group" aria-label={label} className="flex min-h-0 grow items-stretch gap-3 px-4 pt-4 pb-4 select-none max-[76.5rem]:overflow-x-auto max-[76.5rem]:overflow-y-hidden md:px-6">
        <LayoutGroup>
          {columns.map((col, at) => {
            const aim = (over === col.id && lift?.from !== col.id && !col.locked) || held?.at === at
            return (
              <section key={col.id} ref={(el) => { if (el) places.current.set(col.id, el); else places.current.delete(col.id) }} aria-label={col.name} className={cn('flex min-w-44 flex-1 flex-col rounded-lg bg-canvas p-2 outline-2 -outline-offset-2 outline-transparent transition-[background-color,outline-color] duration-quick', aim && 'bg-brand-wash outline-brand')}>
                <h2 className="top-(--bar) z-10 min-[76.5rem]:sticky -mx-1 flex h-8 shrink-0 items-center gap-2 bg-inherit px-2.5 text-sm">{col.mark}{col.name}<span className="font-normal text-soft tabular-nums">{col.cards.length}</span></h2>
                <ul className="mt-1 flex grow flex-col gap-2">
                  {over === col.id && lift && lift.from !== col.id && !col.locked && <motion.li layout aria-hidden="true" style={{ height: lift.height }} className="rounded-md border border-dashed border-brand/50" />}
                  {col.cards.map((card) => (
                    <motion.li key={card.id} data-card={card.id} onFocus={() => { last.current = { id: card.id, at: col.id } }} onBlur={(e) => leave(e, card.id)} layout={lift ? 'position' : true} layoutId={card.id} transition={lift?.id === card.id ? AT_ONCE : MOVE} onPointerDown={(e) => start(e, card.id, col.id)} onClickCapture={(e) => { if (moved.current && e.detail) { e.preventDefault(); e.stopPropagation() } }} onKeyDown={(e) => keys(e, card, at)} onDoubleClick={() => onOpen(card.id)}
                      className={cn('relative rounded-md border border-transparent bg-white shadow-card transition-shadow duration-quick hover:shadow-lift has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-brand', lift?.id === card.id && 'opacity-35 shadow-none', held?.id === card.id && 'shadow-lift outline-2 outline-brand')}>{draw(card)}</motion.li>
                  ))}
                  {!col.cards.length && col.empty && (over !== col.id || col.locked) && <li className="px-1.5 py-2 text-sm text-soft">{col.empty}</li>}
                </ul>
                {col.foot}
              </section>
            )
          })}
        </LayoutGroup>
      </div>
      {lift && up && <motion.div key={lift.id} aria-hidden="true" style={{ x, y, width: lift.width }} initial={{ scale: 1, rotate: 0 }} animate={lift.landing ? { scale: 1, rotate: 0 } : { scale: 1.02, rotate: 1.2 }} className="pointer-events-none fixed top-0 left-0 z-50 cursor-grabbing rounded-md border border-transparent bg-white shadow-lift">{draw(up)}</motion.div>}
      <p role="status" className="sr-only">{said}</p>
    </MotionConfig>
  )
}
