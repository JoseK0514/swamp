import { CaretRightIcon, EnvelopeSimpleIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { MAX, may, type PlaceFields } from '../domain/actions'
import type { Lang, Place, SeenPlace } from '../domain/types'
import { byNeed, isOpen } from '../domain/work'
import { current } from '../older'
import { JobSheet } from '../sheets/JobSheet'
import { useLang } from '../lang'
import { phoneOf } from '../phone'
import { newId, useStore, With } from '../store'
import { goTo } from '../ui/back'
import { Bar, Mail, MapLink, PhoneLink, Quiet, Rows, useSay } from '../ui/bits'
import { useSettle } from '../ui/flow'
import { Button, Field, Frame, Over, Select, Sheet, Tick, useChanges, useSave } from '../ui/kit'
import { TryAgain, useOlder } from '../ui/Older'
import { WaitRows } from '../ui/Waiting'
import { JobRow } from './Jobs'

export function PlaceSheet({ place, onClose, onSaved }: { place?: SeenPlace; onClose: () => void; onSaved?: (id: string) => void }) {
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const say = useSay()
  const [id] = useState(place?.id ?? newId())
  const home = useStore().view.owner?.settings[0]?.state ?? ''
  const [p, set] = useState<Omit<Place, 'id' | 'email' | 'lang'>>({ name: place?.name ?? '', town: place?.town ?? '', state: place?.state || home, zip: place?.zip ?? '', address: place?.address ?? '', contact: place?.contact ?? '', phone: place?.phone ?? '', active: place?.active ?? true })
  const field = (key: 'name' | 'town' | 'state' | 'zip' | 'address' | 'contact' | 'phone', label: string, more = {}) => <Field label={label} value={p[key]} onChange={(e) => set({ ...p, [key]: e.target.value })} {...more} />
  const [email, setEmail] = useState(place?.email ?? ''), [lang, setLang] = useState<Lang>(place?.lang ?? 'en')
  // The state comes filled in. Alone it is not an address.
  const located = [p.address, p.town, p.zip].some((x) => x.trim())
  const changed = useChanges<PlaceFields>(place && { name: place.name, town: place.town, state: place.state, zip: place.zip, address: place.address, contact: place.contact, phone: place.phone, active: place.active, email: place.email ?? null, lang: place.lang ?? 'en' })
  const submit = async () => {
    const send = changed({ name: p.name.trim(), town: p.town.trim(), state: located ? p.state.trim().toUpperCase() : '', zip: p.zip.trim(), address: p.address.trim(), contact: p.contact.trim(), phone: phoneOf(p.phone), active: p.active, email: email.trim() || null, lang })
    if (!send) return onClose()
    if (!await save({ do: 'savePlace', id, place: send.set, from: send.from })) return
    onSaved?.(id)
    onClose()
    if (!onSaved) say(tx('Cliente guardado', 'Customer saved'))
  }
  const sheet = (
    <Sheet title={place ? place.name : tx('Cliente nuevo', 'New customer')} onClose={onClose} onSubmit={submit} footer={<Button look="main" type="submit" busy={busy}>{tx('Guardar', 'Save')}</Button>}>
      {field('name', tx('Nombre del cliente o del local', 'Customer or location name'), { required: true, maxLength: 120 })}
      <p className="text-sm text-soft">{tx('Lo demás es opcional.', 'The rest is optional.')}</p>
      <div className="grid gap-5 sm:grid-cols-2">{field('contact', tx('Persona de contacto', 'Contact person'), { maxLength: 120 })}{field('phone', tx('Teléfono', 'Phone'), { type: 'tel', maxLength: 40 })}
        <Field label={tx('Correo', 'Email')} type="email" maxLength={MAX.email} value={email} onChange={(e) => setEmail(e.target.value)} />
        <Select label={tx('Idioma de sus papeles', 'Language of their papers')} value={lang} onChange={(e) => setLang(e.target.value as Lang)}><option value="es">Español</option><option value="en">English</option></Select></div>
      {field('address', tx('Dirección', 'Street address'), { maxLength: 300, autoComplete: 'off' })}
      {/* The city takes its own line when they do not fit, as with large text on a phone. */}
      <div className="flex flex-wrap gap-x-3 gap-y-5">{field('town', tx('Ciudad', 'City'), { maxLength: 80, className: 'min-w-0 flex-[1000_1_8rem]' })}<div className="flex min-w-0 flex-[1_1_11.75rem] flex-wrap gap-x-3 gap-y-5">{field('state', tx('Estado', 'State'), { className: 'min-w-0 flex-[1_1_4.5rem]', maxLength: 2, pattern: '[A-Za-z]{2}', title: tx('Dos letras, como TX', 'Two letters, like TX') })}{field('zip', 'ZIP', { className: 'min-w-0 flex-[1_1_6.5rem]', maxLength: 10, inputMode: 'numeric', pattern: '[0-9]{5}(-[0-9]{4})?', title: tx('Cinco números', 'Five digits') })}</div></div>
      {place && <Tick checked={p.active} onChange={(active) => set({ ...p, active })}>{tx('Aparece al crear trabajos', 'Show it when I create a job')}</Tick>}
      {trouble}
    </Sheet>
  )
  // From the form of a job, it goes over it.
  return onSaved ? <Over>{sheet}</Over> : sheet
}

/** How to reach a customer, and their jobs. Everybody on their jobs can open it, and whoever runs the work can change it and start another job from here. */
export function CustomerSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { view } = useStore()
  const { tx } = useLang()
  const [doing, setDoing] = useState<'edit' | 'job' | null>(null)
  const older = useOlder({ place: id }), { list, more, failure, waits } = older
  const place = view.places.find((p) => p.id === id)
  if (!place) return null
  // The open ones first, then the last ones that were finished.
  const now = current(view, view.orders).filter((o) => o.place === id), was = new Set(older.jobs), left = older.total - (list?.view.orders.length ?? 0)
  const jobs = [...now, ...was].sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || (b.closed ?? '').localeCompare(a.closed ?? '') || byNeed(a, b))
  return <Frame>{doing === 'edit' ? <PlaceSheet place={place} onClose={onClose} /> : doing === 'job' ? <JobSheet place={id} onClose={onClose} /> : (
    <Sheet title={place.name} onClose={onClose} footer={may(view.me, 'savePlace') ? <><Button onClick={() => setDoing('edit')}>{tx('Editar', 'Edit')}</Button>{may(view.me, 'addOrder') && <Button look="main" icon="plus" onClick={() => setDoing('job')}>{tx('Trabajo nuevo', 'New job')}</Button>}</> : <Button onClick={onClose}>{tx('Cerrar', 'Close')}</Button>}>
      <div className="flex flex-col items-start gap-2">
        {place.contact && <p>{place.contact}</p>}
        <PhoneLink place={place} />
        {place.email && <a href={`mailto:${place.email}`} className="inline-flex min-h-6 max-w-full items-start gap-1.5 py-0.5 text-brand hover:underline pointer-coarse:py-2.5"><EnvelopeSimpleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span className="min-w-0"><Mail of={place.email} /></span></a>}
        <MapLink place={place} />
        {!place.contact && !place.phone && !place.email && !place.address && !place.town && <p className="text-soft">{tx('Sin teléfono ni dirección.', 'No phone or address yet.')}</p>}
      </div>
      <section onClick={(e) => {
        const a = (e.target as Element).closest('a')
        if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return
        // Closing first would take the step back over the new address.
        e.preventDefault()
        onClose()
        goTo(a.hash.slice(1))
      }}>
        <h3 className="mb-2 text-sm font-medium">{tx('Trabajos', 'Jobs')} <span className="font-normal text-soft tabular-nums">{waits || failure ? '' : now.length + older.total || ''}</span></h3>
        {jobs.length ? <Rows>{jobs.map((o) => (was.has(o) ? <With key={o.id} view={list!.view}><JobRow job={o} /></With> : <JobRow key={o.id} job={o} />))}</Rows> : !waits && !failure && <p className="text-sm text-soft">{tx('Ningún trabajo todavía.', 'No jobs yet.')}</p>}
        {waits ? <div className={jobs.length ? 'pt-3' : undefined}><WaitRows says={tx('Buscando los anteriores', 'Looking for older jobs')} count={2} /></div> : failure ? <div className="pt-3"><TryAgain failure={failure} more={more} /></div> : left > 0 && <div className="pt-3"><Button onClick={more}>{tx(`Ver ${Math.min(left, 50)} más`, `Show ${Math.min(left, 50)} more`)}</Button></div>}
      </section>
    </Sheet>
  )}</Frame>
}

