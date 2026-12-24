import { useState } from 'react'
import { estimateState, taxOf, totalOf } from '../domain/money'
import { DEFAULTS, type Estimate } from '../domain/types'
import { waiting } from '../domain/work'
import { useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { useStore } from '../store'
import { Ask, Button, Fact, Facts, Field, Select, Sheet, useSave } from '../ui/kit'
import { PrintButton } from '../ui/Paper'

/** A draft can be edited. A sent estimate only takes the client's answer: a new price is a new estimate. */
export function EstimateSheet({ id, job, onClose }: { id: string; job: string; onClose: () => void }) {
  const { view } = useStore()
  const estimate = view.owner!.estimates.find((e) => e.id === id)
  return estimate?.sent ? <Sent e={estimate} onClose={onClose} /> : <Draft id={id} job={job} onClose={onClose} />
}

function Draft({ id, job, onClose }: { id: string; job: string; onClose: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { save, busy, trouble } = useSave()
  const taxName = view.owner!.settings[0]?.taxName ?? DEFAULTS.taxName
  const owner = view.owner!
  const order = owner.orders.find((o) => o.id === job)!
  const old = owner.estimates.find((e) => e.id === id)
  const last = owner.estimates.filter((e) => e.job === job && e.sent).at(-1)
  const pending = owner.estimates.find((e) => e.job === job && estimateState(e) === 'pending')
  // After a no, the next one is the same work at another price.
  const [what, setWhat] = useState(old?.what ?? (last && last.answer !== 'approved' ? last.what : order.title))
  const [amount, setAmount] = useState(old ? String(old.amount) : '')
  const [tax, setTax] = useState((old ? old.taxRate : owner.settings[0]?.taxRate)?.toString() ?? '')
  const [sent, setSent] = useState(today)
  const estimate = { job, what: what.trim(), amount: Number(amount) || 0, taxRate: tax === '' ? null : Number(tax) }
  const draft = { do: 'saveEstimate' as const, id, estimate }
  return (
    <Sheet
      title={old ? tx('Borrador de estimado', 'Draft estimate') : tx('Nuevo estimado', 'New estimate')} onClose={onClose}
      // Once sent, this sheet turns into the sent one, where it can be printed.
      onSubmit={async () => { if (pending) { if (await save(draft)) onClose() } else await save(draft, { do: 'sendEstimate', id, day: sent }) }}
      footer={<>
        {old && <Button look="quiet" className="mr-auto text-bad" onClick={async () => { if (await save({ do: 'dropEstimate', id })) onClose() }}>{tx('Borrar', 'Delete')}</Button>}
        {!pending && <Button onClick={async (e) => { if ((e.target as HTMLElement).closest('form')!.reportValidity() && await save(draft)) onClose() }}>{tx('Guardar borrador', 'Save draft')}</Button>}
        <Button look="main" type="submit" busy={busy}>{pending ? tx('Guardar borrador', 'Save draft') : tx('Marcar como enviado', 'Mark as sent')}</Button>
      </>}
    >
      <p className="text-soft">{order.number}, {order.title}</p>
      <Field label={tx('Descripción', 'Description')} required lines={4} maxLength={2000} value={what} onChange={(e) => setWhat(e.target.value)} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={tx('Cantidad, $', 'Amount, $')} required type="number" min={0.01} max={9999999} step={0.01} value={amount} onChange={(e) => setAmount(e.target.value)} hint={order.limit === null ? undefined : `${tx('Precio sugerido', 'Suggested price')}: ${usd(order.limit)}`} />
        <Field label={`${taxName}, %`} optional type="number" min={0} max={100} step={0.001} value={tax} onChange={(e) => setTax(e.target.value)} />
      </div>
      <Facts><Fact label={taxName}>{usd(taxOf(estimate))}</Fact><Fact label="Total">{usd(totalOf(estimate))}</Fact></Facts>
      {pending
        ? <p>{tx(`El estimado ${pending.number} todavía espera respuesta. Anota esa respuesta, o retíralo, antes de enviar este.`, `Estimate ${pending.number} is still awaiting an answer. Record the answer, or withdraw it, before you send this one.`)}</p>
        : <Field label={tx('Fecha de envío', 'Date sent')} type="date" required max={today} value={sent} onChange={(e) => setSent(e.target.value)} hint={tx('Swamp no envía el estimado. Al marcarlo recibe su número y lo puedes imprimir. Después no se puede cambiar.', 'Swamp doesn’t send the estimate. Marking it gives it a number, and you can print it. After that it can’t be changed.')} />}
      {trouble}
    </Sheet>
  )
}

function Sent({ e, onClose }: { e: Estimate; onClose: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { estimate: words, withYear } = useLabels()
  const { save, busy, trouble } = useSave()
  const taxName = view.owner!.settings[0]?.taxName ?? DEFAULTS.taxName
  const order = view.owner!.orders.find((o) => o.id === e.job)!
  const [answer, setAnswer] = useState<NonNullable<Estimate['answer']> | ''>('')
  const [day, setDay] = useState(today)
  const [who, setWho] = useState('')
  const [undo, setUndo] = useState(false)
  const submit = async () => {
    if (answer && await save({ do: 'answerEstimate', id: e.id, answer, day, who: answer === 'withdrawn' ? '' : who.trim() })) onClose()
  }
  if (undo) return <Ask title={tx('Deshacer la respuesta', 'Undo the answer')} yes={tx('Deshacer respuesta', 'Undo answer')} action={{ do: 'undoAnswer', id: e.id }} onClose={() => setUndo(false)}>{tx(`El estimado ${e.number} vuelve a esperar respuesta.`, `Estimate ${e.number} goes back to awaiting an answer.`)}{e.answer === 'approved' && order.quote && order.started === e.answered && tx(' El trabajo también vuelve a esperar. Si alguien ya trabajó, no se puede deshacer.', ' The job waits again too. If somebody already worked, it can’t be undone.')}</Ask>
  return (
    <Sheet
      title={`${tx('Estimado', 'Estimate')} ${e.number}`} onClose={onClose} onSubmit={e.answer ? undefined : submit}
      footer={<>
        {e.answer && order.stage !== 'cancelled' && <Button look="quiet" className="mr-auto" onClick={() => setUndo(true)}>{tx('Deshacer respuesta', 'Undo answer')}</Button>}
        {e.answer ? <Button onClick={onClose}>{tx('Cerrar', 'Close')}</Button> : <Button look="main" type="submit" busy={busy}>{tx('Guardar respuesta', 'Save answer')}</Button>}
      </>}
    >
      <p><span className="block whitespace-pre-line">{e.what}</span><span className="block text-sm text-soft">{order.number}, {view.places.find((p) => p.id === order.place)?.name}</span></p>
      <Facts>
        <Fact label="Total">{usd(totalOf(e))}<span className="block text-sm font-normal text-soft">{e.taxRate ? tx(`Incluye ${taxName}: ${usd(taxOf(e))}`, `Includes ${taxName}: ${usd(taxOf(e))}`) : tx('Sin impuesto', 'No tax')}</span></Fact>
        <Fact label={tx('Enviado', 'Sent')}>{withYear(e.sent!)}</Fact>
        <Fact label={tx('Respuesta', 'Answer')}>{words[estimateState(e)]}{e.answered && <span className="block text-sm font-normal text-soft">{withYear(e.answered)}{e.who && `, ${e.who}`}</span>}</Fact>
      </Facts>
      <PrintButton kind="estimate" id={e.id} />
      {!e.answer && <section className="space-y-5"><h3 className="border-b border-line pb-2 font-semibold">{tx('Anotar la respuesta', 'Record the answer')}</h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <Select label={tx('Qué pasó', 'What happened')} required value={answer} onChange={(x) => setAnswer(x.target.value as typeof answer)}>
            <option value="" disabled>{tx('Escoge una', 'Choose one')}</option>
            <option value="approved">{tx('El cliente lo aprobó', 'The customer approved it')}</option>
            <option value="declined">{tx('El cliente no lo aprobó', 'The customer declined it')}</option>
            <option value="withdrawn">{tx('Yo lo retiré', 'I withdrew it')}</option>
          </Select>
          <Field label={tx('Día', 'Day')} type="date" required min={e.sent!} max={today} value={day} onChange={(x) => setDay(x.target.value)} />
        </div>
        {answer !== 'withdrawn' && <Field label={tx('Quién contestó', 'Who answered')} optional maxLength={120} value={who} onChange={(x) => setWho(x.target.value)} />}
        {answer === 'approved' && waiting(order) && <p className="text-sm text-soft">{tx('El trabajo se puede empezar desde ese día.', 'Work can start from that day.')}</p>}
      </section>}
      {trouble}
    </Sheet>
  )
}
