import { CaretRightIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { changes, MAX, type PersonFields, type SettingsFields } from '../domain/actions'
import { DEFAULTS, ZONES, type Person, type Zone } from '../domain/types'
import { useLabels } from '../labels'
import { phoneOf } from '../phone'
import { useLang } from '../lang'
import { newId, useStore } from '../store'
import { Bar, Face, Mail, Part, Rows, useSay } from '../ui/bits'
import { bring, Done, Grow, settled, useSettle } from '../ui/flow'
import { Amount, Ask, Button, Choices, Fact, Facts, Field, Over, Select, Sheet, Tick, useChanges, useSave } from '../ui/kit'
import { asSaved } from '../ui/typed'

export function PersonSheet({ person, onClose }: { person?: Person; onClose: () => void }) {
  const { view } = useStore()
  const me = person?.id === view.me.id
  const { tx } = useLang()
  const { roleAbout, problem } = useLabels()
  const { save, busy, trouble } = useSave()
  const say = useSay()
  const [id] = useState(person?.id ?? newId()), [ends, setEnds] = useState(false)
  const [p, set] = useState<PersonFields>({ name: person?.name ?? '', email: person?.email ?? '', role: person?.role ?? 'crew', active: person?.active ?? true })
  const changed = useChanges<PersonFields>(person && { name: person.name, email: person.email, role: person.role, active: person.active })
  const first = p.name.trim().split(' ')[0]
  const submit = async () => {
    const send = changed({ ...p, name: p.name.trim(), email: p.email?.trim() || null })
    if (!send) return onClose()
    if (!await save({ do: 'savePerson', id, person: send.set, from: send.from })) return
    onClose()
    say(!person || person.role === p.role ? tx(`${first}: guardado`, `${first}: saved`) : { owner: tx(`${first} ahora ve todo, como dueño`, `${first} is now an owner`), manager: tx(`${first} ahora está a cargo de los trabajos`, `${first} is now a manager`), crew: tx(`${first} ahora ve solo sus trabajos`, `${first} is now crew`) }[p.role])
  }
  return (
    <Sheet title={person ? person.name : tx('Nueva persona', 'New person')} onClose={onClose} onSubmit={submit} footer={<Button look="main" type="submit" busy={busy}>{tx('Guardar', 'Save')}</Button>}>
      <Field label={tx('Nombre', 'Name')} required maxLength={80} value={p.name} onChange={(e) => set({ ...p, name: e.target.value })} />
      {me ? <>
        <Facts><Fact label={tx('Correo', 'Email')}><Mail of={p.email ?? ''} /></Fact><Fact label={tx('Qué puede ver', 'What they can see')}>{roleAbout[p.role]}</Fact></Facts>
        <p className="text-sm text-soft">{problem.ownAccess}{!view.owner!.people.some((x) => x.id !== person.id && x.role === 'owner' && x.active && x.email) && tx(' Primero añade a otro dueño.', ' Add another owner first.')}</p>
      </> : <>
      <Field label={tx('Correo', 'Email')} type="email" optional value={p.email ?? ''} onChange={(e) => set({ ...p, email: e.target.value })} hint={tx('Con este correo entra al programa. Sin correo, solo aparece en las listas.', 'They sign in with this email. Without one, they only appear in the lists.')} />
      <Choices label={tx('Qué puede ver', 'What they can see')} className="grid-cols-1" value={p.role} onChange={(role) => set({ ...p, role })} items={(['crew', 'manager', 'owner'] as const).map((id) => ({ id, name: roleAbout[id] }))} />
      <Tick checked={p.active} onChange={(active) => set({ ...p, active })}>{tx('Trabaja aquí. Sin esta marca, no puede entrar.', 'Works here. Without this mark, they can’t sign in.')}</Tick>
      {person?.active && person.email && <Button look="quiet" size="sm" className="-ml-2" onClick={() => setEnds(true)}>{tx('Cerrar la sesión de sus teléfonos', 'Sign out their phones')}</Button>}
      </>}
      {trouble}
      {ends && <Over><Ask title={tx('Cerrar la sesión de sus teléfonos', 'Sign out their phones')} yes={tx('Cerrar la sesión', 'Sign out')} action={{ do: 'signOutPhones', id }} onClose={() => setEnds(false)} onDone={() => say(tx(`${person!.name.split(' ')[0]}: sesión cerrada en todos sus teléfonos`, `${person!.name.split(' ')[0]}: signed out on all phones`))}>
        {tx(`${person!.name.split(' ')[0]} va a necesitar un enlace nuevo para entrar en cualquier teléfono o computadora.`, `${person!.name.split(' ')[0]} will need a new link to sign in on any phone or computer.`)}
      </Ask></Over>}
    </Sheet>
  )
}

/** Somebody of the company. The whole row opens them, and it says once that something changed. */
function PersonRow({ person: p, onOpen }: { person: Person; onOpen: () => void }) {
  const { tx } = useLang()
  const { roleAbout } = useLabels()
  const at = useSettle<HTMLButtonElement>(JSON.stringify(p))
  return (
    <button ref={at} type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left -outline-offset-2 max-[19rem]:flex-wrap hover:bg-muted/60" onClick={onOpen}>
      <Face id={p.id} className="size-8" /><span className="min-w-0 grow text-sm break-words max-[19rem]:order-last max-[19rem]:basis-full"><span className="block font-medium">{p.name}</span><span className="block text-soft">{p.active ? roleAbout[p.role] : tx('Ya no trabaja aquí', 'No longer here')}</span><span className="block text-soft">{p.email ? <Mail of={p.email} /> : tx('Sin correo, no puede entrar', 'No email, so they can’t sign in')}</span></span>
      <CaretRightIcon aria-hidden="true" className="ml-auto size-4 shrink-0 text-soft" />
    </button>
  )
}

type Row = keyof SettingsFields
/** The settings as somebody types them. */
type Words = Record<Row, string>
const wordsOf = (s: Partial<SettingsFields>): Words => {
  const all = { ...DEFAULTS, company: '', ...s }
  return { company: all.company, contact: all.contact, phone: all.phone, howToPay: all.howToPay, legal: all.legal, zone: all.zone, state: all.state, taxName: all.taxName, taxRate: all.taxRate?.toString() ?? '', payDays: all.payDays.toString() }
}
const fieldsOf = (w: Words): SettingsFields => ({ company: w.company.trim(), contact: w.contact.trim(), phone: phoneOf(w.phone), howToPay: w.howToPay.trim(), legal: w.legal.trim(), zone: w.zone as Zone, state: w.state.trim().toUpperCase(), taxName: w.taxName.trim(), taxRate: w.taxRate === '' ? null : Number(w.taxRate), payDays: Number(w.payDays) })

/** `typed`: only the fields that somebody touched. `shown`: what was saved in each one then. `sent` as in `changes`. */
interface Unsaved { typed: Partial<Words>; shown: Partial<Words>; sent: Partial<SettingsFields>[] }
/** What nobody saved yet, for each person and business. It waits here while they look at something else, as a comment does. */
const unsaved = new Map<string, Unsaved>()

function useSettings() {
  const { view, send } = useStore()
  const { save, busy, trouble } = useSave()
  const say = useSay()
  const mine = `${view.companyId} ${view.me.id}`, row = view.owner!.settings[0], saved = wordsOf(row ?? {})
  const [draft, setDraft] = useState<Unsaved>(() => unsaved.get(mine) ?? { typed: {}, shown: {}, sent: [] })
  const keep = (next: Unsaved) => { unsaved.set(mine, next); setDraft(next) }
  const [done, setDone] = useState(false)
  // Words from before never cover what somebody else saved since then. The ones typed now stay, and say it.
  const [here] = useState(() => new Set<Row>())
  const live = (Object.keys(draft.typed) as Row[]).filter((k) => (here.has(k) || draft.shown[k] === saved[k]) && (draft.typed[k] !== draft.shown[k] || draft.sent.some((s) => k in s)))
  const only = (from: Partial<Words>) => Object.fromEntries(live.map((k) => [k, from[k]])) as Partial<Words>
  const now: Words = { ...saved, ...only(draft.typed) }, clean = wordsOf(fieldsOf(now))
  /** Fields that somebody else saved while this person typed in them. */
  const others = live.filter((k) => row && saved[k] !== draft.shown[k] && saved[k] !== clean[k] && !draft.sent.some((s) => k in s && s[k] === row[k]))
  const write = (k: Row, words: string) => {
    keep({ typed: { ...only(draft.typed), [k]: words }, shown: { ...only(draft.shown), [k]: live.includes(k) ? draft.shown[k] : saved[k] }, sent: draft.sent })
    here.add(k)
    setDone(false)
  }
  const form = useRef<HTMLFormElement>(null), [refused, setRefused] = useState(0)
  useEffect(() => { if (done) asSaved(form.current!) }, [done])
  useEffect(() => {
    if (!refused) return
    const line = form.current!.querySelector('[data-other]'), field = line?.closest<HTMLElement>('[data-with]')
    if (!field) return say.fail('changed')
    field.querySelector<HTMLElement>('input, select, textarea')!.focus({ preventScroll: true })
    settled(() => bring(field))
  }, [refused])
  const submit = async () => {
    const out = changes(row && fieldsOf({ ...saved, ...only(draft.shown) }), draft.sent, fieldsOf(now))
    let changed = false
    // The line under a field already said what somebody else saved there, so now this person knows it.
    const ok = !out || await save(async () => { const why = await send({ do: 'saveSettings', ...out.set, from: [...out.from, ...(others.length ? [Object.fromEntries(others.map((k) => [k, row[k]]))] : [])] }); changed = why === 'changed'; return changed ? null : why })
    if (changed) return setRefused((n) => n + 1)
    if (!ok) return
    // What was typed while it was being saved is still to be saved.
    const last = unsaved.get(mine) ?? draft, more = (Object.keys(last.typed) as Row[]).filter((k) => here.has(k) && last.typed[k] !== now[k])
    keep({ typed: Object.fromEntries(more.map((k) => [k, last.typed[k]])), shown: Object.fromEntries(more.map((k) => [k, clean[k]])), sent: [] })
    setDone(!more.length)
  }
  return { form, now, saved, others, write, submit, busy, trouble, done, waits: live.some((k) => clean[k] !== saved[k]) }
}

/** Everything of the company in lists, for its accountant or to keep. The browser downloads it from a normal link. */
function YourData() {
  const { today, takeData } = useStore()
  const { lang, tx } = useLang()
  const { save, busy, trouble } = useSave()
  const now = today.slice(0, 4), last = String(Number(now) - 1)
  const [year, setYear] = useState(now), [ready, setReady] = useState<{ url: string; name: string } | null>(null)
  const prepare = () => save(async () => {
    const r = await takeData(year === 'all' ? null : year, lang)
    if (typeof r === 'string') return r
    setReady(r)
    // The same as a tap on the link that shows below. The page stays where it is.
    Object.assign(document.createElement('a'), { href: r.url, download: r.name }).click()
    return null
  })
  return (
    <Part title={tx('Tus datos', 'Your data')}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void prepare() }}>
        <p className="text-sm text-soft">{tx('Un archivo zip con listas que abren en Excel: clientes, trabajos, estimados, facturas, impuesto, y pagos y devoluciones. Un año trae solo lo que tiene su fecha en él.', 'One zip file with lists that open in Excel: customers, jobs, estimates, invoices, tax, and payments and refunds. A year has only what is dated in it.')}</p>
        <Choices label={tx('Qué fechas', 'Which dates')} value={year} onChange={(y) => { setYear(y); setReady(null) }} items={[{ id: now, name: tx(`Este año, ${now}`, `This year, ${now}`) }, { id: last, name: tx(`El año pasado, ${last}`, `Last year, ${last}`) }, { id: 'all', name: tx('Todo', 'Everything') }]} />
        <Button type="submit" busy={busy}>{tx('Descargar', 'Download')}</Button>
        <Grow show role="status" className="text-sm">{ready && !busy && <p className="flex items-start gap-1.5"><Done className="mt-0.5" /><span className="min-w-0 wrap-anywhere">{tx('Listo. Busca este archivo en tus descargas:', 'Ready. Look for this file in your downloads:')} <a href={ready.url} download={ready.name} className="font-medium text-brand underline underline-offset-2">{ready.name}</a></span></p>}</Grow>
        {trouble}
      </form>
    </Part>
  )
}