/** One customer. After a change, its row says so. */
function PlaceRow({ place: p, onOpen }: { place: SeenPlace; onOpen: () => void }) {
  const { tx } = useLang()
  const at = useSettle<HTMLDivElement>(JSON.stringify(p))
  return (
    <div ref={at} className="relative flex items-center gap-3 px-4 py-3 hover:bg-muted/60">
      <div className="flex min-w-0 grow flex-wrap items-center justify-between gap-x-6">
        <div className="min-w-0 text-sm"><button type="button" onClick={onOpen} className="max-w-full text-left text-[0.9375rem] font-medium wrap-anywhere outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-brand">{p.name}</button>{!p.active && <span className="text-soft"> ({tx('oculto', 'hidden')})</span>}{p.contact && <span className="block wrap-anywhere text-soft">{p.contact}</span>}</div>
        <span className="text-sm whitespace-nowrap"><PhoneLink place={p} /></span>
      </div>
      <CaretRightIcon aria-hidden="true" className="size-4 shrink-0 text-soft" />
    </div>
  )
}

export function Customers() {
  const { view } = useStore()
  const { tx } = useLang()
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const places = [...view.places].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))
  return (
    <>
      <Bar title={<h1>{tx('Clientes', 'Customers')}</h1>}><Button look="main" icon="plus" onClick={() => setAdding(true)}>{tx('Añadir cliente', 'Add customer')}</Button></Bar>
      <div className="max-w-3xl px-4 py-6 md:px-6">
        {places.length ? <Rows>{places.map((p) => <PlaceRow key={p.id} place={p} onOpen={() => setOpen(p.id)} />)}</Rows> : <Quiet>{tx('Añade a tu primer cliente aquí o al crear un trabajo.', 'Add your first customer here or while you create a job.')}</Quiet>}
      </div>
      {adding && <PlaceSheet onClose={() => setAdding(false)} />}
      {open && <CustomerSheet key={open} id={open} onClose={() => setOpen(null)} />}
    </>
  )
}
