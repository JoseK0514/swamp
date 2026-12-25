import { useRef, useState } from 'react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { MAX } from '../domain/actions'
import { approvedOf, balanceOf, creditsFor, draftToPay, invoiceState, leftToBill, liveOf, moneyOf, restsOf, taxOf, toPayOf, totalOf } from '../domain/money'
import { addDays } from '../domain/time'
import { DEFAULTS, type Invoice } from '../domain/types'
import { titleOf, useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { paperWords } from '../paperWords'
import { newId, useStore } from '../store'
import { goTo } from '../ui/back'
import { useSay } from '../ui/bits'
import { Grow } from '../ui/flow'
import { Amount, Ask, Button, complete, Fact, Facts, Field, Frame, Opened, Over, Sheet, useSave } from '../ui/kit'
import { Finished, Line, LinkButton, Missing, More, Numbered, PaperMenu, PrintsIn, usePaper, useWhoSees } from './Finished'
import { equalPayment } from './standing'

/** `paying` opens the fields of a payment at once. `deposit`: a new one asks for the deposit of that estimate. */
interface Props { id: string; job: string; onClose: () => void; paying?: boolean; deposit?: string }
/** A draft can be edited. A finished invoice only takes payments, or is voided. */
export const InvoiceSheet = (props: Props) => <Frame><InvoiceForm {...props} /></Frame>
/** The same inside another frame, as the deposit after an approval. */
export function InvoiceForm({ id, job, onClose, paying, deposit }: Props) {
  const { view } = useStore()
  const invoice = view.owner!.invoices.find((i) => i.id === id)
  /** It was finished here, so its paper arrives with the big mark. */
  const [mine, setMine] = useState(false)
  return invoice?.sent ? <Sent i={invoice} fresh={mine} onClose={onClose} paying={paying} /> : <Draft id={id} job={job} deposit={deposit} onFinish={() => setMine(true)} onClose={onClose} />
}

function Draft({ id, job, deposit, onFinish, onClose }: Omit<Props, 'paying'> & { onFinish: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { short } = useLabels()
  const { save, trouble } = useSave()
  const say = useSay()
  const owner = view.owner!
  const taxName = owner.settings[0]?.taxName ?? DEFAULTS.taxName
  const order = owner.orders.find((o) => o.id === job)!
  const old = owner.invoices.find((i) => i.id === id)
  const asks = owner.estimates.find((e) => e.id === deposit), kind = old?.kind ?? (asks ? 'deposit' : 'work'), first = kind === 'deposit'
  const approved = approvedOf(owner, job), rest = restsOf(owner, job)[0], left = leftToBill(owner, job)
  // In the language of the paper, also when somebody changes it here. What was typed stays.
  const [saved] = useState(old?.what), title = saved ?? (asks ? paperWords(owner.places.find((p) => p.id === order.place)!.lang).depositFor(asks.number!) : order.title)
  const [typed, setWhat] = useState<string | null>(null), what = typed ?? title
  const [amount, setAmount] = useState((old?.amount || (asks ? asks.deposit : rest?.amount ?? left))?.toFixed(2) ?? '')
  // The total has to match the estimate that the client approved.
  const agreed = owner.estimates.filter((e) => e.job === job && e.answer === 'approved').at(-1)
  const [tax, setTax] = useState((old ?? rest ?? agreed ?? owner.settings[0])?.taxRate?.toString() ?? '')
  const [sent, setSent] = useState(today)
  const days = owner.settings[0]?.payDays ?? DEFAULTS.payDays
  /** The days to pay of Settings after its date, until somebody chooses another one. A deposit has a week at most. */
  const [chosen, setChosen] = useState<string | null>(null), due = chosen ?? addDays(sent || today, first ? Math.min(7, days) : days)
  const invoice = { job, kind, what: what.trim(), amount: Number(amount) || 0, taxRate: first || tax === '' ? null : Number(tax) }
  const toPay = draftToPay(owner, invoice), credits = creditsFor(owner, invoice), unpaid = credits.filter((c) => balanceOf(owner.payments, owner.invoices.find((i) => i.id === c.invoice)!) > 0)
  const { asked, toAsk, price } = moneyOf(owner, order), now = { total: old ? totalOf(old) : null, seen: { asked, toAsk } }
  /** What this form showed when it opened. If another owner billed the same work meanwhile, finishing says so, and then this is what is there now. */
  const [from, setFrom] = useState<typeof now | null>(now)
  if (!from) setFrom(now)
  const finish = async () => { onFinish(); if (!await save({ do: 'sendInvoice', id, invoice, day: sent, due, total: toPay, from: (from ?? now).total, seen: (from ?? now).seen })) setFrom(null) }
  const draft = { do: 'saveDraft' as const, id, invoice }
  /** An invoice that somebody finished while this form was open. It often bills the same work. */
  const [known] = useState(() => liveOf(owner, job).map((i) => i.id)), other = liveOf(owner, job).filter((i) => i.id !== id && !known.includes(i.id)).at(-1)
  const hint = first ? price === null ? undefined : tx(`Precio aprobado: ${usd(price)}`, `Approved price: ${usd(price)}`)
    : approved !== null ? tx(`Precio aprobado: ${usd(approved)}. Queda por facturar: ${usd(left!)}.`, `Approved price: ${usd(approved)}. Left to bill: ${usd(left!)}.`) : order.limit === null ? undefined : `${tx('Precio sugerido', 'Suggested price')}: ${usd(order.limit)}`
  return (
    <Sheet
      title={first ? tx('Factura de depósito', 'Deposit invoice') : old ? tx('Borrador de factura', 'Draft invoice') : tx('Nueva factura', 'New invoice')} onClose={onClose}
      // Enter does nothing here: finishing cannot be undone. Then the finished one takes this place.
      note={tx('Recibe su número y ya no cambia. Después la compartes.', 'It gets its number and can’t change after this. Then you share it.')}
      footer={<>
        {old && <Button look="quiet" className="mr-auto text-bad" onClick={async () => { if (!await save({ do: 'dropDraft', id })) return; onClose(); say(tx('Borrador borrado', 'Draft deleted')) }}>{tx('Borrar', 'Delete')}</Button>}
        {other ? <>
          <Button onClick={async (e) => { if (complete(e)) await finish() }}>{tx('Terminar esta también', 'Finish this one too')}</Button>
          <Button look="main" onClick={() => { onClose(); goTo(`job-${job}-paper-${other.id}`) }}>{tx(`Ver ${other.number}`, `See ${other.number}`)}</Button>
        </> : <>
          <Button onClick={async (e) => { if (!complete(e) || !await save(draft)) return; onClose(); say(tx('Borrador guardado', 'Draft saved')) }}>{tx('Guardar borrador', 'Save draft')}</Button>
          <Button look="main" onClick={async (e) => { if (complete(e)) await finish() }}>{tx('Terminar factura', 'Finish invoice')}</Button>
        </>}
      </>}
    >
      <p className="text-soft">{titleOf(order)}</p>
      <Field label={tx('Descripción', 'Description')} required missing={tx('Escribe qué incluye.', 'Write what it covers.')} lines={first ? 2 : 4} maxLength={MAX.bill} value={what} onChange={(e) => setWhat(e.target.value)} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Amount label={first ? tx('Depósito, $', 'Deposit, $') : tx('Precio, $', 'Price, $')} required missing={first ? tx('Escribe el depósito.', 'Enter the deposit.') : tx('Escribe el precio.', 'Enter the price.')} min={0.01} max={first ? toAsk || MAX.money : MAX.money} value={amount} onValue={setAmount} hint={hint} />
        {!first && <Amount label={`${taxName}, %`} optional max={100} places={3} value={tax} onValue={setTax} />}
      </div>
      {first ? <p className="text-sm text-soft">{tx('Sale sin impuesto. Se resta de la factura del trabajo.', 'It has no tax. It is subtracted from the invoice for the work.')}</p>
        : <Grow><Facts><Fact label={taxName}>{usd(taxOf(invoice))}</Fact><Fact label="Total">{usd(totalOf(invoice))}</Fact>{credits.map((c) => <Fact key={c.invoice} label={tx(`Depósito, factura ${c.number}`, `Deposit, invoice ${c.number}`)}>-{usd(c.amount)}</Fact>)}{credits.length > 0 && <Fact label={tx('Por pagar', 'To pay')}><span className="text-base font-semibold">{usd(toPay)}</span></Fact>}</Facts></Grow>}
      {unpaid.map((c) => <p key={c.invoice} className="text-sm">{tx(`El depósito ${c.number} sigue sin pagar y se cobra aparte.`, `Deposit ${c.number} is still unpaid and is owed separately.`)}</p>)}
      <More summary={`${sent === today ? tx('Fecha de hoy', 'Dated today') : sent ? tx(`Fecha del ${short(sent)}`, `Dated ${short(sent)}`) : ''}, ${tx('vence el', 'due')} ${short(due)}`}>
        <Field label={tx('Fecha', 'Date')} type="date" required max={today} value={sent} onChange={(e) => setSent(e.target.value)} />
        <Field label={tx('Vence', 'Due')} type="date" required min={sent} value={due} onChange={(e) => setChosen(e.target.value)} />
      </More>
      <PrintsIn place={order.place} />
      <Missing invoice keep={!!old || invoice.amount > 0 || invoice.what !== title ? () => save(draft) : undefined} />
      <Grow show>{other && <p role="alert" className="text-sm font-medium">{other.kind === 'deposit' ? tx(`Mientras tenías esto abierto se terminó la factura de depósito ${other.number}, de ${usd(totalOf(other))}.`, `Deposit invoice ${other.number} for ${usd(totalOf(other))} was finished while you had this open.`) : tx(`Mientras tenías esto abierto se terminó la factura ${other.number}, de ${usd(totalOf(other))}.`, `Invoice ${other.number} for ${usd(totalOf(other))} was finished while you had this open.`)}</p>}</Grow>
      {trouble}
    </Sheet>
  )
}

function Sent({ i, fresh: finished, onClose, paying = false }: { i: Invoice; fresh: boolean; onClose: () => void; paying?: boolean }) {
  const { today, send, latest } = useStore()
  const { tx } = useLang()
  const { withYear } = useLabels()
  const { save, busy, trouble } = useSave()
  const { owner, paper, link } = usePaper(i)
  const who = useWhoSees(paper)
  const taxName = i.paper?.tax?.name ?? owner.settings[0]?.taxName ?? DEFAULTS.taxName
  const paid = owner.payments.filter((p) => p.invoice === i.id).sort((a, b) => a.day.localeCompare(b.day))
  const balance = balanceOf(owner.payments, i), state = invoiceState(owner.payments, i, today), owed = !i.void && balance > 0
  const say = useSay()
  const [opened, setOpen] = useState(paying), open = opened && owed, since = useRef(0)
  // Other buttons take the place of the one that opens the fields, and the second press of a double tap must not reach them.
  const start = () => { since.current = Date.now(); setOpen(true) }, early = () => Date.now() - since.current < 500
  const [fresh] = useState(newId)
  /** What was left before this payment. After a lost answer it can be saved already, and the form still says the same. */
  const before = balanceOf(owner.payments.filter((p) => p.id !== fresh), i)
  /** All of it, until somebody types another amount. */
  const [typed, setAmount] = useState<string | null>(null), amount = typed ?? before.toFixed(2)
  const [day, setDay] = useState(today)
  const [how, setHow] = useState('')
  const [ask, setAsk] = useState<{ remove: string } | 'void' | 'equal' | null>(null)
  const pay = async (again: boolean) => {
    if (early()) return
    if (!again && equalPayment(owner, i.job, day, Number(amount), fresh)) return setAsk('equal')
    let equal = false
    const saved = await save(async () => { const why = await send({ do: 'addPayment', id: fresh, payment: { invoice: i.id, day, amount: Number(amount), how: how.trim() }, again }); equal = why === 'again'; return equal ? null : why })
    // Another phone wrote the same one a moment ago.
    if (equal) return setAsk('equal')
    setAsk(null)
    if (!saved) return
    const rest = balanceOf(latest().owner!.payments, i)
    onClose()
    say(tx(`Pago de ${usd(Number(amount))} guardado`, `Payment of ${usd(Number(amount))} saved`), { do: 'removePayment', id: fresh }, rest > 0 ? <Numbered name={tx(`Faltan ${usd(rest)} de la factura`, `${usd(rest)} left on invoice`)} number={i.number} /> : <><Numbered name={tx('La factura', 'Invoice')} number={i.number} /> {tx('está pagada', 'is paid')}</>)
  }
  const credits = i.paper?.credits ?? [], whole = totalOf(i), first = owed && state !== 'late' && !paid.length && !!link && !link.shared && i.sent === today
  /** While it stays open, both buttons stay where they are. Only which one is the main one changes. */
  const [sharing] = useState(first)
  return (
    <><Sheet
      title={<Numbered name={i.kind === 'deposit' ? tx('Factura de depósito', 'Deposit invoice') : tx('Factura', 'Invoice')} number={i.number} />} onClose={onClose} onSubmit={open ? () => void pay(false) : undefined} note={owed && !open && link ? who : undefined}
      footer={<>
        <PaperMenu row={i}>{!i.void && !paid.length && <DropdownMenuItem variant="destructive" onSelect={() => setAsk('void')}>{tx('Anular', 'Void')}</DropdownMenuItem>}</PaperMenu>
        {/* With its own key: a button that turned into this one inside its own click would send the form. */}
        {open ? <><Button onClick={() => { if (!early()) setOpen(false) }}>{tx('Volver', 'Go back')}</Button><Button key="save" look="main" type="submit" busy={busy}>{tx('Guardar pago', 'Save payment')}</Button></>
          : !owed ? <Button onClick={onClose}>{tx('Cerrar', 'Close')}</Button>
          : sharing ? <><Button look={first ? 'plain' : 'main'} onClick={start}>{tx('Anotar un pago', 'Record a payment')}</Button><LinkButton key="link" row={i} look={first ? 'main' : 'plain'} /></>
          : <><LinkButton key="link" row={i} look="plain" /><Button look="main" onClick={start}>{tx('Anotar un pago', 'Record a payment')}</Button></>}
      </>}
    >
      <Finished row={i} fresh={finished && !i.void} amount={balance || toPayOf(i) || whole} lines={<>
        {credits.length > 0 || paid.length > 0 ? <Line name={i.taxRate ? tx(`Total, incluye ${taxName} ${usd(taxOf(i))}`, `Total, includes ${taxName} ${usd(taxOf(i))}`) : 'Total'}>{usd(whole)}</Line>
          : !!i.taxRate && <Line name={tx(`Incluye ${taxName}`, `Includes ${taxName}`)}>{usd(taxOf(i))}</Line>}
        {credits.map((c) => <Line key={c.invoice} name={tx(`Depósito, factura ${c.number}`, `Deposit, invoice ${c.number}`)}>-{usd(c.amount)}</Line>)}
        {paid.map((p) => <div key={p.id} className="flex items-center justify-between gap-4 py-1"><dt className="min-w-0 text-soft">{tx('Pago', 'Payment')}, {withYear(p.day)}{p.how && <span className="block">{p.how}</span>}</dt><dd className="-mr-2 flex shrink-0 items-center gap-1 tabular-nums">-{usd(p.amount)}<Button look="quiet" icon="close" aria-label={tx(`Quitar pago de ${usd(p.amount)}`, `Remove payment of ${usd(p.amount)}`)} onClick={() => setAsk({ remove: p.id })} /></dd></div>)}
        {!i.void && (paid.length > 0 || credits.length > 0) && <Line strong name={tx('Por pagar', 'To pay')}>{usd(balance)}</Line>}
      </>}>
        <Grow show>{open && <Opened title={tx('Anotar un pago', 'Record a payment')}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Amount label={tx('Pago, $', 'Payment, $')} required missing={tx('Escribe cuánto pagaron.', 'Enter how much they paid.')} min={0.01} max={before} value={amount} onValue={setAmount} />
            <Field label={tx('Día', 'Day')} type="date" required max={today} value={day} onChange={(e) => setDay(e.target.value)} />
          </div>
          <Field label={tx('Cómo pagaron', 'How they paid')} optional maxLength={MAX.who} value={how} onChange={(e) => setHow(e.target.value)} />
        </Opened>}</Grow>
      </Finished>
      {trouble}
    </Sheet>
    {ask === 'equal' && <Over><Sheet title={tx('¿Es otro pago?', 'Is this another payment?')} onClose={() => setAsk(null)} footer={<><Button onClick={() => setAsk(null)}>{tx('No, volver', 'No, go back')}</Button><Button look="main" busy={busy} onClick={() => pay(true)}>{tx('Sí, guardar otro', 'Yes, save another')}</Button></>}><p>{tx(`Ya anotaste ${usd(Number(amount))} ese día.`, `You already recorded ${usd(Number(amount))} that day.`)}</p></Sheet></Over>}
    {ask === 'void' && <Over><Ask title={tx('Anular la factura', 'Void the invoice')} yes={tx('Anular factura', 'Void invoice')} action={{ do: 'voidInvoice', id: i.id }} onClose={() => setAsk(null)}>{tx(`La factura ${i.number} deja de contar y su número no se usa otra vez. No se puede deshacer.`, `Invoice ${i.number} stops counting and its number is never used again. This can’t be undone.`)}</Ask></Over>}
    {typeof ask === 'object' && ask && <Over><Ask title={tx('Quitar el pago', 'Remove the payment')} yes={tx('Quitar pago', 'Remove payment')} action={{ do: 'removePayment', id: ask.remove }} onClose={() => setAsk(null)}>{tx('Lo que falta por pagar vuelve a subir.', 'What is left to pay goes back up.')}</Ask></Over>}
    </>
  )
}
