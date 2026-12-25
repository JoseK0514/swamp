import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { ToastRoom, useFloor } from '@/components/ui/sonner'
import { changes, type Action } from '../domain/actions'
import { useLabels, type Failure } from '../labels'
import { useLang } from '../lang'
import { cn } from '../lib/utils'
import { useStore } from '../store'
import { Face } from './bits'
import { OnBack } from './back'
import { from, Grow } from './flow'
import { Button, useWrong, Wrong } from './form'
import { opened } from './typed'

export { Amount, Button, Choices, Fact, Facts, Field, Opened, Select } from './form'

export const Tick = ({ checked, onChange, disabled, children }: { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; children: ReactNode }) => (
  <label className="flex min-h-9 items-start gap-3 py-2 pointer-coarse:min-h-11 pointer-coarse:py-3"><Checkbox checked={checked} disabled={disabled} onCheckedChange={(on) => onChange(on === true)} className="mt-px" /><span className="min-w-0 text-sm">{children}</span></label>
)

/** Several people. Only active ones can be added, and whoever was already chosen stays visible. `about` is a line under each name, always there so no name moves. */
export function People({ label, from, value, onChange, required, missing, about }: { about?: (id: string) => ReactNode; label: string; from: { id: string; name: string }[]; value: string[]; onChange: (ids: string[]) => void; required?: boolean; missing?: string }) {
  const id = useId()
  const { wrong, clear, onInvalid } = useWrong(missing)
  return (
    <fieldset className="relative scroll-my-4" aria-describedby={wrong ? `${id}w` : undefined}>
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
        <label key={i.value} className="relative flex min-h-10 shrink-0 items-center gap-1.5 text-sm font-medium text-soft transition-colors after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-brand after:opacity-0 after:transition-opacity has-checked:text-ink has-checked:after:opacity-100 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-brand hover:text-ink pointer-coarse:min-h-11"><input type="radio" name={name} className="sr-only" checked={i.value === value} onChange={() => onChange(i.value)} />{i.label}{i.count !== undefined && <span className="font-normal text-soft tabular-nums">{i.count}</span>}</label>
      ))}
    </fieldset>
  )
}

/** Saves on their way. A sheet stays until it knows if its words were saved. */
let saving = 0

/** The sheet that a shell shows now. `written`: somebody put something in it that is not saved. */
interface Inside { frame: boolean; close: () => void; leave: () => void; written: boolean; /** How tall it was. */ height?: number }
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
        <DialogContent data-sheet showCloseButton={false} aria-describedby={undefined} onInteractOutside={(e) => e.preventDefault()} className="top-auto bottom-0 max-w-none translate-y-0 gap-0 rounded-t-xl rounded-b-none border-transparent p-0 shadow-lift sm:top-1/2 sm:bottom-auto sm:max-w-xl sm:-translate-y-1/2 sm:rounded-xl"><InShell value={inside}>{children}</InShell></DialogContent>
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

