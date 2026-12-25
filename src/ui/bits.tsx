import { CircleNotchIcon, NavigationArrowIcon, PhoneIcon } from '@phosphor-icons/react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { Action } from '../domain/actions'
import { addDays } from '../domain/time'
import type { Day, SeenPlace, Visit } from '../domain/types'
import { addressOf, useLabels } from '../labels'
import { phoneOf } from '../phone'
import { useLang } from '../lang'
import { cn } from '../lib/utils'
import { useStore } from '../store'
import { Done, Flow } from './flow'

// Small pieces that every screen shares. Buttons, menus, fields and dialogs come from src/components/ui.

const TONES = ['bg-[oklch(0.9_0.05_250)] text-[oklch(0.36_0.1_250)]', 'bg-[oklch(0.9_0.06_60)] text-[oklch(0.38_0.09_60)]', 'bg-[oklch(0.9_0.05_310)] text-[oklch(0.38_0.11_310)]', 'bg-[oklch(0.9_0.06_155)] text-[oklch(0.34_0.08_155)]', 'bg-[oklch(0.91_0.05_20)] text-[oklch(0.4_0.11_20)]', 'bg-[oklch(0.9_0.05_200)] text-[oklch(0.36_0.07_200)]']
const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()

/** A person as initials, next to their written name. Alone, use Faces, which a screen reader can read. The color follows their place in the list, so it stays the same everywhere. */
export function Face({ id, className }: { id: string; className?: string }) {
  const { view } = useStore()
  const { tx } = useLang()
  const at = view.people.findIndex((p) => p.id === id)
  const name = view.people[at]?.name ?? tx('Alguien que ya no está', 'Someone who left')
  return <Avatar aria-hidden="true" title={name} className={cn('size-6', className)}><AvatarFallback className={cn('text-[0.625rem] font-semibold', TONES[Math.max(0, at) % TONES.length])}>{initials(name)}</AvatarFallback></Avatar>
}
export function Faces({ ids, max = 3 }: { ids: string[]; max?: number }) {
  const { view } = useStore()
  const names = ids.map((id) => view.people.find((p) => p.id === id)?.name).filter(Boolean).join(', ')
  return (
    <span className="flex shrink-0 -space-x-0.5">
      <span className="sr-only">{names}</span>
      {ids.slice(0, max).map((id) => <Face key={id} id={id} className="ring-2 ring-white" />)}
      {ids.length > max && <span aria-hidden="true" className="z-1 grid size-6 place-items-center rounded-full bg-muted text-[0.625rem] font-semibold ring-2 ring-white">+{ids.length - max}</span>}
    </span>
  )
}

/** First names, for a card where initials alone say too little. */
export function Names({ ids }: { ids: string[] }) {
  const { view } = useStore()
  const { tx } = useLang()
  return <>{ids.map((id) => view.people.find((p) => p.id === id)?.name.split(' ')[0] ?? tx('alguien', 'someone')).join(', ')}</>
}

