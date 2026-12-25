import { useState } from 'react'
import { MAX } from '../domain/actions'
import { approvalMove } from '../domain/due'
import { estimateState, taxOf, totalOf } from '../domain/money'
import { DEFAULTS, type Estimate } from '../domain/types'
import { waiting } from '../domain/work'
import { titleOf, useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { useDueLimit } from '../screens/job/DateSheet'
import { useStore } from '../store'
import { useSay } from '../ui/bits'
import { Ask, Button, complete, Fact, Facts, Field, Frame, Opened, Over, Select, Sheet, useSave } from '../ui/kit'
import { printable, PrintButton } from '../ui/Paper'

/** A draft can be edited. A finished estimate only takes the client's answer: a new price is a new estimate. `answering` opens those fields at once. */
export function EstimateSheet({ id, job, onClose, answering }: { id: string; job: string; onClose: () => void; answering?: boolean }) {
  const { view } = useStore()
  const estimate = view.owner!.estimates.find((e) => e.id === id)
  return <Frame>{estimate?.sent ? <Sent e={estimate} onClose={onClose} answering={answering} /> : <Draft id={id} job={job} onClose={onClose} />}</Frame>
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
  const [amount, setAmount] = useState(old?.amount.toFixed(2) ?? '')
  const [tax, setTax] = useState((old ? old.taxRate : owner.settings[0]?.taxRate)?.toString() ?? '')
  const [sent, setSent] = useState(today)
  const estimate = { job, what: what.trim(), amount: Number(amount) || 0, taxRate: tax === '' ? null : Number(tax) }
  const draft = { do: 'saveEstimate' as const, id, estimate }
  return (
    <Sheet
      title={old ? tx('Borrador de estimado', 'Draft estimate') : tx('Nuevo estimado', 'New estimate')} onClose={onClose}
      // Enter does nothing here: finishing cannot be undone. Then the finished one takes this place.
      note={pending ? undefined : tx('Recibe su número y ya no cambia. Lo imprimes o guardas el PDF y lo envías tú.', 'It gets its number and can’t change after this. You print it or save the PDF and send it yourself.')}
      footer={<>
        {old && <Button look="quiet" className="mr-auto text-bad" onClick={async () => { if (await save({ do: 'dropEstimate', id })) onClose() }}>{tx('Borrar', 'Delete')}</Button>}
        <Button look={pending ? 'main' : 'plain'} onClick={async (e) => { if (complete(e) && await save(draft)) onClose() }}>{tx('Guardar borrador', 'Save draft')}</Button>
        {!pending && <Button look="main" busy={busy} onClick={async (e) => { if (complete(e)) await save(draft, { do: 'sendEstimate', id, day: sent }) }}>{tx('Terminar estimado', 'Finish estimate')}</Button>}
      </>}
    >
      <p className="text-soft">{titleOf(order)}</p>
      <Field label={tx('Descripción', 'Description')} required missing={tx('Escribe qué incluye.', 'Write what it covers.')} lines={4} maxLength={MAX.bill} value={what} onChange={(e) => setWhat(e.target.value)} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={tx('Precio, $', 'Price, $')} required missing={tx('Escribe el precio.', 'Enter the price.')} type="number" min={0.01} max={MAX.money} step={0.01} value={amount} onChange={(e) => setAmount(e.target.value)} hint={order.limit === null ? undefined : `${tx('Precio sugerido', 'Suggested price')}: ${usd(order.limit)}`} />
        <Field label={`${taxName}, %`} optional type="number" min={0} max={100} step={0.001} value={tax} onChange={(e) => setTax(e.target.value)} />
      </div>
      <Facts><Fact label={taxName}>{usd(taxOf(estimate))}</Fact><Fact label="Total">{usd(totalOf(estimate))}</Fact></Facts>
      {pending
        ? <p>{tx(`El estimado ${pending.number} no tiene respuesta. Anótala antes de terminar este.`, `Estimate ${pending.number} has no answer yet. Record it before you finish this one.`)}</p>
        : <Field label={tx('Fecha', 'Date')} type="date" required max={today} value={sent} onChange={(e) => setSent(e.target.value)} />}
      {trouble}
    </Sheet>
  )
}

function Sent({ e, onClose, answering = false }: { e: Estimate; onClose: () => void; answering?: boolean }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { estimate: words, withYear, short } = useLabels()
  const { save, busy, trouble } = useSave()
  const taxName = view.owner!.settings[0]?.taxName ?? DEFAULTS.taxName
  const order = view.owner!.orders.find((o) => o.id === e.job)!
  const say = useSay()
  const [open, setOpen] = useState(answering && !e.answer)
  const [answer, setAnswer] = useState<NonNullable<Estimate['answer']> | ''>('')
  const [day, setDay] = useState(today)
  const [who, setWho] = useState('')
  const [due, setDue] = useState(order.due ?? '')
  const [old] = useState(order.due), limit = useDueLimit(order)
  const [undo, setUndo] = useState(false)
  const moved = approvalMove(view, order, e)
  const submit = async () => {
    const { settled } = order
    if (!answer || !await save({ do: 'answerEstimate', id: e.id, answer, day, who: answer === 'withdrawn' ? '' : who.trim(), ...((due || null) !== old && { due: due || null }) })) return
    onClose()
    say(tx('Respuesta guardada', 'Answer saved'), [{ do: 'undoAnswer', id: e.id }, ...(settled ? [{ do: 'settleOrder', id: order.id, settled: true } as const] : [])])
  }
  return (
    <><Sheet
      title={`${tx('Estimado', 'Estimate')} ${e.number}`} onClose={onClose} onSubmit={open ? submit : undefined}
      footer={<>
        {e.answer && order.stage !== 'cancelled' && <Button look="quiet" className="mr-auto" onClick={() => setUndo(true)}>{tx('Deshacer respuesta', 'Undo answer')}</Button>}
        {!e.answer && !open && <Button onClick={() => setOpen(true)}>{tx('Anotar la respuesta', 'Record the answer')}</Button>}
        {printable(e) ? <PrintButton kind="estimate" id={e.id} look={open ? 'plain' : 'main'} /> : <Button onClick={onClose}>{tx('Cerrar', 'Close')}</Button>}
        {open && <Button look="main" type="submit" busy={busy}>{tx('Guardar respuesta', 'Save answer')}</Button>}
      </>}
    >
      <p><span className="block whitespace-pre-line">{e.what}</span><span className="block text-sm text-soft">{[order.number, view.places.find((p) => p.id === order.place)?.name].filter(Boolean).join(', ')}</span></p>
      <Facts>
        <Fact label="Total">{usd(totalOf(e))}<span className="block text-sm font-normal text-soft">{e.taxRate ? tx(`Incluye ${taxName}: ${usd(taxOf(e))}`, `Includes ${taxName}: ${usd(taxOf(e))}`) : tx('Sin impuesto', 'No tax')}</span></Fact>
        <Fact label={tx('Fecha', 'Date')}>{withYear(e.sent!)}</Fact>
        <Fact label={tx('Respuesta', 'Answer')}>{words[estimateState(e)]}{e.answered && <span className="block text-sm font-normal text-soft">{withYear(e.answered)}{e.who && `, ${e.who}`}</span>}</Fact>
      </Facts>
      {open && <Opened title={tx('Anotar la respuesta', 'Record the answer')}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Select label={tx('Qué pasó', 'What happened')} required missing={tx('Escoge qué pasó.', 'Choose what happened.')} value={answer} onChange={(x) => setAnswer(x.target.value as typeof answer)}>
            <option value="" disabled>{tx('Escoge una', 'Choose one')}</option>
            <option value="approved">{tx('El cliente lo aprobó', 'The customer approved it')}</option>
            <option value="declined">{tx('El cliente no lo aprobó', 'The customer declined it')}</option>
            <option value="withdrawn">{tx('Yo lo retiré', 'I withdrew it')}</option>
          </Select>
          <Field label={tx('Día', 'Day')} type="date" required min={e.sent!} max={today} value={day} onChange={(x) => setDay(x.target.value)} />
        </div>
        {answer !== 'withdrawn' && <Field label={tx('Quién contestó', 'Who answered')} optional maxLength={MAX.who} value={who} onChange={(x) => setWho(x.target.value)} />}
        {/* The promise is made now. A date that nobody touches does not travel, so the job keeps the one it has. */}
        {answer === 'approved' && waiting(order) && <Field label={tx('Fecha límite', 'Due date')} type="date" optional wrong={limit(due)} hint={due && due === old && due < today ? tx('Ese día ya pasó. Pon el nuevo.', 'That day has passed. Set the new one.') : undefined} value={due} onChange={(x) => setDue(x.target.value)} />}
      </Opened>}
      {trouble}
    </Sheet>
    {undo && <Over><Ask title={tx('Deshacer la respuesta', 'Undo the answer')} yes={tx('Deshacer respuesta', 'Undo answer')} action={{ do: 'undoAnswer', id: e.id }} onClose={() => setUndo(false)}>{tx(`El estimado ${e.number} queda otra vez sin respuesta.`, `Estimate ${e.number} goes back to having no answer.`)}{moved && (moved.from ? tx(` La fecha del trabajo vuelve a ser el ${short(moved.from)}.`, ` The date of the job goes back to ${short(moved.from)}.`) : tx(' El trabajo queda otra vez sin fecha.', ' The job has no date again.'))}{e.answer === 'approved' && order.quote && order.started === e.answered && tx(' El trabajo también vuelve a esperar. Si alguien ya trabajó, no se puede deshacer.', ' The job waits again too. If somebody already worked, it can’t be undone.')}</Ask></Over>}
    </>
  )
}
