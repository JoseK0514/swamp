import { moneyNow, needsOf, unreported, type Need } from '../domain/attention'
import { isOpen } from '../domain/work'
import { useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { useStore } from '../store'
import { Icon } from '../ui/Icon'
import { Empty, Head, Part } from '../ui/kit'
import { OrderRow } from './Orders'
import { byTime, VisitRow } from './Visits'

function NeedRow({ need }: { need: Need }) {
  const { view } = useStore()
  const { tx } = useLang()
  const order = view.orders.find((o) => o.id === need.job)!
  const said = {
    review: () => tx('El equipo dice que está listo. Revísalo y ciérralo.', 'The crew says it is ready. Review it and close it.'),
    unassigned: () => tx('Nadie está asignado.', 'Nobody is assigned.'),
    toBill: () => tx('Terminado y sin factura enviada.', 'Finished, with no invoice sent.'),
    estimate: () => tx('Falta enviarle el estimado al cliente.', 'The client still needs an estimate.'),
    declined: () => tx('El cliente no aprobó el estimado. Haz otro o cancela la orden.', 'The client declined the estimate. Make another or cancel the order.'),
    answer: () => { const n = need.why === 'answer' ? need.days : 0; return n ? tx(`El estimado lleva ${n} ${n === 1 ? 'día' : 'días'} sin respuesta.`, `The estimate has had no answer for ${n} ${n === 1 ? 'day' : 'days'}.`) : tx('El estimado salió hoy. Falta la respuesta.', 'The estimate went out today. No answer yet.') },
    lateWork: () => { const n = need.why === 'lateWork' ? need.days : 0; return tx(`El trabajo lleva ${n} ${n === 1 ? 'día' : 'días'} de atraso.`, `The work is ${n} ${n === 1 ? 'day' : 'days'} late.`) },
    lateInvoice: () => { const n = usd(need.why === 'lateInvoice' ? need.owed : 0); return tx(`Factura vencida. Deben ${n}.`, `Overdue invoice. They owe ${n}.`) },
  }[need.why]()
  const bad = need.why === 'lateWork' || need.why === 'lateInvoice'
  return (
    <a href={`#orden-${order.id}`} className="row grid-cols-[minmax(0,1fr)_auto] items-center">
      <span><span className={`block font-semibold ${bad ? 'text-bad' : ''}`}>{said}</span><span className="block text-small text-soft">{order.number} · {order.title}</span></span>
      <Icon name="next" className="size-5 text-soft" />
    </a>
  )
}

export function Today() {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { full } = useLabels()
  const mine = (people: string[]) => view.me.role === 'owner' || people.includes(view.me.id)
  const now = view.visits.filter((v) => v.day === today && mine(v.people)).sort(byTime)
  const missing = unreported(view, today).filter((v) => mine(v.people))
  const needs = view.owner ? needsOf(view.owner, today) : []
  const money = view.owner && moneyNow(view.owner, today)
  const jobs = view.orders.filter(isOpen)
  return (
    <>
      <Head title={full(today).replace(/^./, (c) => c.toUpperCase())} />
      {money && (
        <dl className="boxes mb-9 grid-cols-2 lg:grid-cols-4">
          {([[tx('Por cobrar', 'Owed to you'), usd(money.owed)], [tx('De eso, vencido', 'Of that, overdue'), usd(money.late), money.late > 0], [tx('Cobrado este año', 'Collected this year'), usd(money.collected)], [tx('Trabajos sin facturar', 'Jobs not billed'), money.toBill]] as const).map(([name, value, bad]) => (
            <div key={name} className="cell"><dt>{name}</dt><dd className={`text-figure ${bad ? 'text-bad' : ''}`}>{value}</dd></div>
          ))}
        </dl>
      )}
      <div className={view.owner ? 'grid gap-9 lg:grid-cols-2 lg:gap-12' : 'max-w-3xl space-y-9'}>
        {view.owner && <Part title={tx('Te toca a ti', 'Waiting for you')}><div className="rows">{needs.map((n) => <NeedRow key={n.why + n.job + ('invoice' in n ? n.invoice : '')} need={n} />)}</div>{!needs.length && <Empty>{tx('Nada pendiente.', 'Nothing pending.')}</Empty>}</Part>}
        <div className="space-y-9">
          {missing.length > 0 && <Part title={tx('Falta el reporte', 'Report missing')}><div className="rows">{missing.map((v) => <VisitRow key={v.id} visit={v} />)}</div></Part>}
          <Part title={tx('Visitas de hoy', 'Today’s visits')}><div className="rows">{now.map((v) => <VisitRow key={v.id} visit={v} />)}</div>{!now.length && <Empty>{tx('No hay visitas hoy.', 'No visits today.')}</Empty>}</Part>
        </div>
        {!view.owner && <Part title={tx('Mis trabajos abiertos', 'My open jobs')}><div className="rows">{jobs.map((o) => <OrderRow key={o.id} order={o} />)}</div>{!jobs.length && <Empty>{tx('No tienes trabajos asignados.', 'You have no jobs assigned.')}</Empty>}</Part>}
      </div>
    </>
  )
}