/** Opens the way there from wherever the phone is. Without a street or a city there is nothing to open. */
export function MapLink({ place, short, className }: { place: SeenPlace; short?: boolean; className?: string }) {
  const { tx } = useLang()
  if (!place.address && !place.town) return null
  return <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(addressOf(place))}`} target="_blank" rel="noreferrer" className={cn('relative z-1 inline-flex min-h-6 items-start gap-1.5 py-0.5 text-brand hover:underline pointer-coarse:py-3 max-w-full', className)}><NavigationArrowIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span className="min-w-0 break-words">{tx('Cómo llegar', 'Directions')}: {short ? place.address || place.town : addressOf(place)}</span></a>
}
export const PhoneLink = ({ place, className }: { place: SeenPlace; className?: string }) => place.phone ? (
  <a href={`tel:${place.phone}`} className={cn('relative z-1 inline-flex min-h-6 items-start gap-1.5 py-0.5 text-brand tabular-nums hover:underline pointer-coarse:py-3', className)}><PhoneIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span className="min-w-0">{phoneOf(place.phone)}</span></a>
) : null

/** How many photos of a report have not arrived. After a week nobody waits for them. */
export const comingOf = (v: Pick<Visit, 'day' | 'coming'>, today: Day) => (addDays(v.day, 7) >= today ? v.coming.length : 0)
/** What a report says. With photos it can have no words. */
export function ReportWords({ visit }: { visit: Visit }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  if (visit.report) return visit.report
  return <span className="text-soft">{view.photos.some((p) => p.visit === visit.id) || comingOf(visit, today) ? tx('Solo fotos', 'Photos only') : tx('Sin texto ni fotos', 'No words or photos')}</span>
}

export const Hint = ({ text, children }: { text: string; children: ReactNode }) => <Tooltip><TooltipTrigger asChild>{children}</TooltipTrigger><TooltipContent>{text}</TooltipContent></Tooltip>

/** Each action says with `from` what it takes back, so it never undoes what somebody else did later. */
type Undo = Action | Action[]
/** Another button in a message, in place of Undo. */
type Go = { label: string; go: () => unknown }
/** Says that something was done. With an undo it stays long enough to read it and press it. `big` is for a payment or an approval: a second line that says where it leaves things, with the big mark. */
export function useSay() {
  const { send } = useStore()
  const { tx } = useLang()
  const { problem } = useLabels()
  const fail = (failure: keyof typeof problem) => void toast.error(problem[failure], { duration: 8000 })
  const back = async (undo: Undo) => {
    // The message with the button is gone, so another one says that it is on its way, unless it is quick.
    let said: string | number | undefined
    const slow = setTimeout(() => { said = toast.loading(tx('Deshaciendo', 'Undoing'), { icon: <CircleNotchIcon aria-hidden="true" className="size-5 animate-spin text-soft" /> }) }, 250)
    try {
      for (const action of [undo].flat()) { const failure = await send(action); if (failure) return failure === 'changed' ? void toast.error(tx('No se deshizo. Otra persona lo cambió después.', 'Not undone. Somebody else changed it after you.'), { duration: 8000 }) : fail(failure) }
    } finally { clearTimeout(slow); if (said !== undefined) toast.dismiss(said) }
  }
  return Object.assign((said: string, undo?: Undo | Go, big?: ReactNode) => void toast.success(said, { ...(big && { description: big, icon: <Done big className="size-9" />, classNames: { icon: 'size-9!' } }), ...(undo && { duration: 10_000, action: 'go' in undo ? { label: undo.label, onClick: () => void undo.go() } : { label: tx('Deshacer', 'Undo'), onClick: () => void back(undo) } }) }), { fail })
}
/** Saves one change. A problem appears as a message, and the answer says if it was saved. */
export function useAct() {
  const { send } = useStore()
  const say = useSay()
  return async (action: Action, more: string | { said?: string; undo?: Undo } = {}) => {
    const { said, undo } = typeof more === 'string' ? { said: more } : more
    const failure = await send(action)
    if (failure) say.fail(failure)
    else if (said) say(said, undo)
    return !failure
  }
}

/** What somebody chose shows at once, while it is being saved. When it could not be saved, it goes back. The answer has what to show, if it is on its way, and what a tap calls. */
export function useSoon<T>(saved: T) {
  const [soon, setSoon] = useState<{ to: T } | null>(null)
  const choose = async (to: T, save: () => Promise<unknown>) => {
    if (soon) return
    setSoon({ to })
    try { await save() } finally { setSoon(null) }
  }
  return [soon ? soon.to : saved, soon !== null, choose] as const
}

/** The top of a screen. It stays in view, so the main button does too. With large text the buttons go to their own line. */
export function Bar({ title, children, below }: { title: ReactNode; children?: ReactNode; below?: ReactNode }) {
  const bar = useRef<HTMLElement>(null)
  // Its height keeps what has the focus out from under it (styles.css).
  useLayoutEffect(() => {
    const measure = () => document.documentElement.style.setProperty('--bar', `${bar.current?.offsetHeight ?? 0}px`)
    // At once too: a new screen scrolls to its place before the observer answers.
    measure()
    const seen = new ResizeObserver(measure)
    seen.observe(bar.current!)
    return () => seen.disconnect()
  }, [])
  return (
    <header ref={bar} className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur-sm md:rounded-t-xl">
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-1.5 md:px-6"><div className="max-w-full min-w-0">{title}</div>{children && <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">{children}</div>}</div>
      {below}
    </header>
  )
}
/** An email goes to a new line at its @ before it breaks inside a word. */
export const Mail = ({ of }: { of: string }) => { const at = of.lastIndexOf('@'); return <span className="break-words">{at > 0 ? <>{of.slice(0, at)}<wbr />{of.slice(at)}</> : of}</span> }
/** A titled part of a page. */
export const Part = ({ title, count, action, children, className }: { title: ReactNode; count?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={className}>
    <header className="mb-2 flex min-h-9 flex-wrap items-center justify-between gap-x-3"><h2 className="flex items-center gap-2">{title}{count !== undefined && <span className="font-normal text-soft tabular-nums">{count}</span>}</h2>{action}</header>
    {children}
  </section>
)
/** A list whose rows share one white card. They open, close and slide when the list changes (ui/flow.tsx), so each one needs its key. */
export const Rows = ({ children, className }: { children: ReactNode; className?: string }) => <Flow className={cn('rows overflow-clip rounded-lg border border-transparent bg-white shadow-card', className)}>{children}</Flow>
export const Quiet = ({ children }: { children: ReactNode }) => <p className="rounded-lg bg-muted px-4 py-5 text-sm text-soft">{children}</p>
