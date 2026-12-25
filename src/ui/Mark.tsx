import { useId } from 'react'
import type { Phase } from '../domain/types'
import { useLang } from '../lang'
import { cn } from '../lib/utils'

// The mark of a status is a circle with a notch, and it fills up as a job moves.

const at = (r: number, degrees: number) => { const a = (degrees * Math.PI) / 180; return `${(8 + r * Math.cos(a)).toFixed(2)} ${(8 + r * Math.sin(a)).toFixed(2)}` }
/** A pad of radius `r` that covers `part` of the way around, clockwise from its notch. */
const pad = (r: number, part = 1, notch = 22, from = -52) => {
  const start = from + notch, sweep = (360 - notch * 2) * part
  return `M8 8L${at(r, start)}A${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${at(r, start + sweep)}Z`
}

/** The Flag, the app's icon. The same shapes and colors as the official files: `src/assets/nevora-field.svg` and `public/icon-512.png`. */
export function Logo({ className }: { className?: string }) {
  const night = useId()
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className={cn('size-7 shrink-0', className)}>
      <linearGradient id={night} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="61.8" y2="98"><stop stopColor="#087661" /><stop offset="1" stopColor="#004d40" /></linearGradient>
      <rect width="100" height="100" rx="24" fill={`url(#${night})`} />
      <path d="M27 79V29Q27 23 33 23H80L71.5 37H42V71Z" fill="#fff" /><path d="M47 45H69L60.5 59H47Z" fill="#9cffd0" />
    </svg>
  )
}

const FILL: Partial<Record<Phase, number>> = { working: 0.5, review: 0.82 }
const TONE: Record<Phase, string> = { quote: 'text-quote', todo: 'text-todo', working: 'text-working', review: 'text-review', done: 'text-done', cancelled: 'text-quote' }

/** The status of a job. The words always go beside it. */
export function PhaseMark({ phase, className }: { phase: Phase; className?: string }) {
  const full = phase === 'done' || phase === 'cancelled'
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={cn('size-4 shrink-0', TONE[phase], className)}>
      {full ? <path d={pad(7)} fill="currentColor" /> : <path d={pad(6.2)} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeDasharray={phase === 'quote' ? '2 2.1' : undefined} />}
      {FILL[phase] && <path d={pad(4.6, FILL[phase], 26)} fill="currentColor" />}
      {phase === 'done' && <path d="M4.7 8.6l2.2 2.1 3.9-4.1" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
      {phase === 'cancelled' && <path d="M5.4 7l4.4 4.2M9.8 7l-4.4 4.2" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />}
    </svg>
  )
}

/** How many tasks are finished, as a thin ring with its count. */
export function TaskRing({ done, total }: { done: number; total: number }) {
  const around = 2 * Math.PI * 5.5
  return (
    <span className="inline-flex items-center gap-1 tabular-nums">
      <svg viewBox="0 0 14 14" fill="none" aria-hidden="true" className="size-3.5 -rotate-90"><circle cx="7" cy="7" r="5.5" className="stroke-line" strokeWidth="2" /><circle cx="7" cy="7" r="5.5" className="stroke-brand" strokeWidth="2" strokeDasharray={`${(around * done) / Math.max(1, total)} ${around}`} /></svg>
      {done}/{total}
    </span>
  )
}

/** The same count in words, for a row that already has a round mark. */
export function TaskCount({ done, total }: { done: number; total: number }) {
  const { tx } = useLang()
  return <span className="tabular-nums">{tx(`${done} de ${total} ${total === 1 ? 'tarea' : 'tareas'}`, `${done} of ${total} ${total === 1 ? 'task' : 'tasks'}`)}</span>
}
