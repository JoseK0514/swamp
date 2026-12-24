import { useState } from 'react'
import { DEFAULTS, ZONES, type Person, type Place, type Zone } from '../domain/types'
import { addressOf } from '../labels'
import { useLang } from '../lang'
import { newId, useStore } from '../store'
import { Bar, Face, Part, Quiet, Rows } from '../ui/bits'
import { Button, Field, Select, Sheet, Tick, useSave } from '../ui/kit'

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
  const home = useStore().view.owner?.settings[0]?.state ?? ''
  const [p, set] = useState<Omit<Place, 'id'>>({ name: place?.name ?? '', town: place?.town ?? '', state: place?.state ?? home, zip: place?.zip ?? '', address: place?.address ?? '', contact: place?.contact ?? '', phone: place?.phone ?? '', active: place?.active ?? true })
  const field = (key: 'name' | 'town' | 'state' | 'zip' | 'address' | 'contact' | 'phone', label: string, more = {}) => <Field label={label} value={p[key]} onChange={(e) => set({ ...p, [key]: e.target.value })} optional={key !== 'name'} {...more} />
  return (
    <Sheet title={place ? place.name : tx('Cliente nuevo', 'New customer')} onClose={onClose} onSubmit={async () => { if (await save({ do: 'savePlace', id, place: { ...p, state: p.state.toUpperCase() } })) { onSaved?.(id); onClose() } }} footer={<Button look="main" type="submit" busy={busy}>{tx('Guardar', 'Save')}</Button>}>
      {field('name', tx('Nombre del cliente o del local', 'Customer or location name'), { required: true, maxLength: 120 })}
      {field('address', tx('Dirección', 'Street address'), { maxLength: 300, autoComplete: 'off' })}
      <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_6.5rem] gap-3">{field('town', tx('Ciudad', 'City'), { maxLength: 80, optional: false })}{field('state', tx('Estado', 'State'), { maxLength: 2, pattern: '[A-Za-z]{2}', title: tx('Dos letras, como TX', 'Two letters, like TX'), optional: false })}{field('zip', 'ZIP', { maxLength: 10, inputMode: 'numeric', pattern: '[0-9]{5}(-[0-9]{4})?', title: tx('Cinco números', 'Five digits'), optional: false })}</div>
      <div className="grid gap-5 sm:grid-cols-2">{field('contact', tx('Contacto', 'Contact'), { maxLength: 120 })}{field('phone', tx('Teléfono', 'Phone'), { type: 'tel', maxLength: 40 })}</div>
      {place && <Tick checked={p.active} onChange={(active) => set({ ...p, active })}>{tx('Aparece al crear trabajos', 'Show it when I create a job')}</Tick>}
      {trouble}
    </Sheet>
  )
}