type SheetProps = { title: ReactNode; onClose: () => void; children: ReactNode; footer: ReactNode; note?: ReactNode; /** Something changed without typing in it. */ written?: boolean; onSubmit?: () => void }
/** A form over the page. On a phone it rises from the bottom, near the thumb. `note` is what to know before the main button. */
export const Sheet = (props: SheetProps) => (useContext(InShell)?.frame ? <Form {...props} /> : <Shell><Form {...props} /></Shell>)
function Form({ title, onClose, children, footer, note, written, onSubmit }: SheetProps) {
  const { tx } = useLang()
  const inside = useContext(InShell)!
  useEffect(() => { inside.close = onClose })
  // The next one in the same frame starts with nothing written.
  useEffect(() => { inside.written = false }, [inside])
  const whole = useRef<HTMLFormElement>(null), buttons = useRef<HTMLElement>(null), body = useRef<HTMLDivElement>(null)
  useFloor(buttons)
  // It takes the place of the one before in the same frame, which can be shorter or longer.
  const [second] = useState(() => inside.height !== undefined)
  useLayoutEffect(() => {
    const el = whole.current!, part = body.current!
    // The buttons can take another height too, and the edge of the sheet still starts where it was.
    if (inside.height !== undefined) from(part, inside.height - el.offsetHeight + part.offsetHeight)
    const seen = new ResizeObserver(() => { inside.height = el.offsetHeight })
    seen.observe(el)
    return () => seen.disconnect()
  }, [inside])
  useEffect(() => { if (written) inside.written = true }, [inside, written])
  useEffect(() => opened(whole.current!), [])
  return (
    <form ref={whole} className="flex max-h-[92dvh] min-w-0 flex-col overflow-y-auto rounded-[inherit]" onChange={() => { inside.written = true }} onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); onSubmit?.() }}>
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line py-2.5 pr-3 pl-5">
        <DialogTitle className="min-w-0 text-base leading-6 wrap-anywhere">{title}</DialogTitle>
        <Button look="quiet" icon="close" className="shrink-0" aria-label={tx('Cerrar', 'Close')} onClick={() => inside.leave()} />
      </header>
      {/* With large text the buttons take several rows. The fields keep some room, and then the whole form scrolls. */}
      <div ref={body} className={cn('min-h-24 grow overflow-y-auto overscroll-contain px-5 py-5', second && 'arrive')}>
        {/* Not in the box that scrolls: it would count the gap over a closed part as more to scroll. */}
        <div className="space-y-5">{children}</div>
        {note && <div className="space-y-2 pt-5 text-sm min-[19rem]:hidden">{note}</div>}
      </div>
      <ToastRoom />
      <footer ref={buttons} className="sticky bottom-0 shrink-0 border-t border-line bg-white px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="max-[19rem]:hidden"><Grow className="pb-3">{note && <div className="space-y-2 text-sm">{note}</div>}</Grow></div>
        <div className="flex flex-wrap items-center justify-end gap-2 *:max-w-full *:[button]:h-auto *:[button]:min-h-9 *:[button]:whitespace-normal pointer-coarse:*:[button]:min-h-11">{footer}</div>
      </footer>
    </form>
  )
}
/** For a button that is not the one that Enter presses. Shows what is missing, and says if the form can go on. */
export const complete = (e: MouseEvent<HTMLButtonElement>) => e.currentTarget.form!.reportValidity()

/** Each failure brings its words into view, also when the same one happens again. While it tries again, they keep their room and nobody reads them: the sheet does not leave with a problem that is over. */
function Trouble({ failure, busy }: { failure: { why: Failure } | null; busy: boolean }) {
  const { problem } = useLabels()
  const at = useRef<HTMLParagraphElement>(null)
  useEffect(() => void at.current?.scrollIntoView({ block: 'nearest' }), [failure])
  return <Grow show>{failure && <p ref={at} role="alert" aria-hidden={busy || undefined} className={cn('scroll-my-5 text-sm font-medium text-bad transition-opacity duration-quick', busy && 'opacity-0')}>{problem[failure.why]}</p>}</Grow>
}
/** Sends actions one after the other and keeps the first problem in view. */
export function useSave() {
  const { send, ended } = useStore()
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
  return { save, busy, /** The form says something else now. */ clear: () => setFailure(null), /* Once they signed in again, that is over. */ trouble: <Trouble failure={failure?.why === 'signed-out' && !ended ? null : failure} busy={busy} /> }
}

/** For `from`: what a form showed, and each thing that it sends. An answer can get lost, so what is saved now may be something from here. */
export function useSeen<T>(first?: T) {
  const [all] = useState<T[]>(() => (first === undefined ? [] : [first]))
  return (next: T) => { if (!all.some((x) => JSON.stringify(x) === JSON.stringify(next))) all.push(next); return all }
}

/** The same for a form with several fields: what to send, as `changes` says. `opened` is what was saved when it opened, or nothing for something new. */
export function useChanges<T extends object>(opened?: T) {
  const [first] = useState(opened), [sent] = useState<Partial<T>[]>(() => [])
  return (now: T) => changes(first, sent, now)
}

/** Asks before something that cannot be undone with one tap. `action` is one of ours, or what does it. */
export function Ask({ title, children, yes, action, onClose, onDone }: { title: string; children: ReactNode; yes: string; action: Action | (() => Promise<Failure | null>); onClose: () => void; onDone?: () => void }) {
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  return (
    <Sheet title={title} onClose={onClose} onSubmit={async () => { if (await save(action)) { onClose(); onDone?.() } }} footer={<><Button onClick={() => { if (!busy) onClose() }}>{tx('Volver', 'Go back')}</Button><Button look="danger" type="submit" busy={busy}>{yes}</Button></>}>
      <p>{children}</p>{trouble}
    </Sheet>
  )
}
