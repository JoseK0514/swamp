import { CaretUpDownIcon, CircleNotchIcon } from '@phosphor-icons/react'
import { createContext, useContext, useEffect, useId, useRef, useState, type ComponentProps, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button as Base } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { Action } from '../domain/actions'
import { placesOf, readAmount } from '../domain/amount'
import { useLabels, type Failure } from '../labels'
import { useLang } from '../lang'
import { useStore } from '../store'
import { Face } from './bits'
import { OnBack } from './back'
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

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
const FIRST_DAY = '2000-01-01', LAST_DAY = '2099-12-31'
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** What is wrong with a field, in our words and in the language of the page. The browser would use its own. */
function useWrong(missing?: string) {
  const { lang, tx } = useLang()
  const [wrong, setWrong] = useState<string | null>(null)
  const day = (d: string) => new Intl.DateTimeFormat(lang === 'es' ? 'es-US' : 'en-US', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(Date.parse(d))
  const words = (el: Control): string => {
    const v = el.validity, { type, min, max, title } = el as HTMLInputElement
    const date = type === 'date'
    if (v.badInput) return date ? tx('Escribe la fecha completa. Un día como el 31 de febrero no existe.', 'Enter the full date. A day like February 31 doesn’t exist.') : tx('Escribe la hora completa.', 'Enter the full time.')
    if (v.valueMissing) return missing ?? (date ? tx('Escoge una fecha.', 'Choose a date.') : el instanceof HTMLSelectElement ? tx('Escoge una opción.', 'Choose one.') : tx('Falta este dato.', 'Fill this in.'))
    if (date && v.rangeUnderflow) return tx(`Tiene que ser desde el ${day(min)}.`, `It can’t be before ${day(min)}.`)
    if (date && v.rangeOverflow) return tx(`No puede ser después del ${day(max)}.`, `It can’t be after ${day(max)}.`)
    if (type === 'email') return tx('Escribe el correo completo, como ana@example.com.', 'Enter the full email, like ana@example.com.')
    return (v.customError && el.validationMessage) || title || tx('Revisa este dato.', 'Check this.')
  }
  /** `invalid` reaches every wrong field of the form in order. Only the first one takes the focus, once a closed section had time to open. */
  const onInvalid = (e: FormEvent<Control>) => {
    e.preventDefault()
    const el = e.currentTarget
    setWrong(words(el))
    const first = [...(el.form?.elements ?? [])].find((x) => x.matches('input, select, textarea') && !(x as Control).validity.valid)
    if (first === el) requestAnimationFrame(() => (el.tabIndex < 0 ? el.closest('fieldset')?.querySelector<HTMLElement>('button') : el)?.focus())
  }
  return { wrong, clear: () => setWrong(null), onInvalid }
}
const Wrong = ({ id, children }: { id: string; children: string | null }) => children && <p id={id} className="mt-1.5 text-sm font-medium text-bad">{children}</p>

/** `missing` says what to write when it is empty. `wrong` is a rule of the form itself, and stops it until it is gone. */
type FieldProps = { label: string; hint?: string; lines?: number; optional?: boolean; missing?: string; wrong?: string | false } & Omit<ComponentProps<'input'>, 'ref'>
export function Field({ label, hint, lines, optional, missing, wrong: rule, className = '', onChange, ...rest }: FieldProps) {
  const id = useId()
  const { tx } = useLang()
  const { wrong, clear, onInvalid } = useWrong(missing)
  const at = useRef<HTMLInputElement>(null)
  const required = !optional && rest.required, value = String(rest.value ?? '')
  // The browser takes spaces as words, and an email without a dot. The server does not.
  const own = rule || (required && value && !value.trim() ? missing ?? tx('Falta este dato.', 'Fill this in.') : rest.type === 'email' && value.trim() && !EMAIL.test(value.trim()) ? 'email' : '')
  useEffect(() => at.current?.setCustomValidity(own), [own])
  const props = {
    ...(rest.type === 'date' && { min: FIRST_DAY, max: LAST_DAY }), ...rest, id, ref: at, required, onInvalid, 'aria-invalid': wrong ? true : undefined,
    'aria-describedby': [wrong && `${id}w`, hint && `${id}h`].filter(Boolean).join(' ') || undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => { clear(); onChange?.(e) },
  }
  return (
    <div className={`min-w-0 ${className}`}>
      <Label htmlFor={id} className="mb-1.5">{label}{optional && <span className="font-normal text-soft">{tx('opcional', 'optional')}</span>}</Label>
      {lines ? <Textarea rows={lines} {...(props as unknown as ComponentProps<'textarea'>)} /> : <Input {...props} />}
      <Wrong id={`${id}w`}>{wrong}</Wrong>
      {hint && <p id={`${id}h`} className="mt-1.5 text-sm text-soft first-letter:uppercase">{hint}</p>}
    </div>
  )
}
/** Money, a percent or a count. It is a text field: the wheel over a number field changes its value without a word, and that field refuses "1,200". `onValue` gets plain digits, or what was typed while it is not an amount, and then the form stops. */
export function Amount({ value, onValue, min = 0, max, places = 2, ...rest }: Omit<FieldProps, 'value' | 'onChange' | 'type' | 'min' | 'max' | 'wrong' | 'lines'> & { value: string; onValue: (v: string) => void; min?: number; max: number; places?: number }) {
  const { tx } = useLang()
  const [typed, setTyped] = useState(value)
  const read = readAmount(typed, max), now = read ?? typed
  // The form can put another value here. "12." and "12" are the same one.
  const text = (now === '') === (value === '') && Object.is(Number(now), Number(value)) ? typed : value
  const n = (x: number) => new Intl.NumberFormat('en-US', { minimumFractionDigits: Number.isInteger(x) ? 0 : places }).format(x)
  const amount = readAmount(text, max)
  const wrong = amount === null ? (places ? tx('Escribe solo el número, como 85.50.', 'Enter only the number, like 85.50.') : tx('Escribe un número entero.', 'Enter a whole number.'))
    : amount === '' ? false
    : Number(amount) < min ? tx(`Tiene que ser ${n(min)} o más.`, `It must be ${n(min)} or more.`)
    : Number(amount) > max ? tx(`Tiene que ser ${n(max)} o menos.`, `It must be ${n(max)} or less.`)
    : placesOf(amount) > places && (places ? tx(`Usa hasta ${places} decimales.`, `Use up to ${places} decimals.`) : tx('Escribe un número entero.', 'Enter a whole number.'))
  return <Field {...rest} inputMode={places ? 'decimal' : 'numeric'} autoComplete="off" value={text} wrong={wrong} onChange={(e) => { setTyped(e.target.value); onValue(readAmount(e.target.value, max) ?? e.target.value) }} onBlur={() => { if (amount !== null) setTyped(amount) }} />
}
/** The phone's own list, which is the easiest one to use with a thumb. */
export function Select({ label, missing, className = '', children, onChange, ...rest }: { label: string; missing?: string } & ComponentProps<'select'>) {
  const id = useId()
  const { wrong, clear, onInvalid } = useWrong(missing)
  return (
    <div className={`min-w-0 ${className}`}>
      <Label htmlFor={id} className="mb-1.5">{label}</Label>
      <span className="relative block"><select id={id} {...rest} onInvalid={onInvalid} onChange={(e) => { clear(); onChange?.(e) }} aria-invalid={wrong ? true : undefined} aria-describedby={wrong ? `${id}w` : undefined} className="h-10 w-full appearance-none truncate rounded-md border border-input bg-white pr-9 pl-3 text-base aria-invalid:border-destructive md:h-9 md:text-sm">{children}</select><CaretUpDownIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-soft" /></span>
      <Wrong id={`${id}w`}>{wrong}</Wrong>
    </div>
  )
}
export const Tick = ({ checked, onChange, disabled, children }: { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; children: ReactNode }) => (
  <label className="flex min-h-9 items-start gap-3 py-2 pointer-coarse:min-h-11 pointer-coarse:py-3"><Checkbox checked={checked} disabled={disabled} onCheckedChange={(on) => onChange(on === true)} className="mt-px" /><span className="min-w-0 text-sm">{children}</span></label>
)

/** One choice among a few, all of them in view: one tap. None is chosen for the person, and `missing` says so when they go on without one. */
export function Choices<T extends string>({ label, items, value, onChange, missing, className = 'grid-cols-[repeat(auto-fit,minmax(min(100%,8.25rem),1fr))]' }: { label: string; items: { id: T; name: string; about?: string }[]; value: T | ''; onChange: (v: T) => void; missing?: string; className?: string }) {
  const id = useId()
  const { wrong, clear, onInvalid } = useWrong(missing)
  return (
    <fieldset aria-describedby={wrong ? `${id}w` : undefined}>
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className={`grid gap-2 ${className}`}>
        {items.map((i) => <label key={i.id} className="flex items-start gap-2.5 rounded-md border border-input px-3 py-2.5 has-checked:border-brand has-checked:bg-brand-wash has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"><input type="radio" name={id} required checked={value === i.id} onInvalid={onInvalid} onChange={() => { clear(); onChange(i.id) }} className="mt-1 shrink-0 accent-brand outline-none" /><span className="min-w-0"><span className="block text-sm font-medium">{i.name}</span>{i.about && <span className="block text-xs text-soft">{i.about}</span>}</span></label>)}
      </div>
      <Wrong id={`${id}w`}>{wrong}</Wrong>
    </fieldset>
  )
}

/** Several people. Only active ones can be added, and whoever was already chosen stays visible. `about` is a line under each name, always there so no name moves. */
export function People({ label, from, value, onChange, required, missing, about }: { about?: (id: string) => ReactNode; label: string; from: { id: string; name: string }[]; value: string[]; onChange: (ids: string[]) => void; required?: boolean; missing?: string }) {
  const id = useId()
  const { wrong, clear, onInvalid } = useWrong(missing)
  return (
    <fieldset className="relative" aria-describedby={wrong ? `${id}w` : undefined}>
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      {/* Nobody chosen stops the form like any other empty field. */}
      {required && <input aria-hidden="true" tabIndex={-1} required value={value.join()} onChange={() => {}} onInvalid={onInvalid} className="sr-only" />}
      {/* Above the names, where the focus goes. A long list would hide it below. */}
      <Wrong id={`${id}w`}>{wrong}</Wrong>
      <div className="grid gap-x-6 sm:grid-cols-2">
        {from.map((p) => <Tick key={p.id} checked={value.includes(p.id)} onChange={(on) => { clear(); onChange(on ? [...value, p.id] : value.filter((x) => x !== p.id)) }}><span className="flex items-center gap-2"><Face id={p.id} className="size-5" />{p.name}</span>{about?.(p.id)}</Tick>)}
      </div>
    </fieldset>
  )
}

/** One choice among a few, as a row of words. */
export function Tabs<T extends string>({ label, items, value, onChange }: { label: string; items: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  const name = useId()
  return (
    <fieldset className="flex gap-x-5 overflow-x-auto [scrollbar-width:none] max-[19rem]:flex-wrap">
      <legend className="sr-only">{label}</legend>
      {items.map((i) => (
        <label key={i.value} className="relative flex min-h-10 shrink-0 items-center gap-1.5 text-sm font-medium text-soft has-checked:text-ink has-checked:after:absolute has-checked:after:inset-x-0 has-checked:after:bottom-0 has-checked:after:border-b-2 has-checked:after:border-brand has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-brand hover:text-ink pointer-coarse:min-h-11"><input type="radio" name={name} className="sr-only" checked={i.value === value} onChange={() => onChange(i.value)} />{i.label}{i.count !== undefined && <span className="font-normal text-soft tabular-nums">{i.count}</span>}</label>
      ))}
    </fieldset>
  )
}

/** Saves on their way. A sheet stays until it knows if its words were saved. */
let saving = 0

/** The sheet that a shell shows now. `written`: somebody put something in it that is not saved. */
interface Inside { frame: boolean; close: () => void; leave: () => void; written: boolean }
const InShell = createContext<Inside | null>(null)

/** The X, Escape and Back leave the same way. With something written, they ask first. While it saves, they wait. */
function Shell({ frame = false, children }: { frame?: boolean; children: ReactNode }) {
  const { tx } = useLang()
  const [asking, setAsking] = useState(false)
  const [inside] = useState<Inside>(() => ({ frame, written: false, close: () => {}, leave: () => (saving ? undefined : inside.written ? setAsking(true) : inside.close()) }))
  // A message from before would cover the buttons of this one.
  useEffect(() => void toast.dismiss(), [])
  return (
    <>
      <OnBack leave={inside.leave} stays={() => inside.written || saving > 0} />
      <Dialog open onOpenChange={(open) => { if (!open) inside.leave() }}>
        <DialogContent showCloseButton={false} aria-describedby={undefined} onInteractOutside={(e) => e.preventDefault()} className="top-auto bottom-0 max-w-none translate-y-0 gap-0 rounded-t-xl rounded-b-none border-transparent p-0 shadow-lift sm:top-1/2 sm:bottom-auto sm:max-w-xl sm:-translate-y-1/2 sm:rounded-xl"><InShell value={inside}>{children}</InShell></DialogContent>
      </Dialog>
      {asking && <Over><Sheet title={tx('¿Salir sin guardar?', 'Leave without saving?')} onClose={() => setAsking(false)} footer={<><Button onClick={() => setAsking(false)}>{tx('Seguir editando', 'Keep editing')}</Button><Button look="danger" onClick={() => inside.close()}>{tx('Salir sin guardar', 'Leave without saving')}</Button></>}>
        <p>{tx('Se pierde lo que no se guardó.', 'You’ll lose what isn’t saved.')}</p>
      </Sheet></Over>}
    </>
  )
}
/** Shows one sheet after another in the same place, such as a draft and then its finished paper. */
export const Frame = ({ children }: { children: ReactNode }) => <Shell frame>{children}</Shell>
/** A sheet over the one of a frame, such as a question. The one below keeps what was written. */
export const Over = ({ children }: { children: ReactNode }) => <InShell value={null}>{children}</InShell>

type SheetProps = { title: string; onClose: () => void; children: ReactNode; footer: ReactNode; note?: ReactNode; /** Something changed without typing in it. */ written?: boolean; onSubmit?: () => void }
/** A form over the page. On a phone it rises from the bottom, near the thumb. `note` is what to know before the main button. */
export const Sheet = (props: SheetProps) => (useContext(InShell)?.frame ? <Form {...props} /> : <Shell><Form {...props} /></Shell>)
function Form({ title, onClose, children, footer, note, written, onSubmit }: SheetProps) {
  const { tx } = useLang()
  const inside = useContext(InShell)!
  useEffect(() => { inside.close = onClose })
  // The next one in the same frame starts with nothing written.
  useEffect(() => { inside.written = false }, [inside])
  useEffect(() => { if (written) inside.written = true }, [inside, written])
  return (
    <form className="flex max-h-[92dvh] min-w-0 flex-col overflow-y-auto" onChange={() => { inside.written = true }} onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); onSubmit?.() }}>
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line py-2.5 pr-3 pl-5">
        <DialogTitle className="text-base leading-6">{title}</DialogTitle>
        <Button look="quiet" icon="close" aria-label={tx('Cerrar', 'Close')} onClick={() => inside.leave()} />
      </header>
      {/* With large text the buttons take several rows. The fields keep some room, and then the whole form scrolls. */}
      <div className="min-h-24 grow space-y-5 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
      <footer className="flex shrink-0 *:max-w-full *:[button]:h-auto *:[button]:min-h-9 *:[button]:whitespace-normal pointer-coarse:*:[button]:min-h-11 flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{note && <p className="w-full pb-1 text-sm">{note}</p>}{footer}</footer>
    </form>
  )
}
/** For a button that is not the one that Enter presses. Shows what is missing, and says if the form can go on. */
export const complete = (e: MouseEvent<HTMLButtonElement>) => e.currentTarget.form!.reportValidity()

