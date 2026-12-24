import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { Action } from '../domain/actions'
import { useLabels } from '../labels'
import { useLang } from '../lang'
import { cn } from '../lib/utils'
import { useStore } from '../store'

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

export const Hint = ({ text, children }: { text: string; children: ReactNode }) => <Tooltip><TooltipTrigger asChild>{children}</TooltipTrigger><TooltipContent>{text}</TooltipContent></Tooltip>

/** Saves one change. A problem appears as a message, and the answer says if it was saved. */
export function useAct() {
  const { send } = useStore()
  const { problem } = useLabels()
  return async (action: Action, said?: string) => {
    const failure = await send(action)
    if (failure) toast.error(problem[failure])
    else if (said) toast.success(said)
    return !failure
  }
}

/** The top of a screen. It stays in view, so the main button does too. */
export const Bar = ({ title, children, below }: { title: ReactNode; children?: ReactNode; below?: ReactNode }) => (
  <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur-sm md:rounded-t-xl">
    <div className="flex min-h-14 items-center justify-between gap-3 px-4 md:px-6">{title}<div className="flex shrink-0 items-center gap-2">{children}</div></div>
    {below}
  </header>
)
/** A titled part of a page. */
export const Part = ({ title, count, action, children, className }: { title: ReactNode; count?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={className}>
    <header className="mb-2 flex min-h-9 items-center justify-between gap-3"><h2 className="flex items-center gap-2">{title}{count !== undefined && <span className="font-normal text-soft tabular-nums">{count}</span>}</h2>{action}</header>
    {children}
  </section>
)
/** A list whose rows share one white card. */
export const Rows = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn('divide-y divide-line overflow-clip rounded-lg border border-transparent bg-white shadow-card', className)}>{children}</div>
export const Quiet = ({ children }: { children: ReactNode }) => <p className="rounded-lg bg-muted px-4 py-5 text-sm text-soft">{children}</p>
