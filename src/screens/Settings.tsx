import { useState } from 'react'
import type { Person, Place } from '../domain/types'
import { useLang } from '../lang'
import { newId, useStore } from '../store'
import { Button, Field, Head, Part, Select, Sheet, Tick, useSave } from '../ui/kit'

function PersonSheet({ person, onClose }: { person?: Person; onClose: () => void }) {
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const [id] = useState(person?.id ?? newId())
  const [p, set] = useState<Omit<Person, 'id'>>({ name: person?.name ?? '', email: person?.email ?? '', role: person?.role ?? 'crew', active: person?.active ?? true })
  return (
    <Sheet title={person ? person.name : tx('Nueva persona', 'New person')} onClose={onClose} onSubmit={async () => { if (await save({ do: 'savePerson', id, person: { ...p, name: p.name.trim(), email: p.email?.trim() || null } })) onClose() }} footer={<Button look="main" type="submit" busy={busy}>{tx('Guardar', 'Save')}</Button>}>
      <Field label={tx('Nombre', 'Name')} required maxLength={80} value={p.name} onChange={(e) => set({ ...p, name: e.target.value })} />
      <Field label={tx('Correo', 'Email')} type="email" optional value={p.email ?? ''} onChange={(e) => set({ ...p, email: e.target.value })} hint={tx('Con este correo entra al programa. Sin correo, solo aparece en las listas.', 'They sign in with this email. Without one, they only appear in the lists.')} />
      <Select label={tx('Qué puede ver', 'What they can see')} value={p.role} onChange={(e) => set({ ...p, role: e.target.value as Person['role'] })}>
        <option value="crew">{tx('Empleado: sus trabajos, sin precios', 'Employee: their jobs, without prices')}</option>
        <option value="owner">{tx('Dueño: todo, con precios y facturas', 'Owner: everything, with prices and invoices')}</option>
      </Select>
      <Tick checked={p.active} onChange={(active) => set({ ...p, active })}>{tx('Trabaja aquí. Sin esta marca, no puede entrar.', 'Works here. Without this mark, they can’t sign in.')}</Tick>
      {trouble}
    </Sheet>
  )
}

export function PlaceSheet({ place, onClose, onSaved }: { place?: Place; onClose: () => void; onSaved?: (id: string) => void }) {
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const [id] = useState(place?.id ?? newId())
  const [p, set] = useState<Omit<Place, 'id'>>({ name: place?.name ?? '', town: place?.town ?? '', address: place?.address ?? '', contact: place?.contact ?? '', phone: place?.phone ?? '', active: place?.active ?? true })
  const field = (key: 'name' | 'town' | 'address' | 'contact' | 'phone', label: string, more = {}) => <Field label={label} value={p[key]} onChange={(e) => set({ ...p, [key]: e.target.value })} optional={key !== 'name'} {...more} />
  return (
    <Sheet title={place ? place.name : tx('Nuevo lugar', 'New place')} onClose={onClose} onSubmit={async () => { if (await save({ do: 'savePlace', id, place: p })) { onSaved?.(id); onClose() } }} footer={<Button look="main" type="submit" busy={busy}>{tx('Guardar', 'Save')}</Button>}>
      {field('name', tx('Nombre del cliente o local', 'Client or location name'), { required: true, maxLength: 120 })}
      <div className="grid gap-5 sm:grid-cols-2">{field('address', tx('Dirección', 'Address'), { maxLength: 300 })}{field('town', tx('Pueblo', 'Town'), { maxLength: 80 })}{field('contact', tx('Contacto', 'Contact'), { maxLength: 120 })}{field('phone', tx('Teléfono', 'Phone'), { type: 'tel', maxLength: 40 })}</div>
      {place && <Tick checked={p.active} onChange={(active) => set({ ...p, active })}>{tx('Aparece al crear órdenes', 'Appears when creating orders')}</Tick>}
      {trouble}
    </Sheet>
  )
}

