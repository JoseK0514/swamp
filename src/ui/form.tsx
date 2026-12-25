import { CaretUpDownIcon, CircleNotchIcon } from '@phosphor-icons/react'
import { useEffect, useId, useRef, useState, type ComponentProps, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { Button as Base } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { placesOf, readAmount } from '../domain/amount'
import { useLang } from '../lang'
import { Icon, type IconName } from './Icon'

// Buttons, fields and choices that know nothing about the store or who is looking. The customer's page uses them too.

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
export function useWrong(missing?: string) {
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
export const Wrong = ({ id, children }: { id: string; children: string | null }) => children && <p id={id} className="mt-1.5 text-sm font-medium text-bad">{children}</p>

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
/** One choice among a few, all of them in view: one tap. None is chosen for the person, and `missing` says so when they go on without one, unless it is `optional`. */
export function Choices<T extends string>({ label, items, value, onChange, missing, optional, className = 'grid-cols-[repeat(auto-fit,minmax(min(100%,8.25rem),1fr))]' }: { label: string; items: { id: T; name: string; about?: string }[]; value: T | ''; onChange: (v: T) => void; missing?: string; optional?: boolean; className?: string }) {
  const id = useId()
  const { wrong, clear, onInvalid } = useWrong(missing)
  return (
    <fieldset aria-describedby={wrong ? `${id}w` : undefined}>
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className={`grid gap-2 ${className}`}>
        {items.map((i) => <label key={i.id} className="flex items-start gap-2.5 rounded-md border border-input px-3 py-2.5 has-checked:border-brand has-checked:bg-brand-wash has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"><input type="radio" name={id} required={!optional} checked={value === i.id} onInvalid={onInvalid} onChange={() => { clear(); onChange(i.id) }} className="mt-1 shrink-0 accent-brand outline-none" /><span className="min-w-0"><span className="block text-sm font-medium">{i.name}</span>{i.about && <span className="block text-xs text-soft">{i.about}</span>}</span></label>)}
      </div>
      <Wrong id={`${id}w`}>{wrong}</Wrong>
    </fieldset>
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
export const Facts = ({ children }: { children: ReactNode }) => <dl className="grid grid-cols-2 max-[19rem]:grid-cols-1 gap-x-6 gap-y-4 rounded-lg bg-muted px-4 py-3.5">{children}</dl>
export const Fact = ({ label, children }: { label: string; children: ReactNode }) => <div className="min-w-0"><dt className="text-xs text-soft">{label}</dt><dd className="mt-0.5 font-medium tabular-nums">{children}</dd></div>
