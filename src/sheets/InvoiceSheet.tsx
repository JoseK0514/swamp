import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { invoiceDraft, MAX } from '../domain/actions'
import { approvedOf, balanceOf, creditsFor, depositRoom, draftToPay, gapsOf, invoiceState, leftToBill, liveOf, moneyOf, paidOf, restsOf, sum, taxOf, toPayOf, totalOf, usedOf, usersOf } from '../domain/money'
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
import { CloseSheet } from './CloseSheet'
import { Theirs, useInvoiceDraft } from './draft'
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
  // When somebody else finishes the draft, what is written here stays until this owner has read that.
  const [writing, setWriting] = useState(!invoice?.sent)
  return invoice?.sent && !writing ? <Sent i={invoice} fresh={mine} onClose={onClose} paying={paying} /> : <Draft id={id} job={job} deposit={deposit} onFinish={(mine) => { setMine(mine); setWriting(false) }} onClose={onClose} />
}

function Draft({ id, job, deposit, onFinish, onClose }: Omit<Props, 'paying'> & { onFinish: (mine: boolean) => void }) {
  const { view, today } = useStore()
  const { lang, tx } = useLang()
  const { short } = useLabels()
  const { save, trouble, clear } = useSave()
  const say = useSay()
  const owner = view.owner!
  const taxName = owner.settings[0]?.taxName ?? DEFAULTS.taxName
  const order = owner.orders.find((o) => o.id === job)!
  const old = owner.invoices.find((i) => i.id === id)
  const asks = owner.estimates.find((e) => e.id === deposit), [opened] = useState(old?.kind), kind = old?.kind ?? opened ?? (asks ? 'deposit' : 'work'), first = kind === 'deposit'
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
  const { asked, toAsk, price } = moneyOf(owner, order), now = { asked, toAsk }, gap = gapsOf(owner, job)[0], room = depositRoom(owner, order)
  /** What this form showed when it opened. If another owner billed the same work meanwhile, finishing says so, and then this is what is there now. */
  const [from, setFrom] = useState<typeof now | null>(now)
  if (!from) setFrom(now)
  const finish = async () => { finishing(); if (await save({ do: 'sendInvoice', id, invoice, day: sent, due, total: toPay, from: old ? totalOf(old) : null, seen: from ?? now, was: drafts() })) finished(); else setFrom(null) }
  const draft = invoiceDraft(invoice), { other: theirs, ended, gone, was: drafts, drops, finishing, finished, take } = useInvoiceDraft(old, draft, onFinish), keep = () => save({ do: 'saveDraft', id, invoice, was: drafts() })
  /** What somebody else saved takes the place of what is written here. */
  const use = () => { if (!old) return; setWhat(old.what); setAmount(old.amount ? old.amount.toFixed(2) : ''); setTax(old.taxRate?.toString() ?? ''); take(); clear() }
  // Also when the answer got lost and the page finds out later.
  useEffect(() => { if (gone) { onClose(); say(tx('Borrador borrado', 'Draft deleted')) } }, [gone])
  /** An invoice that somebody finished while this form was open. It often bills the same work. */
  const [known] = useState(() => liveOf(owner, job).map((i) => i.id)), other = liveOf(owner, job).filter((i) => i.id !== id && !known.includes(i.id)).at(-1)
  const hint = first ? price === null ? undefined : tx(`Precio aprobado: ${usd(price)}`, `Approved price: ${usd(price)}`)
    : approved !== null ? tx(`Precio aprobado: ${usd(approved)}. Queda por facturar: ${usd(left!)}.`, `Approved price: ${usd(approved)}. Left to bill: ${usd(left!)}.`) : undefined
  return (
    <Sheet
      title={first ? tx('Factura de depósito', 'Deposit invoice') : old ? tx('Borrador de factura', 'Draft invoice') : tx('Nueva factura', 'New invoice')} onClose={onClose}
      // Enter does nothing here: finishing cannot be undone. Then the finished one takes this place.
      note={ended ? undefined : <><Missing invoice keep={!!old || invoice.amount > 0 || invoice.what !== title ? keep : undefined} /><p>{tx('Recibe su número y ya no cambia. Después la compartes.', 'It gets its number and can’t change after this. Then you share it.')}</p></>}
      footer={ended ? <><Button onClick={onClose}>{tx('Cerrar', 'Close')}</Button><Button look="main" onClick={() => onFinish(false)}>{tx(`Ver ${ended.row.number}`, `See ${ended.row.number}`)}</Button></> : <>
        {old && <Button look="quiet" className="mr-auto text-bad" onClick={() => void save({ do: 'dropDraft', id, was: drops() })}>{tx('Borrar', 'Delete')}</Button>}
        {other ? <>
          <Button onClick={async (e) => { if (complete(e)) await finish() }}>{tx('Terminar esta también', 'Finish this one too')}</Button>
          <Button look="main" onClick={() => { onClose(); goTo(`job-${job}-paper-${other.id}`) }}>{tx(`Ver ${other.number}`, `See ${other.number}`)}</Button>
        </> : <>
          <Button onClick={async (e) => { if (!complete(e) || !await keep()) return; onClose(); say(tx('Borrador guardado', 'Draft saved')) }}>{tx('Guardar borrador', 'Save draft')}</Button>
          <Button look="main" onClick={async (e) => { if (complete(e)) await finish() }}>{tx('Terminar factura', 'Finish invoice')}</Button>
        </>}
      </>}
    >
      <p className="text-soft">{titleOf(order)}</p>
      <Field label={tx('Descripción', 'Description')} required missing={tx('Escribe qué incluye.', 'Write what it covers.')} lines={first ? 2 : 4} maxLength={MAX.bill} value={what} onChange={(e) => setWhat(e.target.value)} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Amount label={first ? tx('Depósito, $', 'Deposit, $') : tx('Precio, $', 'Price, $')} required missing={first ? tx('Escribe el depósito.', 'Enter the deposit.') : tx('Escribe el precio.', 'Enter the price.')} min={0.01} max={first ? room || MAX.money : MAX.money} value={amount} onValue={setAmount} hint={hint} offer={!first && approved === null ? order.limit : null} />
        {!first && <Amount label={`${taxName}, %`} optional max={100} places={3} value={tax} onValue={setTax} />}
      </div>
      {first ? <p className="text-sm text-soft">{tx('Sale sin impuesto. Se resta de la factura del trabajo.', 'It has no tax. It is subtracted from the invoice for the work.')}</p>
        : <Grow><Facts><Fact label={taxName}>{usd(taxOf(invoice))}</Fact><Fact label="Total">{usd(totalOf(invoice))}</Fact>{credits.map((c) => <Fact key={c.invoice} label={paperWords(lang).paper.credit(c)}>-{usd(c.amount)}</Fact>)}{credits.length > 0 && <Fact label={tx('Por pagar', 'To pay')}><span className="text-base font-semibold">{usd(toPay)}</span></Fact>}</Facts></Grow>}
      {unpaid.map((c) => <p key={c.invoice} className="text-sm">{tx(`El depósito ${c.number} sigue sin pagar y se cobra aparte.`, `Deposit ${c.number} is still unpaid and is owed separately.`)}</p>)}
      <More summary={`${sent === today ? tx('Fecha de hoy', 'Dated today') : sent ? tx(`Fecha del ${short(sent)}`, `Dated ${short(sent)}`) : ''}, ${due ? `${tx('vence el', 'due')} ${short(due)}` : tx('sin fecha para pagar', 'no due date')}`}>
        <Field label={tx('Fecha', 'Date')} type="date" required max={today} value={sent} onChange={(e) => setSent(e.target.value)} />
        <Field label={tx('Vence', 'Due')} type="date" required min={sent} value={due} onChange={(e) => setChosen(e.target.value)} />
      </More>
      <PrintsIn place={order.place} />
      {!first && gap && <p className="text-sm">{tx(`Faltan ${usd(gap.amount)} de un pago que quitaste de ${gap.number}. Cuando te lo paguen, anótalo en esa factura y no lo cobres en esta.`, `${usd(gap.amount)} is missing from a payment you removed from ${gap.number}. When they pay it, record it on that invoice and don’t bill it on this one.`)}</p>}
      <Theirs mine={draft} other={theirs} ended={ended} onUse={use} />
      <Grow show>{other && !ended && <p role="alert" className="text-sm font-medium">{other.kind === 'deposit' ? tx(`Mientras tenías esto abierto se terminó la factura de depósito ${other.number}, de ${usd(totalOf(other))}.`, `Deposit invoice ${other.number} for ${usd(totalOf(other))} was finished while you had this open.`) : tx(`Mientras tenías esto abierto se terminó la factura ${other.number}, de ${usd(totalOf(other))}.`, `Invoice ${other.number} for ${usd(totalOf(other))} was finished while you had this open.`)}</p>}</Grow>
      {/* The notice above says it already. */}
      {theirs === undefined && !ended && trouble}
    </Sheet>
  )
}