export function Settings() {
  const { view, signOut } = useStore()
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const [person, setPerson] = useState<Person | 'new' | null>(null)
  const [place, setPlace] = useState<Place | 'new' | null>(null)
  const owner = view.owner!
  const s = owner.settings[0]
  const [company, setCompany] = useState(s?.company ?? '')
  const [contact, setContact] = useState(s?.contact ?? '')
  const [tax, setTax] = useState(s?.taxRate?.toString() ?? '')
  const [days, setDays] = useState((s?.payDays ?? 30).toString())
  const [saved, setSaved] = useState(false)
  return (
    <>
      <Head title={tx('Ajustes', 'Settings')}>{signOut && <Button onClick={signOut}>{tx('Cerrar sesión', 'Sign out')}</Button>}</Head>
      <div className="grid gap-9 lg:grid-cols-2 lg:gap-12">
        <Part title={tx('Personas', 'People')} action={<Button look="quiet" icon="plus" onClick={() => setPerson('new')}>{tx('Añadir', 'Add')}</Button>}>
          <div className="rows">{owner.people.map((p) => (
            <button key={p.id} type="button" className="row w-full grid-cols-[minmax(0,1fr)_auto] text-left" onClick={() => setPerson(p)}>
              <span><span className="block font-semibold">{p.name}</span><span className="block text-small text-soft">{p.email ?? tx('Sin correo, no puede entrar', 'No email, can’t sign in')}</span></span>
              <span className="text-small text-soft">{!p.active ? tx('Ya no trabaja aquí', 'No longer here') : p.role === 'owner' ? tx('Dueño', 'Owner') : tx('Empleado', 'Employee')}</span>
            </button>
          ))}</div>
        </Part>
        <Part title={tx('Lugares', 'Places')} action={<Button look="quiet" icon="plus" onClick={() => setPlace('new')}>{tx('Añadir', 'Add')}</Button>}>
          <div className="rows">{owner.places.map((p) => (
            <button key={p.id} type="button" className="row w-full text-left" onClick={() => setPlace(p)}><span className="block font-semibold">{p.name}</span><span className="block text-small text-soft">{[p.address, p.town].filter(Boolean).join(', ')}{!p.active && ` · ${tx('Oculto', 'Hidden')}`}</span></button>
          ))}</div>
        </Part>
        <Part title={tx('Negocio y facturas', 'Business and invoices')}>
          <form className="space-y-5 pt-5" onChange={() => setSaved(false)} onSubmit={async (e) => { e.preventDefault(); setSaved(await save({ do: 'saveSettings', company: company.trim(), contact: contact.trim(), taxRate: tax === '' ? null : Number(tax), payDays: Number(days) })) }}>
            <Field label={tx('Nombre del negocio', 'Business name')} required maxLength={80} value={company} onChange={(e) => setCompany(e.target.value)} />
            <Field label={tx('Dirección y teléfono en las facturas y estimados', 'Address and phone on invoices and estimates')} optional lines={3} maxLength={300} value={contact} onChange={(e) => setContact(e.target.value)} />
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={tx('IVU en facturas nuevas, %', 'Sales tax on new invoices, %')} optional type="number" min={0} max={100} step={0.01} value={tax} onChange={(e) => setTax(e.target.value)} />
              <Field label={tx('Días para pagar', 'Days to pay')} type="number" required min={0} max={365} step={1} value={days} onChange={(e) => setDays(e.target.value)} />
            </div>
            <div className="flex items-center gap-4"><Button look="main" type="submit" busy={busy}>{tx('Guardar', 'Save')}</Button><span role="status">{saved && tx('Guardado', 'Saved')}</span></div>
            {trouble}
          </form>
        </Part>
      </div>
      {person && <PersonSheet person={person === 'new' ? undefined : person} onClose={() => setPerson(null)} />}
      {place && <PlaceSheet place={place === 'new' ? undefined : place} onClose={() => setPlace(null)} />}
    </>
  )
}