export function Settings() {
  const { view, room } = useStore()
  const { tx } = useLang()
  const { words } = useLabels()
  const [person, setPerson] = useState<Person | 'new' | null>(null)
  const owner = view.owner!
  const { form, now, saved, others, write, submit, busy, trouble, done, waits } = useSettings()
  const crew = useRef<HTMLDivElement>(null)
  const zones: Record<Zone, string> = { 'America/New_York': tx('Este (Nueva York)', 'Eastern (New York)'), 'America/Chicago': tx('Central (Chicago)', 'Central (Chicago)'), 'America/Denver': tx('Montaña (Denver)', 'Mountain (Denver)'), 'America/Phoenix': 'Arizona (Phoenix)', 'America/Los_Angeles': tx('Pacífico (Los Ángeles)', 'Pacific (Los Angeles)'), 'America/Anchorage': 'Alaska (Anchorage)', 'Pacific/Honolulu': tx('Hawái (Honolulu)', 'Hawaii (Honolulu)'), 'America/Puerto_Rico': 'Puerto Rico' }
  const text = (k: Row) => ({ value: now[k], onChange: (e: { target: { value: string } }) => write(k, e.target.value) }), number = (k: Row) => ({ value: now[k], onValue: (v: string) => write(k, v) })
  // Below everything, until somebody has to do something about it.
  const space = room && words.roomWords(room), kept = space && <Part title={tx('Fotos y archivos', 'Photos and files')}><p className="text-sm"><span className="tabular-nums">{space.used}</span>{space.what && <> {space.what}</>}</p></Part>
  /** A field, and under it what somebody else saved there meanwhile. */
  const field = (k: Row, input: ReactNode, className?: string) => {
    const theirs = k === 'zone' ? zones[saved.zone as Zone] : saved[k]
    return <div data-with className={className}>{input}<Grow role="alert" className="pt-1.5">{others.includes(k) && <p data-other className="text-sm font-medium break-words whitespace-pre-line">{theirs ? tx(`Otra persona lo cambió a “${theirs}”. Si guardas, queda lo tuyo.`, `Somebody else changed it to “${theirs}”. If you save, yours is kept.`) : tx('Otra persona lo borró. Si guardas, queda lo tuyo.', 'Somebody else cleared it. If you save, yours is kept.')}</p>}</Grow></div>
  }
  return (
    <>
      <Bar title={<h1>{tx('Ajustes', 'Settings')}</h1>}><Button look="quiet" onClick={() => { crew.current?.querySelector('button')?.focus({ preventScroll: true }); bring(crew.current!) }}>{tx('Ir al equipo', 'Go to crew')}</Button></Bar>
      <div className="max-w-3xl space-y-10 px-4 py-6 md:px-6">
        {space?.what && kept}
        <Part title={tx('Tu negocio', 'Your business')}>
          <form ref={form} className="space-y-5" onSubmit={(e) => { e.preventDefault(); void submit() }}>
            {field('company', <Field label={tx('Nombre', 'Name')} required maxLength={80} {...text('company')} />)}
            {field('contact', <Field label={tx('Dirección y correo en los papeles', 'Address and email on papers')} optional lines={3} maxLength={300} {...text('contact')} />)}
            {field('phone', <Field label={tx('Teléfono en los papeles', 'Phone on papers')} type="tel" optional maxLength={MAX.phone} {...text('phone')} hint={tx('Tus clientes lo ven y pueden llamar con un toque.', 'Your customers see it and can call with one tap.')} />)}
            {field('howToPay', <Field label={tx('Cómo pagarte', 'How to pay you')} optional lines={3} maxLength={MAX.howToPay} {...text('howToPay')} hint={tx('Sale en tus facturas y en su enlace.', 'It shows on your invoices and their link.')} />)}
            {field('legal', <Field label={tx('Texto legal o licencia', 'License or legal text')} optional lines={3} maxLength={MAX.legal} {...text('legal')} hint={tx('Sale en todos tus papeles, tal como lo escribes.', 'It prints on all your papers, as you write it.')} />)}
            <div className="flex flex-wrap gap-x-3 gap-y-5">
              {field('zone', <Select label={tx('Zona horaria', 'Time zone')} {...text('zone')}>{ZONES.map((z) => <option key={z} value={z}>{zones[z]}</option>)}</Select>, 'min-w-0 flex-[1000_1_10rem]')}
              {field('state', <Field label={tx('Estado', 'State')} maxLength={2} pattern="[A-Za-z]{2}" title={tx('Dos letras, como TX', 'Two letters, like TX')} {...text('state')} />, 'min-w-0 flex-[1_1_5.5rem]')}
            </div>
            <div className="grid gap-5 sm:grid-cols-3">
              {field('taxName', <Field label={tx('Nombre del impuesto', 'Tax name')} required maxLength={40} {...text('taxName')} />, 'min-w-0')}
              {field('taxRate', <Amount label={tx('Porcentaje del impuesto', 'Tax rate, %')} max={100} places={3} {...number('taxRate')} hint={tx('Vacío si no cobras.', 'Leave empty for none.')} />, 'min-w-0')}
              {field('payDays', <Amount label={tx('Días para pagar', 'Days to pay')} required max={365} places={0} {...number('payDays')} />, 'min-w-0')}
            </div>
            <p className="text-sm text-soft">{tx('Los papeles terminados no cambian.', 'Finished papers don’t change.')}</p>
            <div className="flex flex-wrap items-center gap-3"><Button look="main" type="submit" busy={busy}>{tx('Guardar', 'Save')}</Button><span role="status" className="text-sm text-soft">{done ? <span key="saved" className="arrive flex items-center gap-1.5"><Done />{tx('Guardado', 'Saved')}</span> : waits && !busy && <span key="waits" className="arrive">{tx('Sin guardar', 'Not saved yet')}</span>}</span></div>
            {trouble}
          </form>
        </Part>
        <div ref={crew}><Part title={tx('Equipo', 'Crew')} action={<Button look="quiet" size="sm" icon="plus" onClick={() => setPerson('new')}>{tx('Añadir persona', 'Add person')}</Button>}>
          <Rows>{owner.people.map((p) => <PersonRow key={p.id} person={p} onOpen={() => setPerson(p)} />)}</Rows>
        </Part></div>
        {!space?.what && kept}
        <YourData />
      </div>
      {person && <PersonSheet person={person === 'new' ? undefined : person} onClose={() => setPerson(null)} />}
    </>
  )
}
