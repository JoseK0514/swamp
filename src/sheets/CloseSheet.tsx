import { useState } from 'react'
import { balanceOf, liveOf, moneyOf, paidOf, pendingOf, sum } from '../domain/money'
import type { Invoice } from '../domain/types'
import { titleOf, usd } from '../labels'
import { useLang } from '../lang'
import { useStore } from '../store'
import { useSay } from '../ui/bits'
import { Button, Fact, Facts, Sheet, useSave } from '../ui/kit'

/** The one way to end a job that has invoices: what was paid stays, nobody asks for the rest, and the job closes. It opens from the job and from an invoice. */
export function CloseSheet({ job: id, onClose, onDone }: { job: string; onClose: () => void; onDone?: () => void }) {
  const { view, today } = useStore()
  const { lang, tx } = useLang()
  const { save, busy, trouble } = useSave()
  const say = useSay()
  const owner = view.owner!
  const read = () => {
    const o = owner.orders.find((x) => x.id === id)!, unpaid = liveOf(owner, id).filter((i) => balanceOf(owner.payments, i) > 0), part = (i: Invoice) => paidOf(owner.payments, i.id) > 0
    return { ...moneyOf(owner, o), stage: o.stage, title: titleOf(o), closes: unpaid.filter(part), voided: unpaid.filter((i) => !part(i)), pending: o.stage !== 'done' && !!pendingOf(owner, id, today) }
  }
  /** What they accepted. It stays on the screen while it is saved and while the sheet leaves. */
  const [accepted, accept] = useState<ReturnType<typeof read> | null>(null)
  const { paid, returned, owed, stage, title, closes, voided, pending } = accepted ?? read(), kept = sum([paid, -returned])
  const ends = stage !== 'done' && stage !== 'cancelled', close = tx('Cerrar con lo pagado', 'Close with what was paid')
  const listed = (rows: Invoice[]) => new Intl.ListFormat(lang === 'es' ? 'es-US' : 'en-US').format(rows.map((i) => i.number!)), one = (rows: Invoice[]) => rows.length === 1
  const finish = async () => {
    accept(read())
    if (!await save({ do: 'closeOrder', id, seen: { paid, owed } })) return accept(null)
    onClose()
    onDone?.()
    say(ends ? tx('Trabajo cancelado', 'Job cancelled') : tx('Cerrado con lo pagado', 'Closed with what was paid'), undefined, kept > 0 ? tx(`${usd(kept)} sigue anotado`, `${usd(kept)} stays recorded`) : undefined)
  }
  return (
    <Sheet title={ends ? tx('Cancelar el trabajo', 'Cancel the job') : close} onClose={onClose} onSubmit={() => void finish()} footer={<><Button onClick={() => { if (!busy) onClose() }}>{tx('Volver', 'Go back')}</Button><Button look="danger" type="submit" busy={busy}>{ends ? tx('Cancelar trabajo', 'Cancel job') : close}</Button></>}>
      <p className="text-soft">{title}</p>
      <Facts>
        {paid > 0 && <Fact label={tx('Pagado, sigue anotado', 'Paid, stays recorded')}>{usd(paid)}</Fact>}
        {returned > 0 && <Fact label={tx('Ya devuelto', 'Already returned')}>{usd(returned)}</Fact>}
        {owed > 0 && <Fact label={tx('Ya no se pide', 'No longer asked for')}>{usd(owed)}</Fact>}
      </Facts>
      <div className="space-y-2">
        {closes.length > 0 && <p>{one(closes) ? tx(`La factura ${listed(closes)} se cierra con lo pagado.`, `Invoice ${listed(closes)} closes with what was paid.`) : tx(`Las facturas ${listed(closes)} se cierran con lo pagado.`, `Invoices ${listed(closes)} close with what was paid.`)}</p>}
        {voided.length > 0 && <p>{one(voided) ? tx(`La factura ${listed(voided)} se anula.`, `Invoice ${listed(voided)} is voided.`) : tx(`Las facturas ${listed(voided)} se anulan.`, `Invoices ${listed(voided)} are voided.`)}</p>}
        {owed > 0 && <p>{tx('El enlace del cliente dirá que no tiene que pagar más. Esto no se puede deshacer.', 'The customer’s link will say that nothing more is due. This can’t be undone.')}</p>}
        <p>{ends ? tx('El equipo deja de ver el trabajo. Puedes abrirlo otra vez.', 'The crew stops seeing the job. You can reopen it later.') : stage === 'done' ? tx('El trabajo sigue terminado y no queda nada por facturar.', 'The job stays done, with nothing left to bill.') : tx('El trabajo sigue cancelado.', 'The job stays cancelled.')}{pending && tx(' El estimado sin respuesta se retira.', ' This also withdraws the unanswered estimate.')}</p>
        {kept > 0 && <p>{tx('Si le devuelves dinero, anótalo después en la factura.', 'If you give money back, record it on the invoice afterwards.')}</p>}
      </div>
      {trouble}
    </Sheet>
  )
}