/** Money that came in or went back, with the button that takes the line out. */
const Entry = ({ name, how, remove, onRemove, children }: { name: string; how: string; remove: string; onRemove: () => void; children: ReactNode }) => <div className="flex items-center justify-between gap-4 py-1"><dt className="min-w-0 text-soft">{name}{how && <span className="block">{how}</span>}</dt><dd className="-mr-2 flex shrink-0 items-center gap-1 tabular-nums">{children}<Button look="quiet" icon="close" aria-label={remove} onClick={onRemove} /></dd></div>

function Sent({ i, fresh: finished, onClose, paying = false }: { i: Invoice; fresh: boolean; onClose: () => void; paying?: boolean }) {
  const { today, send, latest } = useStore()
  const { lang, tx } = useLang()
  const { withYear } = useLabels()
  const { save, busy, trouble } = useSave()
  const { owner, paper, link, order } = usePaper(i)
  const who = useWhoSees(paper)
  const taxName = i.paper?.tax?.name ?? owner.settings[0]?.taxName ?? DEFAULTS.taxName
  const paid = owner.payments.filter((p) => p.invoice === i.id).sort((a, b) => a.day.localeCompare(b.day))
  const balance = balanceOf(owner.payments, i), state = invoiceState(owner.payments, i, today), owed = !i.void && balance > 0
  const say = useSay()
  const returns = owner.refunds.filter((r) => r.invoice === i.id).sort((a, b) => a.day.localeCompare(b.day)), received = paidOf(owner.payments, i.id), kept = sum([received, -paidOf(owner.refunds, i.id)])
  /** On a closed one, only to correct what was written. */
  const mayPay = owed || (!!i.closed && received < toPayOf(i)), mayReturn = !owed && kept > 0
  /** What a later invoice subtracts of this closed one and is not here any more. */
  const gap = i.closed && order.stage !== 'cancelled' ? gapsOf(owner, i.job).find((g) => g.invoice === i.id)?.amount ?? 0 : 0, users = new Intl.ListFormat(lang === 'es' ? 'es-US' : 'en-US').format(usersOf(owner, i).map((x) => x.number!))
  /** What the later ones would lose without a payment, and if one of them has to be voided first (the same rule as `removePayment`). */
  const without = (payment: string) => { const lost = i.closed ? sum([usedOf(owner, i), -received, owner.payments.find((p) => p.id === payment)?.amount ?? 0, sum(returns.map((r) => r.amount))]) : 0; return { lost, first: lost > 0 ? usersOf(owner, i).find((x) => !owner.payments.some((p) => p.invoice === x.id)) : undefined } }
  const [opened, setOpen] = useState<'pay' | 'refund' | null>(paying ? 'pay' : null), open = (opened === 'pay' && mayPay) || (opened === 'refund' && mayReturn) ? opened : null, since = useRef(0)
  // Other buttons take the place of the one that opens the fields, and the second press of a double tap must not reach them.
  const start = (what: 'pay' | 'refund' = 'pay') => { since.current = Date.now(); setOpen(what) }, early = () => Date.now() - since.current < 500
  const [fresh] = useState(newId), other = owner.payments.filter((p) => p.id !== fresh)
  /** What was left before this payment, or what is missing of a closed one. After a lost answer it can be saved already, and the form still says the same. */
  const before = opened === 'refund' ? sum([received, -paidOf(owner.refunds.filter((r) => r.id !== fresh), i.id)]) : gapsOf({ ...owner, payments: other }, i.job).find((g) => g.invoice === i.id)?.amount ?? sum([toPayOf(i), -paidOf(other, i.id)])
  /** All of it, until somebody types another amount. */
  const [typed, setAmount] = useState<string | null>(null), amount = typed ?? before.toFixed(2)
  const [day, setDay] = useState(today)
  const [how, setHow] = useState('')
  const [ask, setAsk] = useState<{ remove: string; refund?: true } | 'void' | 'equal' | 'close' | null>(null), removing = typeof ask === 'object' && ask && !ask.refund ? without(ask.remove) : null
  const refund = async () => {
    if (early() || !await save({ do: 'addRefund', id: fresh, refund: { invoice: i.id, day, amount: Number(amount), how: how.trim() } })) return
    const rest = sum([before, -Number(amount)])
    onClose()
    say(tx(`Devolución de ${usd(Number(amount))} guardada`, `Refund of ${usd(Number(amount))} saved`), { do: 'removeRefund', id: fresh }, rest > 0 ? <Numbered name={tx(`Quedan ${usd(rest)} de la factura`, `${usd(rest)} kept from invoice`)} number={i.number} /> : <Numbered name={tx('Devolviste todo lo pagado de la factura', 'You returned all that was paid on invoice')} number={i.number} />)
  }
  const pay = async (again: boolean) => {
    if (early()) return
    if (!again && equalPayment(owner, i.job, day, Number(amount), fresh)) return setAsk('equal')
    let equal = false
    const saved = await save(async () => { const why = await send({ do: 'addPayment', id: fresh, payment: { invoice: i.id, day, amount: Number(amount), how: how.trim() }, again }); equal = why === 'again'; return equal ? null : why })
    // Another phone wrote the same one a moment ago.
    if (equal) return setAsk('equal')
    setAsk(null)
    if (!saved) return
    const rest = i.closed ? gapsOf(latest().owner!, i.job).find((g) => g.invoice === i.id)?.amount ?? 0 : balanceOf(latest().owner!.payments, i)
    onClose()
    say(tx(`Pago de ${usd(Number(amount))} guardado`, `Payment of ${usd(Number(amount))} saved`), { do: 'removePayment', id: fresh }, rest > 0 ? <Numbered name={tx(`Faltan ${usd(rest)} de la factura`, `${usd(rest)} left on invoice`)} number={i.number} /> : <><Numbered name={tx('La factura', 'Invoice')} number={i.number} /> {i.closed ? tx('sigue cerrada', 'stays closed') : tx('está pagada', 'is paid')}</>)
  }
  const credits = i.paper?.credits ?? [], whole = totalOf(i), first = owed && state !== 'late' && !paid.length && !!link && !link.shared && i.sent === today
  /** While it stays open, both buttons stay where they are. Only which one is the main one changes. */
  const [sharing] = useState(first)
  return (
    <><Sheet
      title={<Numbered name={i.kind === 'deposit' ? tx('Factura de depósito', 'Deposit invoice') : tx('Factura', 'Invoice')} number={i.number} />} onClose={onClose} onSubmit={open ? () => void (open === 'pay' ? pay(false) : refund()) : undefined} note={owed && !open && link ? who : undefined}
      footer={<>
        <PaperMenu row={i}>{!i.void && !paid.length && <DropdownMenuItem variant="destructive" onSelect={() => setAsk('void')}>{tx('Anular', 'Void')}</DropdownMenuItem>}{!owed && mayPay && !open && !gap && <DropdownMenuItem onSelect={() => start()}>{tx('Anotar un pago', 'Record a payment')}</DropdownMenuItem>}</PaperMenu>
        {/* With its own key: a button that turned into this one inside its own click would send the form. */}
        {open ? <><Button onClick={() => { if (!early()) setOpen(null) }}>{tx('Volver', 'Go back')}</Button><Button key="save" look="main" type="submit" busy={busy}>{open === 'pay' ? tx('Guardar pago', 'Save payment') : tx('Guardar devolución', 'Save refund')}</Button></>
          : gap ? <><Button onClick={onClose}>{tx('Cerrar', 'Close')}</Button><Button look="main" onClick={() => start()}>{tx('Anotar un pago', 'Record a payment')}</Button></>
          : !owed ? <Button onClick={onClose}>{tx('Cerrar', 'Close')}</Button>
          : sharing ? <><Button look={first ? 'plain' : 'main'} onClick={() => start()}>{tx('Anotar un pago', 'Record a payment')}</Button><LinkButton key="link" row={i} look={first ? 'main' : 'plain'} /></>
          : <><LinkButton key="link" row={i} look="plain" /><Button look="main" onClick={() => start()}>{tx('Anotar un pago', 'Record a payment')}</Button></>}
      </>}
    >
      <Finished row={i} fresh={finished && !i.void} amount={balance || (i.closed ? received : toPayOf(i)) || whole} lines={<>
        {credits.length > 0 || paid.length > 0 ? <Line name={i.taxRate ? tx(`Total, incluye ${taxName} ${usd(taxOf(i))}`, `Total, includes ${taxName} ${usd(taxOf(i))}`) : 'Total'}>{usd(whole)}</Line>
          : !!i.taxRate && <Line name={tx(`Incluye ${taxName}`, `Includes ${taxName}`)}>{usd(taxOf(i))}</Line>}
        {credits.map((c) => <Line key={c.invoice} name={paperWords(lang).paper.credit(c)}>-{usd(c.amount)}</Line>)}
        {paid.map((p) => <Entry key={p.id} name={`${tx('Pago', 'Payment')}, ${withYear(p.day)}`} how={p.how} remove={tx(`Quitar pago de ${usd(p.amount)}`, `Remove payment of ${usd(p.amount)}`)} onRemove={() => setAsk({ remove: p.id })}>-{usd(p.amount)}</Entry>)}
        {state === 'closed' && received < toPayOf(i) && <Line name={tx('Ya no se pide', 'No longer asked for')}>-{usd(sum([toPayOf(i), -received]))}</Line>}
        {state !== 'void' && (paid.length > 0 || credits.length > 0) && <Line strong name={tx('Por pagar', 'To pay')}>{usd(balance)}</Line>}
        {returns.map((r) => <Entry key={r.id} name={`${tx('Devuelto', 'Returned')}, ${withYear(r.day)}`} how={r.how} remove={tx(`Quitar devolución de ${usd(r.amount)}`, `Remove refund of ${usd(r.amount)}`)} onRemove={() => setAsk({ remove: r.id, refund: true })}>{usd(r.amount)}</Entry>)}
        {returns.length > 0 && <Line name={tx('Te quedas con', 'You keep')}>{usd(kept)}</Line>}
      </>}>
        <Grow show>{open ? <Opened key={open} title={open === 'pay' ? tx('Anotar un pago', 'Record a payment') : tx('Anotar una devolución', 'Record a refund')}>
          <div className="grid gap-5 sm:grid-cols-2">
            {open === 'pay' ? <Amount label={tx('Pago, $', 'Payment, $')} required missing={tx('Escribe cuánto pagaron.', 'Enter how much they paid.')} min={0.01} max={before} value={amount} onValue={setAmount} />
              : <Amount label={tx('Devolución, $', 'Refund, $')} required missing={tx('Escribe cuánto devolviste.', 'Enter how much you returned.')} min={0.01} max={before} value={amount} onValue={setAmount} />}
            <Field label={tx('Día', 'Day')} type="date" required max={today} value={day} onChange={(e) => setDay(e.target.value)} />
          </div>
          <Field label={open === 'pay' ? tx('Cómo pagaron', 'How they paid') : tx('Cómo lo devolviste', 'How you returned it')} optional maxLength={MAX.who} value={how} onChange={(e) => setHow(e.target.value)} />
        </Opened> : owed ? moneyOf(owner, order).paid > 0 && <Button key="close" look="quiet" size="sm" className="-ml-3 text-brand pointer-coarse:min-h-11" onClick={() => setAsk('close')}>{tx('Cerrar con lo pagado', 'Close with what was paid')}</Button>
          : mayReturn && <Button key="refund" look="quiet" size="sm" className="-ml-3 text-brand pointer-coarse:min-h-11" onClick={() => start('refund')}>{tx('Anotar una devolución', 'Record a refund')}</Button>}</Grow>
      </Finished>
      {gap > 0 && <p>{tx(`La factura ${users} ya restó ${usd(gap)} que quitaste de aquí. Cuando te paguen otra vez, anótalo en esta factura.`, `Invoice ${users} already subtracted ${usd(gap)} that you removed from here. When they pay again, record it on this invoice.`)}</p>}
      {trouble}
    </Sheet>
    {ask === 'equal' && <Over><Sheet title={tx('¿Es otro pago?', 'Is this another payment?')} onClose={() => setAsk(null)} footer={<><Button onClick={() => setAsk(null)}>{tx('No, volver', 'No, go back')}</Button><Button look="main" busy={busy} onClick={() => pay(true)}>{tx('Sí, guardar otro', 'Yes, save another')}</Button></>}><p>{tx(`Ya anotaste ${usd(Number(amount))} ese día.`, `You already recorded ${usd(Number(amount))} that day.`)}</p></Sheet></Over>}
    {ask === 'void' && <Over><Ask title={tx('Anular la factura', 'Void the invoice')} yes={tx('Anular factura', 'Void invoice')} action={{ do: 'voidInvoice', id: i.id }} onClose={() => setAsk(null)}>{tx(`La factura ${i.number} deja de contar y su número no se usa otra vez. No se puede deshacer.`, `Invoice ${i.number} stops counting and its number is never used again. This can’t be undone.`)}</Ask></Over>}
    {ask === 'close' && <Over><CloseSheet job={i.job} onClose={() => setAsk(null)} onDone={onClose} /></Over>}
    {typeof ask === 'object' && ask && <Over>{ask.refund ? <Ask title={tx('Quitar la devolución', 'Remove the refund')} yes={tx('Quitar devolución', 'Remove refund')} action={{ do: 'removeRefund', id: ask.remove }} onClose={() => setAsk(null)}>{tx('Cuenta como si no hubieras devuelto ese dinero.', 'It counts as if you had not returned that money.')}</Ask>
      : removing!.first ? <Sheet title={tx('Quitar el pago', 'Remove the payment')} onClose={() => setAsk(null)} footer={<><Button onClick={() => setAsk(null)}>{tx('Volver', 'Go back')}</Button><Button look="main" onClick={() => { onClose(); goTo(`job-${i.job}-paper-${removing!.first!.id}`) }}>{tx(`Ver ${removing!.first.number}`, `See ${removing!.first.number}`)}</Button></>}><p>{tx(`La factura ${removing!.first.number} ya resta este dinero. Anúlala primero, quita este pago y haz la factura otra vez.`, `Invoice ${removing!.first.number} already subtracts this money. Void it first, remove this payment, and then make the invoice again.`)}</p></Sheet>
      : <Ask title={tx('Quitar el pago', 'Remove the payment')} yes={tx('Quitar pago', 'Remove payment')} action={{ do: 'removePayment', id: ask.remove }} onClose={() => setAsk(null)}>{removing!.lost > 0 ? tx(`La factura ${users} ya restó este dinero y tiene pagos, así que se queda igual. ${usd(Math.min(removing!.lost, owner.payments.find((p) => p.id === ask.remove)?.amount ?? 0))} ${order.stage === 'cancelled' ? 'ya no se pide, porque el trabajo está cancelado. Si' : 'vuelve a lo que falta por facturar del trabajo. Cuando'} te paguen otra vez, anótalo en la factura ${i.number}.`, `Invoice ${users} already subtracted this money and has payments, so it stays as it is. ${usd(Math.min(removing!.lost, owner.payments.find((p) => p.id === ask.remove)?.amount ?? 0))} ${order.stage === 'cancelled' ? 'is no longer asked for, because the job is cancelled. If they' : 'goes back to what is left to bill on the job. When they'} pay again, record it on invoice ${i.number}.`) : i.closed ? tx('La factura sigue cerrada. Para pedir ese dinero otra vez, haz una factura nueva.', 'The invoice stays closed. To ask for that money again, make a new invoice.') : tx('Lo que falta por pagar vuelve a subir.', 'What is left to pay goes back up.')}</Ask>}</Over>}
    </>
  )
}
