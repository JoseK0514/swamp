import { CaretRightIcon } from '@phosphor-icons/react'
import { useRef, useState } from 'react'
import { MAX } from '../domain/actions'
import { DEFAULTS, ZONES, type Person, type Zone } from '../domain/types'
import { useLabels } from '../labels'
import { useLang } from '../lang'
import { newId, useStore } from '../store'
import { Bar, Face, Mail, Part, Rows, useSay } from '../ui/bits'
import { bring, Done, useSettle } from '../ui/flow'
import { Amount, Button, Choices, Fact, Facts, Field, Select, Sheet, Tick, useSave } from '../ui/kit'

export function PersonSheet({ person, onClose }: { person?: Person; onClose: () => void }) {
  const { view } = useStore()
  const me = person?.id === view.me.id
  const { tx } = useLang()
  const { roleAbout, problem } = useLabels()
  const { save, busy, trouble } = useSave()
  const say = useSay()
  const [id] = useState(person?.id ?? newId())
  const [p, set] = useState<Omit<Person, 'id'>>({ name: person?.name ?? '', email: person?.email ?? '', role: person?.role ?? 'crew', active: person?.active ?? true })
  const submit = async () => {
    if (!await save({ do: 'savePerson', id, person: { ...p, name: p.name.trim(), email: p.email?.trim() || null } })) return
    onClose()
    const first = p.name.trim().split(' ')[0]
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
      </>}
      {trouble}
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

export function Settings() {
  const { view } = useStore()
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const [person, setPerson] = useState<Person | 'new' | null>(null)
  const owner = view.owner!
  const s = owner.settings[0]
  const [company, setCompany] = useState(s?.company ?? '')
  const [contact, setContact] = useState(s?.contact ?? '')
  const [phone, setPhone] = useState(s?.phone ?? ''), [howToPay, setHowToPay] = useState(s?.howToPay ?? ''), [legal, setLegal] = useState(s?.legal ?? '')
  const [tax, setTax] = useState(s?.taxRate?.toString() ?? '')
  const [days, setDays] = useState((s?.payDays ?? 30).toString())
  const [saved, setSaved] = useState(false)
  const [zone, setZone] = useState<Zone>(s?.zone ?? DEFAULTS.zone)
  const [state, setState] = useState(s?.state ?? '')
  const crew = useRef<HTMLDivElement>(null)
  const [taxName, setTaxName] = useState(s?.taxName ?? DEFAULTS.taxName)
  const zones: Record<Zone, string> = { 'America/New_York': tx('Este (Nueva York)', 'Eastern (New York)'), 'America/Chicago': tx('Central (Chicago)', 'Central (Chicago)'), 'America/Denver': tx('Montaña (Denver)', 'Mountain (Denver)'), 'America/Phoenix': 'Arizona (Phoenix)', 'America/Los_Angeles': tx('Pacífico (Los Ángeles)', 'Pacific (Los Angeles)'), 'America/Anchorage': 'Alaska (Anchorage)', 'Pacific/Honolulu': tx('Hawái (Honolulu)', 'Hawaii (Honolulu)'), 'America/Puerto_Rico': 'Puerto Rico' }
  return (
    <>
      <Bar title={<h1>{tx('Ajustes', 'Settings')}</h1>}><Button look="quiet" onClick={() => { crew.current?.querySelector('button')?.focus({ preventScroll: true }); bring(crew.current!) }}>{tx('Ir al equipo', 'Go to crew')}</Button></Bar>
      <div className="max-w-3xl space-y-10 px-4 py-6 md:px-6">
        <Part title={tx('Tu negocio', 'Your business')}>
          <form className="space-y-5" onChange={() => setSaved(false)} onSubmit={async (e) => { e.preventDefault(); setSaved(await save({ do: 'saveSettings', company: company.trim(), contact: contact.trim(), zone, state: state.trim().toUpperCase(), taxName: taxName.trim(), taxRate: tax === '' ? null : Number(tax), payDays: Number(days), phone: phone.trim(), howToPay: howToPay.trim(), legal: legal.trim() })) }}>
            <Field label={tx('Nombre', 'Name')} required maxLength={80} value={company} onChange={(e) => setCompany(e.target.value)} />
            <Field label={tx('Dirección y correo en los papeles', 'Address and email on papers')} optional lines={3} maxLength={300} value={contact} onChange={(e) => setContact(e.target.value)} />
            <Field label={tx('Teléfono en los papeles', 'Phone on papers')} type="tel" optional maxLength={MAX.phone} value={phone} onChange={(e) => setPhone(e.target.value)} hint={tx('Tus clientes lo ven y pueden llamar con un toque.', 'Your customers see it and can call with one tap.')} />
            <Field label={tx('Cómo pagarte', 'How to pay you')} optional lines={3} maxLength={MAX.howToPay} value={howToPay} onChange={(e) => setHowToPay(e.target.value)} hint={tx('Sale en tus facturas y en su enlace.', 'It shows on your invoices and their link.')} />
            <Field label={tx('Texto legal o licencia', 'License or legal text')} optional lines={3} maxLength={MAX.legal} value={legal} onChange={(e) => setLegal(e.target.value)} hint={tx('Sale en todos tus papeles, tal como lo escribes.', 'It prints on all your papers, as you write it.')} />
            <div className="flex flex-wrap gap-x-3 gap-y-5">
              <Select className="min-w-0 flex-[1000_1_10rem]" label={tx('Zona horaria', 'Time zone')} value={zone} onChange={(e) => setZone(e.target.value as Zone)}>{ZONES.map((z) => <option key={z} value={z}>{zones[z]}</option>)}</Select>
              <Field className="min-w-0 flex-[1_1_5.5rem]" label={tx('Estado', 'State')} maxLength={2} pattern="[A-Za-z]{2}" title={tx('Dos letras, como TX', 'Two letters, like TX')} value={state} onChange={(e) => setState(e.target.value)} />
            </div>
            <div className="grid gap-5 sm:grid-cols-3">
              <Field label={tx('Nombre del impuesto', 'Tax name')} required maxLength={40} value={taxName} onChange={(e) => setTaxName(e.target.value)} />
              <Amount label={tx('Porcentaje del impuesto', 'Tax rate, %')} max={100} places={3} value={tax} onValue={setTax} hint={tx('Vacío si no cobras.', 'Leave empty for none.')} />
              <Amount label={tx('Días para pagar', 'Days to pay')} required max={365} places={0} value={days} onValue={setDays} />
            </div>
            <p className="text-sm text-soft">{tx('Los papeles terminados no cambian.', 'Finished papers don’t change.')}</p>
            <div className="flex flex-wrap items-center gap-3"><Button look="main" type="submit" busy={busy}>{tx('Guardar', 'Save')}</Button><span role="status" className="text-sm text-soft">{saved && <span className="arrive flex items-center gap-1.5"><Done />{tx('Guardado', 'Saved')}</span>}</span></div>
            {trouble}
          </form>
        </Part>
        <div ref={crew}><Part title={tx('Equipo', 'Crew')} action={<Button look="quiet" size="sm" icon="plus" onClick={() => setPerson('new')}>{tx('Añadir persona', 'Add person')}</Button>}>
          <Rows>{owner.people.map((p) => <PersonRow key={p.id} person={p} onOpen={() => setPerson(p)} />)}</Rows>
        </Part></div>
      </div>
      {person && <PersonSheet person={person === 'new' ? undefined : person} onClose={() => setPerson(null)} />}
    </>
  )
}
