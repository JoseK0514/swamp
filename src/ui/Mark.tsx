import type { Phase } from '../domain/types'
import { useLang } from '../lang'
import { cn } from '../lib/utils'

// A lily pad is a circle with a notch. It is the logo, and it fills up as a job moves.

const at = (r: number, degrees: number) => { const a = (degrees * Math.PI) / 180; return `${(8 + r * Math.cos(a)).toFixed(2)} ${(8 + r * Math.sin(a)).toFixed(2)}` }
/** A pad of radius `r` that covers `part` of the way around, clockwise from its notch. */
const pad = (r: number, part = 1, notch = 22, from = -52) => {
  const start = from + notch, sweep = (360 - notch * 2) * part
  return `M8 8L${at(r, start)}A${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${at(r, start + sweep)}Z`
}

export const Logo = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 28 28" aria-hidden="true" className={cn('size-7 shrink-0', className)}>
    <rect width="28" height="28" rx="8" className="fill-brand" />
    <g transform="translate(4.4 4.4) scale(1.2)"><path d={pad(6.4)} fill="#fff" strokeLinejoin="round" stroke="#fff" strokeWidth="0.6" /></g>
  </svg>
)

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