/** Each failure brings its words into view, also when the same one happens again. */
function Trouble({ failure }: { failure: { why: Failure } }) {
  const { problem } = useLabels()
  const at = useRef<HTMLParagraphElement>(null)
  useEffect(() => void at.current?.scrollIntoView({ block: 'nearest' }), [failure])
  return <p ref={at} role="alert" className="scroll-my-5 text-sm font-medium text-bad">{problem[failure.why]}</p>
}
/** Sends actions one after the other and keeps the first problem in view. */
export function useSave() {
  const { send } = useStore()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<{ why: Failure } | null>(null)
  const save = async (...actions: (Action | (() => Promise<Failure | null>))[]) => {
    if (busy) return false
    setBusy(true)
    saving++
    let found: Failure | null = null
    try { for (const a of actions) { found = await (typeof a === 'function' ? a() : send(a)); if (found) break } } catch (e) {
      // Something of ours broke. The words stay, and the button works again.
      console.error(e)
      found = 'offline'
    } finally { saving-- }
    setFailure(found && { why: found })
    setBusy(false)
    return !found
  }
  return { save, busy, trouble: failure && <Trouble failure={failure} /> }
}

/** For `from`: what a form showed, and each thing that it sends. An answer can get lost, so what is saved now may be something from here. */
export function useSeen<T>(first?: T) {
  const [all] = useState<T[]>(() => (first === undefined ? [] : [first]))
  return (next: T) => { if (!all.some((x) => JSON.stringify(x) === JSON.stringify(next))) all.push(next); return all }
}

