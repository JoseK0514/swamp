import { useState } from 'react'
import { approvedOf, balanceOf, invoiceState, leftToBill, taxOf, totalOf } from '../domain/money'
import { DEFAULTS } from '../domain/types'
import { useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { newId, useStore } from '../store'
import { Ask, Button, Fact, Facts, Field, Sheet, useSave } from '../ui/kit'
import { PrintButton } from '../ui/Paper'

/** A draft can be edited. A sent invoice only takes payments, or is voided. */
export function InvoiceSheet({ id, job, onClose }: { id: string; job: string; onClose: () => void }) {
  const { view } = useStore()
  const invoice = view.owner!.invoices.find((i) => i.id === id)
  return invoice?.sent ? <Sent id={id} onClose={onClose} /> : <Draft id={id} job={job} onClose={onClose} />
}

function Draft({ id, job, onClose }: { id: string; job: string; onClose: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const taxName = view.owner!.settings[0]?.taxName ?? DEFAULTS.taxName
  const owner = view.owner!
  const order = owner.orders.find((o) => o.id === job)!
  const old = owner.invoices.find((i) => i.id === id)
  const approved = approvedOf(owner, job)
  const left = leftToBill(owner, job)
  const [what, setWhat] = useState(old?.what ?? order.title)
  const [amount, setAmount] = useState(String(old?.amount ?? (left || '')))
  // The total has to match the estimate that the client approved.
  const agreed = owner.estimates.filter((e) => e.job === job && e.answer === 'approved').at(-1)
  const [tax, setTax] = useState((old ?? agreed ?? owner.settings[0])?.taxRate?.toString() ?? '')
  const [sent, setSent] = useState(today)
  const invoice = { job, what: what.trim(), amount: Number(amount) || 0, taxRate: tax === '' ? null : Number(tax) }
  const draft = { do: 'saveDraft' as const, id, invoice }
  return (
    <Sheet
      title={old ? tx('Borrador de factura', 'Draft invoice') : tx('Nueva factura', 'New invoice')} onClose={onClose}
      // Once sent, this sheet turns into the sent one, where it can be printed.
      onSubmit={() => void save(draft, { do: 'sendInvoice', id, day: sent })}
      footer={<>
        {old && <Button look="quiet" className="mr-auto text-bad" onClick={async () => { if (await save({ do: 'dropDraft', id })) onClose() }}>{tx('Borrar', 'Delete')}</Button>}
        <Button onClick={async (e) => { if ((e.target as HTMLElement).closest('form')!.reportValidity() && await save(draft)) onClose() }}>{tx('Guardar borrador', 'Save draft')}</Button>
        <Button look="main" type="submit" busy={busy}>{tx('Marcar como enviada', 'Mark as sent')}</Button>
      </>}
    >
      <p className="text-soft">{order.number}, {order.title}</p>
      <Field label={tx('Descripción', 'Description')} required lines={4} maxLength={2000} value={what} onChange={(e) => setWhat(e.target.value)} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={tx('Cantidad, $', 'Amount, $')} required type="number" min={0.01} max={9999999} step={0.01} value={amount} onChange={(e) => setAmount(e.target.value)} hint={approved !== null ? tx(`Precio aprobado: ${usd(approved)}. Queda por facturar: ${usd(left!)}.`, `Approved price: ${usd(approved)}. Left to bill: ${usd(left!)}.`) : order.limit === null ? undefined : `${tx('Precio sugerido', 'Suggested price')}: ${usd(order.limit)}`} />
        <Field label={`${taxName}, %`} optional type="number" min={0} max={100} step={0.001} value={tax} onChange={(e) => setTax(e.target.value)} />
      </div>
      <Facts><Fact label={taxName}><span>{usd(taxOf(invoice))}</span></Fact><Fact label="Total"><span>{usd(totalOf(invoice))}</span></Fact></Facts>
      <Field label={tx('Fecha de envío', 'Date sent')} type="date" required max={today} value={sent} onChange={(e) => setSent(e.target.value)} hint={tx('Swamp no envía la factura. Al marcarla recibe su número y la puedes imprimir. Después no se puede cambiar.', 'Swamp doesn’t send the invoice. Marking it gives it a number, and you can print it. After that it can’t be changed.')} />
      {trouble}
    </Sheet>
  )
}

function Sent({ id, onClose }: { id: string; onClose: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { invoice: words, withYear } = useLabels()
  const { save, busy, trouble } = useSave()
  const taxName = view.owner!.settings[0]?.taxName ?? DEFAULTS.taxName
  const owner = view.owner!
  const i = owner.invoices.find((x) => x.id === id)!
  const order = owner.orders.find((o) => o.id === i.job)!
  const paid = owner.payments.filter((p) => p.invoice === id)
  const balance = balanceOf(owner.payments, i)
  const state = invoiceState(owner.payments, i, today)
  const [fresh] = useState(newId)
  const [amount, setAmount] = useState(String(balance))
  const [day, setDay] = useState(today)
  const [how, setHow] = useState('')
  const [ask, setAsk] = useState<{ remove: string } | 'void' | null>(null)
  const pay = async () => {
    if (await save({ do: 'addPayment', id: fresh, payment: { invoice: id, day, amount: Number(amount), how: how.trim() } })) onClose()
  }
  if (ask === 'void') return <Ask title={tx('Anular la factura', 'Void the invoice')} yes={tx('Anular factura', 'Void invoice')} action={{ do: 'voidInvoice', id }} onClose={() => setAsk(null)} onDone={onClose}>{tx(`La factura ${i.number} deja de contar y su número no se usa otra vez. No se puede deshacer.`, `Invoice ${i.number} stops counting and its number is never used again. This can’t be undone.`)}</Ask>
  if (ask) return <Ask title={tx('Quitar el pago', 'Remove the payment')} yes={tx('Quitar pago', 'Remove payment')} action={{ do: 'removePayment', id: ask.remove }} onClose={() => setAsk(null)} onDone={onClose}>{tx('El balance de la factura vuelve a subir.', 'The invoice’s balance goes back up.')}</Ask>
  return (
    <Sheet
      title={`${tx('Factura', 'Invoice')} ${i.number}`} onClose={onClose} onSubmit={balance > 0 ? pay : undefined}
      footer={<>
        {state !== 'void' && !paid.length && <Button look="quiet" className="mr-auto text-bad" onClick={() => setAsk('void')}>{tx('Anular', 'Void')}</Button>}
        {balance > 0 ? <Button look="main" type="submit" busy={busy}>{tx('Guardar pago', 'Save payment')}</Button> : <Button onClick={onClose}>{tx('Cerrar', 'Close')}</Button>}
      </>}
    >
      <p><span className="block whitespace-pre-line">{i.what}</span><span className="block text-sm text-soft">{order.number}, {view.places.find((p) => p.id === order.place)?.name}</span></p>
      <Facts>
        <Fact label="Total"><span>{usd(totalOf(i))}</span><span className="block text-sm font-normal text-soft">{i.taxRate ? tx(`Incluye ${taxName}: ${usd(taxOf(i))}`, `Includes ${taxName}: ${usd(taxOf(i))}`) : tx('Sin impuesto', 'No tax')}</span></Fact>
        <Fact label="Balance"><span>{usd(balance)}</span><span className={`block text-sm font-normal ${state === 'late' ? 'text-bad' : 'text-soft'}`}>{words[state]}</span></Fact>
        <Fact label={tx('Enviada', 'Sent')}>{withYear(i.sent!)}</Fact>
        <Fact label={tx('Vence', 'Due')}>{withYear(i.due!)}</Fact>
      </Facts>
      <PrintButton kind="invoice" id={id} />
      {paid.length > 0 && <section><h3 className="border-b border-line pb-2 font-semibold">{tx('Pagos recibidos', 'Payments received')}</h3><div className="divide-y divide-line">{paid.map((p) => (
        <div key={p.id} className="flex items-center justify-between gap-3 py-1.5"><span>{withYear(p.day)}{p.how && <span className="block text-sm text-soft">{p.how}</span>}</span><span className="flex items-center gap-1"><span className="font-semibold">{usd(p.amount)}</span><Button look="quiet" icon="close" aria-label={tx(`Quitar pago de ${usd(p.amount)}`, `Remove payment of ${usd(p.amount)}`)} onClick={() => setAsk({ remove: p.id })} /></span></div>
      ))}</div></section>}
      {balance > 0 && <section className="space-y-5"><h3 className="border-b border-line pb-2 font-semibold">{tx('Anotar un pago', 'Record a payment')}</h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={tx('Cantidad, $', 'Amount, $')} type="number" required min={0.01} max={balance} step={0.01} value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Field label={tx('Día', 'Day')} type="date" required max={today} value={day} onChange={(e) => setDay(e.target.value)} />
        </div>
        <Field label={tx('Cómo pagaron', 'How they paid')} optional maxLength={120} value={how} onChange={(e) => setHow(e.target.value)} />
      </section>}
      {trouble}
    </Sheet>
  )
}
