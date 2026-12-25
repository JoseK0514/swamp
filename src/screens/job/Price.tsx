import { LockSimpleIcon, PlusIcon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { Button as Base } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { depositRoom, balanceOf, billedOf, moneyOf, paidOf, toBill, totalOf } from '../../domain/money'
import { isOpen } from '../../domain/work'
import { usd } from '../../labels'
import { useLang } from '../../lang'
import { cn } from '../../lib/utils'
import { Numbered, useStanding } from '../../sheets/Finished'
import { depositFrom } from '../../sheets/standing'
import { newId, useStore } from '../../store'
import { Part, Rows, useAct } from '../../ui/bits'
import { Grow, useSettle } from '../../ui/flow'
import { Button } from '../../ui/kit'

/** One paper. When its sentence or its money changes, its row says so. */
function PaperRow({ name, text, bad, total, left, open }: { name: ReactNode; text: string; bad: boolean; total: number; left: string; open: () => void }) {
  const at = useSettle<HTMLButtonElement>([text, total, left].join())
  return <button ref={at} type="button" onClick={open} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left -outline-offset-2 hover:bg-muted/60 max-[19rem]:flex-wrap"><span className="min-w-0 max-[19rem]:w-full"><span className="block text-sm font-medium">{name}</span><span className={cn('block wrap-anywhere text-xs', bad ? 'font-medium text-bad' : 'text-soft')}>{text}</span></span><span className="shrink-0 text-right text-sm font-medium tabular-nums">{usd(total)}{left && <span className="block text-xs font-normal text-soft">{left}</span>}</span></button>
}

/** Estimates and invoices of the job, on one card. Only an owner has it. `deposit` is the estimate that a new deposit is about. */
export function Price({ id, onEstimate, onInvoice }: { id: string; onEstimate: (id: string) => void; onInvoice: (id: string, deposit?: string) => void }) {
  const { view } = useStore()
  const { tx } = useLang()
  const standing = useStanding()
  const act = useAct()
  const owner = view.owner!
  const job = owner.orders.find((o) => o.id === id)!
  const estimates = owner.estimates.filter((e) => e.job === id), invoices = owner.invoices.filter((i) => i.job === id)
  const billed = billedOf(owner, id), { price, asked, toAsk } = moneyOf(owner, job), about = depositRoom(owner, job) > 0 ? depositFrom(owner, id) : null
  const rest = toBill(owner, job) && !invoices.some((i) => !i.sent && i.kind === 'work'), none = billed ? tx('Nada más por facturar', 'Nothing more to bill') : tx('Nada por facturar', 'Nothing to bill')
  const settle = (settled: boolean) => act({ do: 'settleOrder', id, settled }, settled ? { said: none, undo: { do: 'settleOrder', id, settled: false } } : {})
  const papers = [
    ...estimates.map((e) => ({ id: e.id, name: <Numbered name={tx('Estimado', 'Estimate')} number={e.number} />, ...standing.estimate(e, true), left: '', total: totalOf(e), open: () => onEstimate(e.id) })),
    ...invoices.map((i) => {
      const paid = i.closed ? paidOf(owner.payments, i.id) : 0, left = balanceOf(owner.payments, i), part = i.sent && !i.void && left > 0 && left < totalOf(i), name = i.kind === 'deposit' ? tx('Depósito', 'Deposit') : tx('Factura', 'Invoice')
      return { id: i.id, name: <Numbered name={name} number={i.number} />, ...standing.invoice(i, i.kind !== 'deposit'), left: part ? tx(`Faltan ${usd(left)}`, `${usd(left)} left`) : paid ? tx(`Pagado ${usd(paid)}`, `${usd(paid)} paid`) : '', total: totalOf(i), open: () => onInvoice(i.id) }
    }),
  ]
  /** A deposit that nobody finished opens again. */
  const deposit = () => onInvoice(invoices.find((i) => !i.sent && i.kind === 'deposit')?.id ?? newId(), about!.id)
  return (
    <Part title={<>{tx('Precio y pagos', 'Price and payments')}<LockSimpleIcon aria-label={tx('Solo los dueños lo ven', 'Only owners see this')} className="size-3.5 text-soft" /></>} action={job.stage !== 'cancelled' && (
      <DropdownMenu onOpenChange={(open) => { if (open) toast.dismiss() }}><DropdownMenuTrigger asChild><Base variant="ghost" size="sm"><PlusIcon />{tx('Añadir', 'Add')}</Base></DropdownMenuTrigger><DropdownMenuContent align="end">{isOpen(job) && <DropdownMenuItem onSelect={() => onEstimate(newId())}>{tx('Estimado', 'Estimate')}</DropdownMenuItem>}{about && <DropdownMenuItem onSelect={deposit}>{tx('Depósito', 'Deposit')}</DropdownMenuItem>}<DropdownMenuItem onSelect={() => onInvoice(newId())}>{tx('Factura', 'Invoice')}</DropdownMenuItem></DropdownMenuContent></DropdownMenu>)}>
      {/* The first paper takes the place of the words. The card has room for its line while it opens. */}
      <div className="-m-0.5"><Grow className="p-0.5">{papers.length ? <Rows>{papers.map(({ id: paper, said: _, ...p }) => <PaperRow key={paper} {...p} />)}</Rows> : <p className="text-sm text-soft">{job.limit !== null ? tx(`Precio sugerido: ${usd(job.limit)}`, `Suggested price: ${usd(job.limit)}`) : tx('Todavía no hay estimado ni factura.', 'No estimate or invoice yet.')}</p>}</Grow></div>
      {/* The price row says the rest. This is only what no invoice asks for yet. */}
      <Grow>{price !== null && asked > 0 && toAsk > 0 && <p className="mt-2 px-1 text-xs text-soft tabular-nums">{tx(`Quedan ${usd(toAsk)} por facturar`, `${usd(toAsk)} left to bill`)}</p>}</Grow>
      {/* At the other side, so the second press of a double tap does not take it back. */}
      <Grow>{job.settled && <div className={cn('mt-1 flex min-h-9 flex-wrap items-center justify-between gap-x-3 text-xs text-soft', papers.length > 0 && 'pl-1')}>{none}{toBill(owner, { ...job, settled: null }) && <Button look="quiet" size="sm" className="ml-auto" onClick={() => settle(false)}>{tx('Falta algo por facturar', 'There’s more to bill')}</Button>}</div>}</Grow>
      <Grow>{rest && <Button look="quiet" size="sm" className="mt-1 -ml-2" onClick={() => settle(true)}>{billed ? tx('No facturar el resto', 'Don’t bill the rest') : tx('No facturar este trabajo', 'Don’t bill this job')}</Button>}</Grow>
    </Part>
  )
}