/** Asks before something that cannot be undone with one tap. */
export function Ask({ title, children, yes, action, onClose, onDone }: { title: string; children: ReactNode; yes: string; action: Action; onClose: () => void; onDone?: () => void }) {
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  return (
    <Sheet title={title} onClose={onClose} onSubmit={async () => { if (await save(action)) { onClose(); onDone?.() } }} footer={<><Button onClick={() => { if (!busy) onClose() }}>{tx('Volver', 'Go back')}</Button><Button look="danger" type="submit" busy={busy}>{yes}</Button></>}>
      <p>{children}</p>{trouble}
    </Sheet>
  )
}

/** A part of a sheet that appears after a button. It takes the focus, so it is seen and read at once. */
export function Opened({ title, children }: { title: string; children: ReactNode }) {
  const at = useRef<HTMLElement>(null)
  // A moment later, so the sheet first notes what opened it.
  useEffect(() => { const next = requestAnimationFrame(() => at.current?.focus()); return () => cancelAnimationFrame(next) }, [])
  return <section ref={at} tabIndex={-1} aria-label={title} className="space-y-5 outline-none"><h3 className="border-b border-line pb-2 font-semibold">{title}</h3>{children}</section>
}

/** Facts in pairs, the name small over its answer. */
export const Facts = ({ children }: { children: ReactNode }) => <dl className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-lg bg-muted px-4 py-3.5">{children}</dl>
export const Fact = ({ label, children }: { label: string; children: ReactNode }) => <div className="min-w-0"><dt className="text-xs text-soft">{label}</dt><dd className="mt-0.5 font-medium tabular-nums">{children}</dd></div>
