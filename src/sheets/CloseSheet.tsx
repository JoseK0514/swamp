import { useState } from 'react'
import { closingOf, moneyOf, pendingOf, sum, toPayOf } from '../domain/money'
import type { Invoice } from '../domain/types'
import { titleOf, usd } from '../labels'
import { useLang } from '../lang'
import { useStore } from '../store'
import { useSay } from '../ui/bits'
import { Button, Fact, Facts, Sheet, useSave } from '../ui/kit'

/** The one way to end a job that has invoices: what was paid stays, nobody asks for the rest, and the job closes. It opens from the job and from an invoice. */
export function CloseSheet({ job: id, onClose, onDone }: { job: string; onClose: () => void; onDone?: () => void }) {
  const { view, today, latest } = useStore()
  const { lang, tx } = useLang()
  const { save, busy, trouble } = useSave()
  const say = useSay()
  const owner = view.owner!
  const read = () => {
    const o = owner.orders.find((x) => x.id === id)!, { closes, voids } = closingOf(owner, id), estimate = pendingOf(owner, id, today)?.id ?? null
    return { ...moneyOf(owner, o), stage: o.stage, title: titleOf(o), closes, voids, estimate, pending: o.stage !== 'done' && !!estimate }
  }
  /** What they accepted. It stays on the screen while it is saved and while the sheet leaves. */
  const [accepted, accept] = useState<ReturnType<typeof read> | null>(null)
  const { paid, returned, owed, stage, title, closes, voids, pending } = accepted ?? read(), kept = sum([paid, -returned])
  const ends = stage !== 'done' && stage !== 'cancelled', close = tx('Cerrar con lo pagado', 'Close with what was paid')
  const listed = (rows: Invoice[]) => new Intl.ListFormat(lang === 'es' ? 'es-US' : 'en-US').format(rows.map((i) => i.number!)), one = (rows: Invoice[]) => rows.length === 1
  /** They end too, and nobody owed anything on them. */
  const covered = [...closes, ...voids].filter((i) => toPayOf(i) <= 0)
  const finish = async () => {
    const now = read(), ids = (rows: Invoice[]) => rows.map((i) => i.id)
    accept(now)
    // Something else happened to the job: nothing is saved, and this asks again with what is there now.
    if (!await save({ do: 'closeOrder', id, seen: { paid: now.paid, owed: now.owed, returned: now.returned, stage: now.stage, closes: ids(now.closes), voids: ids(now.voids), estimate: now.estimate } })) return accept(null)
    // What really happened, because after a lost answer the job can be somewhere else.
    const ends = now.stage !== 'done' && now.stage !== 'cancelled' && latest().owner!.orders.find((x) => x.id === id)?.stage === 'cancelled'
    onClose()
    onDone?.()
    say(ends ? tx('Trabajo cancelado', 'Job cancelled') : tx('Cerrado con lo pagado', 'Closed with what was paid'), undefined, sum([now.paid, -now.returned]) > 0 ? tx(`${usd(sum([now.paid, -now.returned]))} sigue anotado`, `${usd(sum([now.paid, -now.returned]))} stays recorded`) : undefined)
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
        {voids.length > 0 && <p>{one(voids) ? tx(`La factura ${listed(voids)} se anula.`, `Invoice ${listed(voids)} is voided.`) : tx(`Las facturas ${listed(voids)} se anulan.`, `Invoices ${listed(voids)} are voided.`)}</p>}
        {covered.length > 0 && <p>{one(covered) ? tx(`${listed(covered)} no pedía nada porque resta un depósito que ya nadie pagará.`, `${listed(covered)} asked for nothing because it subtracts a deposit that nobody will pay now.`) : tx(`${listed(covered)} no pedían nada porque restan un depósito que ya nadie pagará.`, `${listed(covered)} asked for nothing because they subtract a deposit that nobody will pay now.`)}</p>}
        {owed > 0 && <p>{tx('El enlace del cliente dirá que no tiene que pagar más. Esto no se puede deshacer.', 'The customer’s link will say that nothing more is due. This can’t be undone.')}</p>}
        <p>{ends ? tx('El equipo deja de ver el trabajo. Puedes abrirlo otra vez.', 'The crew stops seeing the job. You can reopen it later.') : stage === 'done' ? tx('El trabajo sigue terminado y no queda nada por facturar.', 'The job stays done, with nothing left to bill.') : tx('El trabajo sigue cancelado.', 'The job stays cancelled.')}{pending && tx(' El estimado sin respuesta se retira.', ' This also withdraws the unanswered estimate.')}</p>
        {kept > 0 && <p>{tx('Si le devuelves dinero, anótalo después en la factura.', 'If you give money back, record it on the invoice afterwards.')}</p>}
      </div>
      {trouble}
    </Sheet>
  )
}
