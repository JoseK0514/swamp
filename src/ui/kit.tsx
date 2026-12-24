import { useEffect, useId, useRef, useState, type ComponentProps, type MouseEvent, type ReactNode } from 'react'
import type { Action } from '../domain/actions'
import { useLabels, type Failure } from '../labels'
import { useLang } from '../lang'
import { useStore } from '../store'
import { Icon, type IconName } from './Icon'

const looks = { main: 'btn-main', plain: 'btn-plain', quiet: 'btn-quiet', danger: 'btn-danger' }

/** A click that returns a promise makes the button wait for it and ignore more taps. */
export function Button({ look = 'plain', icon, className = '', busy, onClick, children, ...rest }: ComponentProps<'button'> & { look?: keyof typeof looks; icon?: IconName; busy?: boolean }) {
  const [waiting, setWaiting] = useState(false)
  const on = busy || waiting
  const click = async (e: MouseEvent<HTMLButtonElement>) => {
    if (on) return e.preventDefault()
    const work: unknown = onClick?.(e)
    if (!(work instanceof Promise)) return
    setWaiting(true)
    try { await work } finally { setWaiting(false) }
  }
  return <button type="button" {...rest} onClick={click} aria-busy={on || undefined} className={`btn ${looks[look]} ${on ? 'working' : ''} ${className}`}>{icon && <Icon name={icon} />}{children}</button>
}

type FieldProps = { label: string; hint?: string; lines?: number; optional?: boolean } & Omit<ComponentProps<'input'>, 'ref'>
export function Field({ label, hint, lines, optional, className = '', ...rest }: FieldProps) {
  const id = useId()
  const { tx } = useLang()
  const props = { ...rest, id, required: !optional && rest.required, className: 'field', 'aria-describedby': hint ? `${id}h` : undefined }
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className="mb-1.5 block text-small font-medium">{label}{optional && <span className="font-normal text-soft"> ({tx('opcional', 'optional')})</span>}</label>
      {lines ? <textarea rows={lines} {...(props as ComponentProps<'textarea'>)} /> : <input {...props} />}
      {hint && <p id={`${id}h`} className="mt-1.5 text-small text-soft">{hint}</p>}
    </div>
  )
}
export function Select({ label, className = '', children, ...rest }: { label: string } & ComponentProps<'select'>) {
  const id = useId()
  return <div className={`min-w-0 ${className}`}><label htmlFor={id} className="mb-1.5 block text-small font-medium">{label}</label><select id={id} {...rest} className="field">{children}</select></div>
}
export const Tick = ({ checked, onChange, disabled, children }: { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; children: ReactNode }) => (
  <label className="flex min-h-11 items-center gap-3 py-1.5"><input type="checkbox" className="tick" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><span className="min-w-0">{children}</span></label>
)

/** Several people. Only active ones can be added, and whoever was already chosen stays visible. */
export function People({ label, from, value, onChange }: { label: string; from: { id: string; name: string }[]; value: string[]; onChange: (ids: string[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-small font-medium">{label}</legend>
      <div className="grid gap-x-6 sm:grid-cols-2">
        {from.map((p) => <Tick key={p.id} checked={value.includes(p.id)} onChange={(on) => onChange(on ? [...value, p.id] : value.filter((x) => x !== p.id))}>{p.name}</Tick>)}
      </div>
    </fieldset>
  )
}

/** One choice among a few, as a row of words. */
export function Tabs<T extends string>({ label, items, value, onChange }: { label: string; items: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  const name = useId()
  return (
    <fieldset className="tabs">
      <legend className="sr-only">{label}</legend>
      {items.map((i) => (
        <label key={i.value}><input type="radio" name={name} className="sr-only" checked={i.value === value} onChange={() => onChange(i.value)} />{i.label}{i.count !== undefined && <span className="count">{i.count}</span>}</label>
      ))}
    </fieldset>
  )
}

/** One square for each task, filled when it is done. The signature of the software. */
export function Squares({ done, total }: { done: number; total: number }) {
  const { tx } = useLang()
  if (!total) return null
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      {total <= 10 && <span aria-hidden="true" className="flex gap-0.75">{Array.from({ length: total }, (_, i) => <i key={i} className={`size-2.5 border border-teal ${i < done ? 'bg-teal' : ''}`} />)}</span>}
      <span><span className="sr-only">{tx('Tareas', 'Tasks')} </span>{done}/{total}</span>
    </span>
  )
}

export function Sheet({ title, onClose, children, footer, onSubmit }: { title: string; onClose: () => void; children: ReactNode; footer: ReactNode; onSubmit?: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  const { tx } = useLang()
  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} className="sheet" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose() }}>
      <form className="flex max-h-[92dvh] flex-col" onSubmit={(e) => { e.preventDefault(); onSubmit?.() }}>
        <header className="flex items-center justify-between gap-3 border-b border-ink py-2 pr-2 pl-5">
          <h2 id={id}>{title}</h2>
          <button type="button" className="btn btn-quiet px-3!" aria-label={tx('Cerrar', 'Close')} onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="grow space-y-5 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-rule px-5 py-3">{footer}</footer>
      </form>
    </dialog>
  )
}

/** Sends actions one after the other and keeps the first problem in view. */
export function useSave() {
  const { send } = useStore()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const { problem } = useLabels()
  const save = async (...actions: (Action | (() => Promise<Failure | null>))[]) => {
    if (busy) return false
    setBusy(true)
    let found: Failure | null = null
    for (const a of actions) { found = await (typeof a === 'function' ? a() : send(a)); if (found) break }
    setFailure(found)
    setBusy(false)
    return !found
  }
  return { save, busy, trouble: <p role="alert" className="font-medium text-bad empty:hidden">{failure && problem[failure]}</p> }
}

/** Asks before something that cannot be undone with one tap. */
export function Ask({ title, children, yes, action, onClose, onDone }: { title: string; children: ReactNode; yes: string; action: Action; onClose: () => void; onDone?: () => void }) {
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  return (
    <Sheet title={title} onClose={onClose} onSubmit={async () => { if (await save(action)) { onClose(); onDone?.() } }} footer={<><Button onClick={onClose}>{tx('Volver', 'Go back')}</Button><Button look="danger" type="submit" busy={busy}>{yes}</Button></>}>
      <p>{children}</p>{trouble}
    </Sheet>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="py-6 text-soft">{children}</p>
export const Head = ({ title, children }: { title: string; children?: ReactNode }) => (
  <header className="mb-5 flex flex-wrap items-center justify-between gap-3"><h1>{title}</h1>{children}</header>
)
export const Part = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section><header className="flex min-h-12 items-center justify-between gap-3 border-b border-ink"><h2>{title}</h2>{action}</header>{children}</section>
)
/** One box of the job sheet: the name small on top, the answer under it. */
export const Cell = ({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) => <div className={`cell ${className}`}><dt>{label}</dt><dd>{children}</dd></div>
