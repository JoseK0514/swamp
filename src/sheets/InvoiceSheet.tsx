import { useState } from 'react'
import { MAX } from '../domain/actions'
import { approvedOf, balanceOf, draftToPay, invoiceState, leftToBill, moneyOf, restsOf, sum, taxOf, totalOf } from '../domain/money'
import { paperOf } from '../domain/paper'
import { addDays } from '../domain/time'
import { DEFAULTS } from '../domain/types'
import { titleOf, useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { paperWords } from '../paperWords'
import { newId, useStore } from '../store'
import { useSay } from '../ui/bits'
import { Amount, Ask, Button, complete, Fact, Facts, Field, Frame, Opened, Over, Sheet, useSave } from '../ui/kit'
import { printable, PrintButton } from '../ui/Paper'

/** A draft can be edited. A finished invoice only takes payments, or is voided. `paying` opens the fields of a payment at once. `deposit`: a new one asks for the deposit of that estimate. */
export function InvoiceSheet({ id, job, onClose, paying, deposit }: { id: string; job: string; onClose: () => void; paying?: boolean; deposit?: string }) {
  const { view } = useStore()
  const invoice = view.owner!.invoices.find((i) => i.id === id)
  return <Frame>{invoice?.sent ? <Sent id={id} onClose={onClose} paying={paying} /> : <Draft id={id} job={job} deposit={deposit} onClose={onClose} />}</Frame>
}

function Draft({ id, job, deposit, onClose }: { id: string; job: string; deposit?: string; onClose: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const taxName = view.owner!.settings[0]?.taxName ?? DEFAULTS.taxName
  const owner = view.owner!
  const order = owner.orders.find((o) => o.id === job)!
  const old = owner.invoices.find((i) => i.id === id)
  const asks = owner.estimates.find((e) => e.id === deposit), kind = old?.kind ?? (asks ? 'deposit' : 'work'), first = kind === 'deposit'
  const approved = first ? null : approvedOf(owner, job), rest = restsOf(owner, job)[0]
  const left = leftToBill(owner, job)
  const [what, setWhat] = useState(old?.what ?? (asks ? paperWords(owner.places.find((p) => p.id === order.place)!.lang).depositFor(asks.number!) : order.title))
  const [amount, setAmount] = useState((old?.amount || (asks ? asks.deposit : rest?.amount ?? left))?.toFixed(2) ?? '')
  // The total has to match the estimate that the client approved.
  const agreed = owner.estimates.filter((e) => e.job === job && e.answer === 'approved').at(-1)
  const [tax, setTax] = useState((old ?? rest ?? agreed ?? owner.settings[0])?.taxRate?.toString() ?? '')
  const [sent, setSent] = useState(today)
  const invoice = { job, kind, what: what.trim(), amount: Number(amount) || 0, taxRate: first || tax === '' ? null : Number(tax) }
  const toPay = draftToPay(owner, invoice), days = owner.settings[0]?.payDays ?? DEFAULTS.payDays, { asked, toAsk } = moneyOf(owner, order), now = { total: old ? totalOf(old) : null, seen: { asked, toAsk } }
  /** What this form showed when it opened. If another owner billed the same work meanwhile, finishing says so, and then this is what is there now. */
  const [from, setFrom] = useState<typeof now | null>(now)
  if (!from) setFrom(now)
  const finish = async () => { if (!await save({ do: 'sendInvoice', id, invoice, day: sent, due: addDays(sent, first ? Math.min(7, days) : days), total: toPay, from: (from ?? now).total, seen: (from ?? now).seen })) setFrom(null) }
  const draft = { do: 'saveDraft' as const, id, invoice }
  return (
    <Sheet
      title={first ? tx('Factura de depósito', 'Deposit invoice') : old ? tx('Borrador de factura', 'Draft invoice') : tx('Nueva factura', 'New invoice')} onClose={onClose}
      // Enter does nothing here: finishing cannot be undone. Then the finished one takes this place.
      note={tx('Recibe su número y ya no cambia. Después la compartes.', 'It gets its number and can’t change after this. Then you share it.')}
      footer={<>
        {old && <Button look="quiet" className="mr-auto text-bad" onClick={async () => { if (await save({ do: 'dropDraft', id })) onClose() }}>{tx('Borrar', 'Delete')}</Button>}
        <Button onClick={async (e) => { if (complete(e) && await save(draft)) onClose() }}>{tx('Guardar borrador', 'Save draft')}</Button>
        <Button look="main" busy={busy} onClick={async (e) => { if (complete(e)) await finish() }}>{tx('Terminar factura', 'Finish invoice')}</Button>
      </>}
    >
      <p className="text-soft">{titleOf(order)}</p>
      <Field label={tx('Descripción', 'Description')} required missing={tx('Escribe qué incluye.', 'Write what it covers.')} lines={4} maxLength={MAX.bill} value={what} onChange={(e) => setWhat(e.target.value)} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Amount label={tx('Precio, $', 'Price, $')} required missing={tx('Escribe el precio.', 'Enter the price.')} min={0.01} max={MAX.money} value={amount} onValue={setAmount} hint={approved !== null ? tx(`Precio aprobado: ${usd(approved)}. Queda por facturar: ${usd(left!)}.`, `Approved price: ${usd(approved)}. Left to bill: ${usd(left!)}.`) : order.limit === null ? undefined : `${tx('Precio sugerido', 'Suggested price')}: ${usd(order.limit)}`} />
        {!first && <Amount label={`${taxName}, %`} optional max={100} places={3} value={tax} onValue={setTax} />}
      </div>
      {first ? <p className="text-sm text-soft">{tx('Sale sin impuesto. Se resta de la factura del trabajo.', 'It has no tax. It is subtracted from the invoice for the work.')}</p>
        : <Facts><Fact label={taxName}><span>{usd(taxOf(invoice))}</span></Fact><Fact label="Total"><span>{usd(totalOf(invoice))}</span></Fact>{toPay !== totalOf(invoice) && <><Fact label={tx('Depósito', 'Deposit')}><span>-{usd(sum([totalOf(invoice), -toPay]))}</span></Fact><Fact label={tx('Por pagar', 'To pay')}><span>{usd(toPay)}</span></Fact></>}</Facts>}
      <Field label={tx('Fecha', 'Date')} type="date" required max={today} value={sent} onChange={(e) => setSent(e.target.value)} />
      {trouble}
    </Sheet>
  )
}

function Sent({ id, onClose, paying = false }: { id: string; onClose: () => void; paying?: boolean }) {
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
  const state = invoiceState(owner.payments, i, today), paper = paperOf(owner, { invoice: id }, today)
  const say = useSay()
  const [open, setOpen] = useState(paying && balance > 0)
  const [fresh] = useState(newId)
  const [amount, setAmount] = useState(balance.toFixed(2))
  const [day, setDay] = useState(today)
  const [how, setHow] = useState('')
  const [ask, setAsk] = useState<{ remove: string } | 'void' | null>(null)
  const pay = async () => {
    if (!await save({ do: 'addPayment', id: fresh, payment: { invoice: id, day, amount: Number(amount), how: how.trim() }, again: false })) return
    onClose()
    say(tx(`Pago de ${usd(Number(amount))} guardado`, `Payment of ${usd(Number(amount))} saved`), { do: 'removePayment', id: fresh })
  }
  return (
    <><Sheet
      title={`${i.kind === 'deposit' ? tx('Factura de depósito', 'Deposit invoice') : tx('Factura', 'Invoice')} ${i.number}`} onClose={onClose} onSubmit={open ? pay : undefined}
      footer={<>
        {state !== 'void' && !paid.length && !open && <Button look="quiet" className="mr-auto text-bad" onClick={() => setAsk('void')}>{tx('Anular', 'Void')}</Button>}
        {balance > 0 && !open && <Button onClick={() => setOpen(true)}>{tx('Anotar un pago', 'Record a payment')}</Button>}
        {printable(paper) ? <PrintButton paper={paper} look={open ? 'plain' : 'main'} /> : <Button onClick={onClose}>{tx('Cerrar', 'Close')}</Button>}
        {open && <Button look="main" type="submit" busy={busy}>{tx('Guardar pago', 'Save payment')}</Button>}
      </>}
    >
      <p><span className="block whitespace-pre-line">{i.what}</span><span className="block text-sm text-soft">{[order.number, view.places.find((p) => p.id === order.place)?.name].filter(Boolean).join(', ')}</span></p>
      <Facts>
        <Fact label="Total"><span>{usd(totalOf(i))}</span><span className="block text-sm font-normal text-soft">{i.taxRate ? tx(`Incluye ${taxName}: ${usd(taxOf(i))}`, `Includes ${taxName}: ${usd(taxOf(i))}`) : tx('Sin impuesto', 'No tax')}</span></Fact>
        <Fact label="Balance"><span>{usd(balance)}</span><span className={`block text-sm font-normal ${state === 'late' ? 'text-bad' : 'text-soft'}`}>{words[state]}</span></Fact>
        <Fact label={tx('Fecha', 'Date')}>{withYear(i.sent!)}</Fact>
        <Fact label={tx('Vence', 'Due')}>{withYear(i.due!)}</Fact>
      </Facts>
      {paid.length > 0 && <section><h3 className="border-b border-line pb-2 font-semibold">{tx('Pagos recibidos', 'Payments received')}</h3><div className="divide-y divide-line">{paid.map((p) => (
        <div key={p.id} className="flex items-center justify-between gap-3 py-1.5"><span>{withYear(p.day)}{p.how && <span className="block text-sm text-soft">{p.how}</span>}</span><span className="flex items-center gap-1"><span className="font-semibold">{usd(p.amount)}</span><Button look="quiet" icon="close" aria-label={tx(`Quitar pago de ${usd(p.amount)}`, `Remove payment of ${usd(p.amount)}`)} onClick={() => setAsk({ remove: p.id })} /></span></div>
      ))}</div></section>}
      {open && <Opened title={tx('Anotar un pago', 'Record a payment')}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Amount label={tx('Pago, $', 'Payment, $')} required missing={tx('Escribe cuánto pagaron.', 'Enter how much they paid.')} min={0.01} max={balance} value={amount} onValue={setAmount} />
          <Field label={tx('Día', 'Day')} type="date" required max={today} value={day} onChange={(e) => setDay(e.target.value)} />
        </div>
        <Field label={tx('Cómo pagaron', 'How they paid')} optional maxLength={MAX.who} value={how} onChange={(e) => setHow(e.target.value)} />
      </Opened>}
      {trouble}
    </Sheet>
    {ask === 'void' && <Over><Ask title={tx('Anular la factura', 'Void the invoice')} yes={tx('Anular factura', 'Void invoice')} action={{ do: 'voidInvoice', id }} onClose={() => setAsk(null)} onDone={onClose}>{tx(`La factura ${i.number} deja de contar y su número no se usa otra vez. No se puede deshacer.`, `Invoice ${i.number} stops counting and its number is never used again. This can’t be undone.`)}</Ask></Over>}
    {ask && ask !== 'void' && <Over><Ask title={tx('Quitar el pago', 'Remove the payment')} yes={tx('Quitar pago', 'Remove payment')} action={{ do: 'removePayment', id: ask.remove }} onClose={() => setAsk(null)} onDone={open ? undefined : onClose}>{tx('El balance de la factura vuelve a subir.', 'The invoice’s balance goes back up.')}</Ask></Over>}
    </>
  )
}
