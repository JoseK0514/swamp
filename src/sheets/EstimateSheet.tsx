import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { estimateDraft, MAX } from '../domain/actions'
import { approvalMove } from '../domain/due'
import { answerLine, approvedNow, depositDue, estimateState, finishedOf, pendingOf, priceOf, sum, taxOf, totalOf } from '../domain/money'
import { addDays } from '../domain/time'
import { DEFAULTS, type Estimate } from '../domain/types'
import { waiting } from '../domain/work'
import { titleOf, useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { useDueLimit } from '../screens/job/DateSheet'
import { newId, useStore } from '../store'
import { useSay } from '../ui/bits'
import { Grow } from '../ui/flow'
import { Amount, Ask, Button, Choices, complete, Fact, Facts, Field, Frame, Opened, Over, Select, Sheet, useSave } from '../ui/kit'
import { Theirs, useEstimateDraft } from './draft'
import { Finished, Line, LinkButton, Missing, More, Numbered, PaperMenu, PrintsIn, usePaper, useWhoSees } from './Finished'
import { InvoiceForm } from './InvoiceSheet'

/** A draft can be edited. A finished estimate only takes the client's answer: a new price is a new estimate. `answering` starts at the two answers. The next price and the deposit open in the same place. */
export function EstimateSheet({ id: first, job, onClose, answering }: { id: string; job: string; onClose: () => void; answering?: boolean }) {
  const { view } = useStore()
  const owner = view.owner!
  const [id, setId] = useState(first), [deposit, setDeposit] = useState<{ id: string; estimate: string } | null>(null)
  /** The one that was finished here, so its paper arrives with the big mark. */
  const [mine, setMine] = useState('')
  const estimate = owner.estimates.find((e) => e.id === id)
  // When somebody else finishes the draft, what is written here stays until this owner has read that.
  const [writing, setWriting] = useState(estimate?.sent ? '' : id), next = (id: string) => { setId(id); setWriting(id) }
  return (
    <Frame>
      {deposit ? <InvoiceForm id={deposit.id} job={job} deposit={deposit.estimate} onClose={onClose} />
        : estimate?.sent && writing !== id ? <Sent key={id} e={estimate} fresh={mine === id} onClose={onClose} answering={answering && id === first} onReprice={() => next(owner.estimates.find((e) => e.job === job && !e.sent)?.id ?? newId())} onDeposit={() => setDeposit({ id: owner.invoices.find((i) => i.job === job && !i.sent && i.kind === 'deposit')?.id ?? newId(), estimate: id })} />
        : <Draft key={id} id={id} job={job} onFinish={(ours) => { setMine(ours ? id : ''); setWriting('') }} onClose={onClose} />}
    </Frame>
  )
}

function Draft({ id, job, onFinish, onClose }: { id: string; job: string; onFinish: (mine: boolean) => void; onClose: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { short } = useLabels()
  const { save, trouble, clear } = useSave()
  const say = useSay()
  const owner = view.owner!
  const taxName = owner.settings[0]?.taxName ?? DEFAULTS.taxName
  const order = owner.orders.find((o) => o.id === job)!
  const old = owner.estimates.find((e) => e.id === id)
  const last = finishedOf(owner, job).at(-1), was = last && estimateState(owner.estimates, last, today), pending = pendingOf(owner, job, today)
  const approved = approvedNow(owner, job)
  // Without a yes, the next one is the same work at another price. An old price that nobody changed would go out by mistake, so only an expired one comes too.
  const again = last && was !== 'approved' ? last : undefined, start = old ?? again
  const [what, setWhat] = useState(start?.what ?? order.title)
  const [amount, setAmount] = useState((old ? old.amount || null : was === 'expired' ? last!.amount : null)?.toFixed(2) ?? '')
  const [tax, setTax] = useState((start ? start.taxRate : owner.settings[0]?.taxRate)?.toString() ?? '')
  const [deposit, setDeposit] = useState(start?.deposit?.toFixed(2) ?? '')
  const [sent, setSent] = useState(today)
  /** Thirty days after its date, until somebody chooses another one. */
  const [chosen, setChosen] = useState(old?.until ?? null), until = chosen ?? addDays(sent || today, 30)
  /** After an approval: what this price does with the one before. Nothing is chosen for the owner, and only finishing needs it. */
  const [is, setIs] = useState<'replaces' | 'extra' | ''>(!approved.length || !old?.replaces ? '' : old.replaces.length ? 'replaces' : 'extra'), [finishing, setFinishing] = useState(false)
  const estimate = { job, what: what.trim(), amount: Number(amount) || 0, taxRate: tax === '' ? null : Number(tax), until: chosen, deposit: Number(deposit) || null, replaces: is === 'replaces' ? approved.map((e) => e.id) : is === 'extra' ? [] : null }
  const draft = estimateDraft(estimate), { other, ended, gone, was: known, drops, finishing: leaves, finished, take } = useEstimateDraft(old, draft, onFinish)
  const total = totalOf(estimate), price = priceOf(owner, job)
  const finish = async () => { leaves(); if (await save({ do: 'sendEstimate', id, estimate: { ...estimate, until }, day: sent, total, from: old ? totalOf(old) : null, was: known() })) finished() }
  const keep = () => save({ do: 'saveEstimate', id, estimate, was: known() })
  /** What somebody else saved takes the place of what is written here. */
  const use = () => { if (!old) return; setWhat(old.what); setAmount(old.amount ? old.amount.toFixed(2) : ''); setTax(old.taxRate?.toString() ?? ''); setDeposit(old.deposit?.toFixed(2) ?? ''); setChosen(old.until); setIs(!approved.length || !old.replaces ? '' : old.replaces.length ? 'replaces' : 'extra'); take(); clear() }
  // Also when the answer got lost and the page finds out later.
  useEffect(() => { if (gone) { onClose(); say(tx('Borrador borrado', 'Draft deleted')) } }, [gone])
  return (
    <Sheet
      title={old ? tx('Borrador de estimado', 'Draft estimate') : tx('Nuevo estimado', 'New estimate')} onClose={onClose}
      // Enter does nothing here: finishing cannot be undone. Then the finished one takes this place.
      note={ended ? undefined : <><Missing keep={!!old || estimate.amount > 0 || estimate.what !== (again?.what ?? order.title) ? keep : undefined} /><p>{tx('Recibe su número y ya no cambia. Después lo compartes.', 'It gets its number and can’t change after this. Then you share it.') + (pending ? tx(` Toma el lugar de ${pending.number}. Ese enlace ya no se podrá aprobar.`, ` It takes the place of ${pending.number}. That link can no longer be approved.`) : '')}</p></>}
      footer={ended ? <><Button onClick={onClose}>{tx('Cerrar', 'Close')}</Button><Button look="main" onClick={() => onFinish(false)}>{tx(`Ver ${ended.row.number}`, `See ${ended.row.number}`)}</Button></> : <>
        {old && <Button look="quiet" className="mr-auto text-bad" onClick={() => void save({ do: 'dropEstimate', id, was: drops() })}>{tx('Borrar', 'Delete')}</Button>}
        <Button onClick={async (e) => { flushSync(() => setFinishing(false)); if (!complete(e) || !await keep()) return; onClose(); say(tx('Borrador guardado', 'Draft saved')) }}>{tx('Guardar borrador', 'Save draft')}</Button>
        <Button look="main" onClick={async (e) => { flushSync(() => setFinishing(true)); if (complete(e)) await finish() }}>{tx('Terminar estimado', 'Finish estimate')}</Button>
      </>}
    >
      <p className="text-soft">{titleOf(order)}</p>
      {was === 'changes' && <p className="whitespace-pre-line">{tx('Pidieron este cambio:', 'They asked for this change:')} “{last!.said}”</p>}
      <Field label={tx('Descripción', 'Description')} required missing={tx('Escribe qué incluye.', 'Write what it covers.')} lines={4} maxLength={MAX.bill} value={what} onChange={(e) => setWhat(e.target.value)} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Amount label={tx('Precio, $', 'Price, $')} required missing={tx('Escribe el precio.', 'Enter the price.')} min={0.01} max={MAX.money} value={amount} onValue={setAmount} hint={again ? tx(`${again.number} era por ${usd(again.amount)}`, `${again.number} was for ${usd(again.amount)}`) + (again.taxRate ? tx(', sin impuesto', ', before tax') : '') : undefined} offer={again ? null : order.limit} />
        <Amount label={`${taxName}, %`} optional max={100} places={3} value={tax} onValue={setTax} />
        <Amount label={tx('Depósito para empezar, $', 'Deposit to start, $')} optional min={0.01} max={total || MAX.money} value={deposit} onValue={setDeposit} />
      </div>
      <Grow><Facts><Fact label={taxName}>{usd(taxOf(estimate))}</Fact><Fact label="Total">{usd(total)}</Fact>{!!estimate.deposit && estimate.deposit <= total && <Fact label={tx('Después del depósito', 'After the deposit')}>{usd(sum([total, -estimate.deposit]))}</Fact>}</Facts></Grow>
      {price !== null && <Choices label={tx('¿Qué es este precio?', 'What is this price?')} optional={!finishing} missing={tx('Escoge si reemplaza o se suma.', 'Choose if it replaces or adds up.')} className="sm:grid-cols-2" value={is} onChange={setIs} items={[
        { id: 'replaces', name: tx('Reemplaza el aprobado', 'Replaces the approved one'), about: tx(`El trabajo costará ${usd(total)}`, `The job will cost ${usd(total)}`) },
        { id: 'extra', name: tx('Es trabajo extra', 'It is extra work'), about: tx('Se suma: ', 'It adds up: ') + `${usd(price)} + ${usd(total)} = ${usd(sum([price, total]))}` },
      ]} />}
      <More summary={`${sent === today ? tx('Fecha de hoy', 'Dated today') : sent ? tx(`Fecha del ${short(sent)}`, `Dated ${short(sent)}`) : ''}, ${until ? `${tx('válido hasta el', 'valid until')} ${short(until)}` : tx('sin último día', 'no last day')}`}>
        <Field label={tx('Fecha', 'Date')} type="date" required max={today} value={sent} onChange={(e) => setSent(e.target.value)} />
        <Field label={tx('Válido hasta', 'Valid until')} type="date" required min={sent} value={chosen ?? until} onChange={(e) => setChosen(e.target.value)} />
      </More>
      <PrintsIn place={order.place} />
      <Theirs mine={draft} other={other} ended={ended} onUse={use} />
      {/* The notice above says it already. */}
      {other === undefined && !ended && trouble}
    </Sheet>
  )
}

function Sent({ e, fresh, onClose, answering = false, onReprice, onDeposit }: { e: Estimate; fresh: boolean; onClose: () => void; answering?: boolean; onReprice: () => void; onDeposit: () => void }) {
  const { view, today, send } = useStore()
  const { tx } = useLang()
  const { short } = useLabels()
  const { save, busy, trouble } = useSave()
  const say = useSay()
  const { owner, order, paper, link } = usePaper(e)
  const who = useWhoSees(paper)
  const taxName = e.paper?.tax?.name ?? owner.settings[0]?.taxName ?? DEFAULTS.taxName
  const state = estimateState(owner.estimates, e, today), live = order.stage !== 'cancelled', waits = live && (state === 'pending' || state === 'expired')
  const [open, setOpen] = useState(false)
  /** The answer that the owner had in front when asking to take it back. */
  const [undo, setUndo] = useState<{ line: string | null } | null>(null)
  /** The answer that just left. The estimate says next which one it has. */
  const [sent, setSent] = useState<{ answer: NonNullable<Estimate['answer']>; refused: boolean; settled: boolean } | null>(null)
  const [other, setOther] = useState(false)
  const reply = async (answer: NonNullable<Estimate['answer']>, more: { day?: string; who?: string; said?: string; due?: string | null } = {}) => {
    const settled = !!order.settled
    let refused = false
    const saved = await save(async () => { const why = await send({ do: 'answerEstimate', id: e.id, answer, day: today, who: '', ...more }); refused = why === 'locked'; return refused ? null : why })
    if (saved) setSent({ answer, refused, settled })
  }
  useEffect(() => {
    if (!sent) return
    setSent(null)
    if (sent.refused) return e.answer ? setOther(true) : say.fail('locked')
    onClose()
    // Taking back the customer's own answer is another question.
    if (e.linkAt) return say(sent.answer === 'approved' ? tx(`${e.who} ya lo aprobó por el enlace.`, `${e.who} already approved it by link.`) : tx('El cliente ya había contestado lo mismo por el enlace.', 'The customer had already given that answer by link.'))
    say({ approved: tx('Aprobado', 'Approved'), declined: tx('No aprobado', 'Declined'), changes: tx('Cambio anotado', 'Change noted'), withdrawn: tx('Estimado retirado', 'Estimate withdrawn') }[sent.answer], [{ do: 'undoAnswer', id: e.id, line: answerLine(owner, e) }, ...(sent.settled ? [{ do: 'settleOrder', id: order.id, settled: true } as const] : [])], sent.answer === 'approved' ? <><Numbered name={tx('Estimado', 'Estimate')} number={e.number} />, {usd(totalOf(e))}</> : undefined)
  }, [sent])
  // Whoever has this open has seen what the customer said.
  useEffect(() => { if (e.unseen) void send({ do: 'seeAnswer', id: e.id }) }, [e.unseen])
  const answers = useRef<HTMLElement>(null)
  useEffect(() => { if (!answering) return; const next = requestAnimationFrame(() => answers.current?.focus()); return () => cancelAnimationFrame(next) }, [])
  const moved = approvalMove(view, order, e)
  const newest = finishedOf(owner, e.job).at(-1)?.id === e.id, undoes = live && !!e.answer && newest
  const deposit = live && state === 'approved' && depositDue(owner, e.job)?.id === e.id
  const reprices = live && newest && (state === 'changes' || state === 'declined' || state === 'expired')
  const shares = live && state === 'pending' && !open
  const [form, setForm] = useState<AnswerForm>({ answer: '', day: today, who: '', said: '', due: order.due ?? '' }), [old] = useState(order.due)
  /** Opens the fields. Asking for a change needs its words. */
  const write = (answer: AnswerForm['answer']) => { setForm({ ...form, answer }); setOpen(true) }
  const submit = () => { if (form.answer) void reply(form.answer, { day: form.day, who: form.who.trim(), said: form.answer === 'approved' ? '' : form.said.trim(), ...(form.answer === 'approved' && (form.due || null) !== old && { due: form.due || null }) }) }
  return (
    <><Sheet
      title={<Numbered name={tx('Estimado', 'Estimate')} number={e.number} />} onClose={onClose} onSubmit={open && waits ? submit : undefined} note={shares && link ? who : undefined}
      footer={<>
        <PaperMenu row={e}>
          {undoes && !(state === 'changes' || state === 'declined') && <DropdownMenuItem onSelect={() => setUndo({ line: answerLine(owner, e) })}>{tx('Deshacer respuesta', 'Undo answer')}</DropdownMenuItem>}
          {waits && <DropdownMenuItem variant="destructive" onSelect={() => void reply('withdrawn')}>{tx('Retirar', 'Withdraw')}</DropdownMenuItem>}
        </PaperMenu>
        {open && waits ? <><Button onClick={() => setOpen(false)}>{tx('Volver', 'Go back')}</Button><Button key="save" look="main" type="submit" busy={busy}>{tx('Guardar respuesta', 'Save answer')}</Button></> : <>
          {undoes && (state === 'changes' || state === 'declined') && <Button onClick={() => setUndo({ line: answerLine(owner, e) })}>{tx('Deshacer respuesta', 'Undo answer')}</Button>}
          {/* On this side, so the button that was pressed stays under the finger. */}
          {shares && link?.shared && <Button onClick={onClose}>{tx('Cerrar', 'Close')}</Button>}
          {shares && <LinkButton key="link" row={e} look={link?.shared ? 'plain' : 'main'} />}
          {reprices ? <Button look="main" onClick={onReprice}>{tx('Hacer precio nuevo', 'Make a new price')}</Button> : deposit ? <Button look="main" onClick={onDeposit}>{tx('Pedir el depósito', 'Ask for the deposit')}</Button> : !shares && <Button onClick={onClose}>{tx('Cerrar', 'Close')}</Button>}
        </>}
      </>}
    >
      <Grow show>{other && <p role="alert" className="font-medium">{tx('Ya había una respuesta. Mírala aquí.', 'There was already an answer. See it here.')}</p>}</Grow>
      <Finished row={e} fresh={fresh} amount={totalOf(e)} lines={<>
        {!!e.taxRate && <Line name={tx(`Incluye ${taxName}`, `Includes ${taxName}`)}>{usd(taxOf(e))}</Line>}
        {!!e.deposit && <Line name={tx('Depósito para empezar', 'Deposit to start')}>{usd(e.deposit)}</Line>}
      </>}>
        <Grow>{waits && !open && <section ref={answers} tabIndex={-1} aria-labelledby="answers" className="outline-none">
          <h3 id="answers" className="mb-2 font-semibold">{tx('¿Qué dijo el cliente?', 'What did the customer say?')}</h3>
          <div className="grid grid-cols-2 gap-2 max-[19rem]:grid-cols-1 *:h-auto *:min-h-9 *:whitespace-normal pointer-coarse:*:min-h-11"><Button onClick={() => reply('approved')}>{tx('Aprobado', 'Approved')}</Button><Button onClick={() => reply('declined')}>{tx('No aprobado', 'Declined')}</Button><Button className="col-span-full" onClick={() => write('changes')}>{tx('Pidió un cambio', 'Asked for a change')}</Button></div>
          <Button look="quiet" size="sm" className="mt-1 -ml-3 h-auto text-left whitespace-normal text-brand pointer-coarse:min-h-11" onClick={() => write('')}>{tx('Otro día u otra persona', 'Another day or person')}</Button>
        </section>}</Grow>
        <Grow show>{waits && open && <AnswerFields e={e} form={form} set={setForm} was={old} />}</Grow>
      </Finished>
      {trouble}
    </Sheet>
    {undo && <Over><Ask title={tx('Deshacer la respuesta', 'Undo the answer')} yes={tx('Deshacer respuesta', 'Undo answer')} action={{ do: 'undoAnswer', id: e.id, ...undo }} onClose={() => setUndo(null)}>{e.linkAt && link ? tx('El estimado queda sin respuesta y el cliente puede contestar otra vez.', 'The estimate goes back to having no answer, and the customer can answer again.') : tx(`El estimado ${e.number} queda otra vez sin respuesta.`, `Estimate ${e.number} goes back to having no answer.`)}{moved && (moved.from ? tx(` La fecha del trabajo vuelve a ser el ${short(moved.from)}.`, ` The date of the job goes back to ${short(moved.from)}.`) : tx(' El trabajo queda otra vez sin fecha.', ' The job has no date again.'))}{e.answer === 'approved' && order.quote && order.started === e.answered && tx(' El trabajo también vuelve a esperar. Si alguien ya trabajó, no se puede deshacer.', ' The job waits again too. If somebody already worked, it can’t be undone.')}</Ask></Over>}
    </>
  )
}

interface AnswerForm { answer: 'approved' | 'changes' | 'declined' | ''; day: string; who: string; said: string; due: string }
/** What they want to change, or an answer of another day or person. */
function AnswerFields({ e, form, set, was }: { e: Estimate; form: AnswerForm; set: (form: AnswerForm) => void; was: string | null }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const order = view.owner!.orders.find((o) => o.id === e.job)!, limit = useDueLimit(order)
  const { answer, day, who, said, due } = form
  return (
    <Opened title={tx('Anotar la respuesta', 'Record the answer')}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Select label={tx('Qué dijo', 'What they said')} required missing={tx('Escoge qué dijo.', 'Choose what they said.')} value={answer} onChange={(x) => set({ ...form, answer: x.target.value as AnswerForm['answer'] })}>
          <option value="" disabled>{tx('Escoge una', 'Choose one')}</option>
          <option value="approved">{tx('Aprobado', 'Approved')}</option>
          <option value="changes">{tx('Pidió un cambio', 'Asked for a change')}</option>
          <option value="declined">{tx('No aprobado', 'Declined')}</option>
        </Select>
        <Field label={tx('Día', 'Day')} type="date" required min={e.sent!} max={today} value={day} onChange={(x) => set({ ...form, day: x.target.value })} />
      </div>
      <Grow>{(answer === 'changes' || answer === 'declined') && <Field label={answer === 'changes' ? tx('Qué quiere cambiar', 'What they want to change') : tx('Por qué', 'Why')} required={answer === 'changes'} optional={answer === 'declined'} missing={tx('Escribe qué quiere cambiar.', 'Write what they want to change.')} lines={3} maxLength={MAX.said} value={said} onChange={(x) => set({ ...form, said: x.target.value })} />}</Grow>
      <Field label={tx('Quién contestó', 'Who answered')} optional maxLength={MAX.who} value={who} onChange={(x) => set({ ...form, who: x.target.value })} />
      {/* The promise is made now. A date that nobody touches does not travel, so the job keeps the one it has. */}
      <Grow>{answer === 'approved' && waiting(order) && <Field label={tx('Fecha límite', 'Due date')} type="date" optional wrong={limit(due)} hint={due && due === was && due < today ? tx('Ese día ya pasó. Pon el nuevo.', 'That day has passed. Set the new one.') : undefined} value={due} onChange={(x) => set({ ...form, due: x.target.value })} />}</Grow>
    </Opened>
  )
}