export function Settings() {
  const { view } = useStore()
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
  const [zone, setZone] = useState<Zone>(s?.zone ?? DEFAULTS.zone)
  const [state, setState] = useState(s?.state ?? '')
  const [taxName, setTaxName] = useState(s?.taxName ?? DEFAULTS.taxName)
  const zones: Record<Zone, string> = { 'America/New_York': tx('Este (Nueva York)', 'Eastern (New York)'), 'America/Chicago': tx('Central (Chicago)', 'Central (Chicago)'), 'America/Denver': tx('Montaña (Denver)', 'Mountain (Denver)'), 'America/Phoenix': 'Arizona (Phoenix)', 'America/Los_Angeles': tx('Pacífico (Los Ángeles)', 'Pacific (Los Angeles)'), 'America/Anchorage': 'Alaska (Anchorage)', 'Pacific/Honolulu': 'Hawaii (Honolulu)', 'America/Puerto_Rico': 'Puerto Rico' }
  return (
    <>
      <Bar title={<h1>{tx('Ajustes', 'Settings')}</h1>} />
      <div className="max-w-3xl space-y-10 px-4 py-6 md:px-6">
        <Part title={tx('Equipo', 'Team')} action={<Button look="quiet" size="sm" icon="plus" onClick={() => setPerson('new')}>{tx('Añadir persona', 'Add person')}</Button>}>
          <Rows>{owner.people.map((p) => (
            <button key={p.id} type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left -outline-offset-2 hover:bg-muted/60" onClick={() => setPerson(p)}>
              <Face id={p.id} className="size-8" /><span className="min-w-0 grow"><span className="block text-sm font-medium">{p.name}</span><span className="block truncate text-xs text-soft">{p.email ?? tx('Sin correo, no puede entrar', 'No email, so they can’t sign in')}</span></span>
              <span className="text-xs text-soft">{!p.active ? tx('Ya no trabaja aquí', 'No longer here') : p.role === 'owner' ? tx('Dueño', 'Owner') : tx('Empleado', 'Crew')}</span>
            </button>
          ))}</Rows>
        </Part>
        <Part title={tx('Clientes', 'Customers')} action={<Button look="quiet" size="sm" icon="plus" onClick={() => setPlace('new')}>{tx('Añadir cliente', 'Add customer')}</Button>}>
          {owner.places.length ? <Rows>{owner.places.map((p) => (
            <button key={p.id} type="button" className="block w-full px-4 py-3 text-left -outline-offset-2 hover:bg-muted/60" onClick={() => setPlace(p)}><span className="block text-sm font-medium">{p.name}{!p.active && <span className="font-normal text-soft"> ({tx('oculto', 'hidden')})</span>}</span><span className="block truncate text-xs text-soft">{addressOf(p)}</span></button>
          ))}</Rows> : <Quiet>{tx('Añade a tu primer cliente aquí o al crear un trabajo.', 'Add your first customer here or while you create a job.')}</Quiet>}
        </Part>
        <Part title={tx('Tu negocio', 'Your business')}>
          <form className="space-y-5" onChange={() => setSaved(false)} onSubmit={async (e) => { e.preventDefault(); setSaved(await save({ do: 'saveSettings', company: company.trim(), contact: contact.trim(), zone, state: state.trim().toUpperCase(), taxName: taxName.trim(), taxRate: tax === '' ? null : Number(tax), payDays: Number(days) })) }}>
            <Field label={tx('Nombre', 'Name')} required maxLength={80} value={company} onChange={(e) => setCompany(e.target.value)} />
            <Field label={tx('Dirección y teléfono en facturas y estimados', 'Address and phone on invoices and estimates')} optional lines={3} maxLength={300} value={contact} onChange={(e) => setContact(e.target.value)} />
            <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-3">
              <Select label={tx('Zona horaria', 'Time zone')} value={zone} onChange={(e) => setZone(e.target.value as Zone)}>{ZONES.map((z) => <option key={z} value={z}>{zones[z]}</option>)}</Select>
              <Field label={tx('Estado', 'State')} maxLength={2} pattern="[A-Za-z]{2}" title={tx('Dos letras, como TX', 'Two letters, like TX')} value={state} onChange={(e) => setState(e.target.value)} />
            </div>
            <div className="grid gap-5 sm:grid-cols-3">
              <Field label={tx('Nombre del impuesto', 'Tax name')} required maxLength={40} value={taxName} onChange={(e) => setTaxName(e.target.value)} />
              <Field label={tx('Porciento', 'Tax rate, %')} type="number" min={0} max={100} step={0.001} value={tax} onChange={(e) => setTax(e.target.value)} hint={tx('Vacío si no cobras.', 'Leave empty for none.')} />
              <Field label={tx('Días para pagar', 'Days to pay')} type="number" required min={0} max={365} step={1} value={days} onChange={(e) => setDays(e.target.value)} />
            </div>
            <div className="flex items-center gap-3"><Button look="main" type="submit" busy={busy}>{tx('Guardar', 'Save')}</Button><span role="status" className="text-sm text-soft">{saved && tx('Guardado', 'Saved')}</span></div>
            {trouble}
          </form>
        </Part>
      </div>
      {person && <PersonSheet person={person === 'new' ? undefined : person} onClose={() => setPerson(null)} />}
      {place && <PlaceSheet place={place === 'new' ? undefined : place} onClose={() => setPlace(null)} />}
    </>
  )
}
