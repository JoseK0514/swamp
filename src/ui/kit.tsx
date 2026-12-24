import { CaretUpDownIcon, CircleNotchIcon } from '@phosphor-icons/react'
import { useId, useState, type ComponentProps, type MouseEvent, type ReactNode } from 'react'
import { Button as Base } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { Action } from '../domain/actions'
import { useLabels, type Failure } from '../labels'
import { useLang } from '../lang'
import { useStore } from '../store'
import { Face } from './bits'
import { Icon, type IconName } from './Icon'

const looks = { main: 'default', plain: 'outline', quiet: 'ghost', danger: 'destructive' } as const

/** A click that returns a promise makes the button wait for it and ignore more taps. */
export function Button({ look = 'plain', icon, size, busy, onClick, children, ...rest }: ComponentProps<typeof Base> & { look?: keyof typeof looks; icon?: IconName; busy?: boolean }) {
  const [waiting, setWaiting] = useState(false)
  const on = busy || waiting
  const click = async (e: MouseEvent<HTMLButtonElement>) => {
    if (on) return e.preventDefault()
    const work: unknown = onClick?.(e)
    if (!(work instanceof Promise)) return
    setWaiting(true)
    try { await work } finally { setWaiting(false) }
  }
  return <Base type="button" variant={looks[look]} size={size ?? (children ? 'default' : 'icon')} {...rest} onClick={click} aria-busy={on || undefined}>{on ? <CircleNotchIcon aria-hidden="true" className="animate-spin" /> : icon && <Icon name={icon} />}{children}</Base>
}

type FieldProps = { label: string; hint?: string; lines?: number; optional?: boolean } & Omit<ComponentProps<'input'>, 'ref'>
export function Field({ label, hint, lines, optional, className = '', ...rest }: FieldProps) {
  const id = useId()
  const { tx } = useLang()
  const props = { ...rest, id, required: !optional && rest.required, 'aria-describedby': hint ? `${id}h` : undefined }
  return (
    <div className={`min-w-0 ${className}`}>
      <Label htmlFor={id} className="mb-1.5">{label}{optional && <span className="font-normal text-soft">{tx('opcional', 'optional')}</span>}</Label>
      {lines ? <Textarea rows={lines} {...(props as ComponentProps<'textarea'>)} /> : <Input {...props} />}
      {hint && <p id={`${id}h`} className="mt-1.5 text-sm text-soft">{hint}</p>}
    </div>
  )
}
/** The phone's own list, which is the easiest one to use with a thumb. */
export function Select({ label, className = '', children, ...rest }: { label: string } & ComponentProps<'select'>) {
  const id = useId()
  return (
    <div className={`min-w-0 ${className}`}>
      <Label htmlFor={id} className="mb-1.5">{label}</Label>
      <span className="relative block"><select id={id} {...rest} className="h-10 w-full appearance-none rounded-md border border-input bg-white pr-9 pl-3 text-base md:h-9 md:text-sm">{children}</select><CaretUpDownIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-soft" /></span>
    </div>
  )
}
export const Tick = ({ checked, onChange, disabled, children }: { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; children: ReactNode }) => (
  <label className="flex min-h-9 items-start gap-3 py-2 pointer-coarse:min-h-11 pointer-coarse:py-3"><Checkbox checked={checked} disabled={disabled} onCheckedChange={(on) => onChange(on === true)} className="mt-px" /><span className="min-w-0 text-sm">{children}</span></label>
)

/** Several people. Only active ones can be added, and whoever was already chosen stays visible. */
export function People({ label, from, value, onChange }: { label: string; from: { id: string; name: string }[]; value: string[]; onChange: (ids: string[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <div className="grid gap-x-6 sm:grid-cols-2">
        {from.map((p) => <Tick key={p.id} checked={value.includes(p.id)} onChange={(on) => onChange(on ? [...value, p.id] : value.filter((x) => x !== p.id))}><span className="flex items-center gap-2"><Face id={p.id} className="size-5" />{p.name}</span></Tick>)}
      </div>
    </fieldset>
  )
}

/** One choice among a few, as a row of words. */
export function Tabs<T extends string>({ label, items, value, onChange }: { label: string; items: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  const name = useId()
  return (
    <fieldset className="flex gap-5 overflow-x-auto [scrollbar-width:none]">
      <legend className="sr-only">{label}</legend>
      {items.map((i) => (
        <label key={i.value} className="relative flex min-h-10 shrink-0 items-center gap-1.5 text-sm font-medium text-soft has-checked:text-ink has-checked:after:absolute has-checked:after:inset-x-0 has-checked:after:bottom-0 has-checked:after:h-0.5 has-checked:after:rounded-full has-checked:after:bg-brand has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-brand hover:text-ink pointer-coarse:min-h-11"><input type="radio" name={name} className="sr-only" checked={i.value === value} onChange={() => onChange(i.value)} />{i.label}{i.count !== undefined && <span className="font-normal text-soft tabular-nums">{i.count}</span>}</label>
      ))}
    </fieldset>
  )
}

/** A form over the page. On a phone it rises from the bottom, near the thumb. */
export function Sheet({ title, onClose, children, footer, onSubmit }: { title: string; onClose: () => void; children: ReactNode; footer: ReactNode; onSubmit?: () => void }) {
  const { tx } = useLang()
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent showCloseButton={false} aria-describedby={undefined} onInteractOutside={(e) => e.preventDefault()} className="top-auto bottom-0 max-w-none translate-y-0 gap-0 rounded-t-xl rounded-b-none border-transparent p-0 shadow-lift sm:top-1/2 sm:bottom-auto sm:max-w-xl sm:-translate-y-1/2 sm:rounded-xl">
        <form className="flex max-h-[92dvh] min-w-0 flex-col" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); onSubmit?.() }}>
          <header className="flex items-center justify-between gap-3 border-b border-line py-2.5 pr-3 pl-5">
            <DialogTitle className="text-base leading-6">{title}</DialogTitle>
            <Button look="quiet" icon="close" aria-label={tx('Cerrar', 'Close')} onClick={onClose} />
          </header>
          <div className="grow space-y-5 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</footer>
        </form>
      </DialogContent>
    </Dialog>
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
  return { save, busy, trouble: <p role="alert" className="text-sm font-medium text-bad empty:hidden">{failure && problem[failure]}</p> }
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

/** Facts in pairs, the name small over its answer. */
export const Facts = ({ children }: { children: ReactNode }) => <dl className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-lg bg-muted px-4 py-3.5">{children}</dl>
export const Fact = ({ label, children }: { label: string; children: ReactNode }) => <div className="min-w-0"><dt className="text-xs text-soft">{label}</dt><dd className="mt-0.5 font-medium tabular-nums">{children}</dd></div>
