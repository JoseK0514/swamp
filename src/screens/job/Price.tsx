import { LockSimpleIcon, PlusIcon } from '@phosphor-icons/react'
import { toast } from 'sonner'
import { Button as Base } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { balanceOf, billedOf, moneyOf, toBill, totalOf } from '../../domain/money'
import { isOpen } from '../../domain/work'
import { usd } from '../../labels'
import { useLang } from '../../lang'
import { cn } from '../../lib/utils'
import { useStanding } from '../../sheets/Finished'
import { depositFrom } from '../../sheets/standing'
import { newId, useStore } from '../../store'
import { Part, Rows, useAct } from '../../ui/bits'
import { Button } from '../../ui/kit'

/** Estimates and invoices of the job, on one card. Only an owner has it. `deposit` is the estimate that a new deposit is about. */
export function Price({ id, onEstimate, onInvoice }: { id: string; onEstimate: (id: string) => void; onInvoice: (id: string, deposit?: string) => void }) {
  const { view } = useStore()
  const { tx } = useLang()
  const standing = useStanding()
  const act = useAct()
  const owner = view.owner!
  const job = owner.orders.find((o) => o.id === id)!
  const estimates = owner.estimates.filter((e) => e.job === id), invoices = owner.invoices.filter((i) => i.job === id)
  const billed = billedOf(owner, id), { price, asked, toAsk } = moneyOf(owner, job), about = toAsk > 0 ? depositFrom(owner, id) : null
  const rest = toBill(owner, job) && !invoices.some((i) => !i.sent && i.kind === 'work'), none = billed ? tx('Nada más por facturar', 'Nothing more to bill') : tx('Nada por facturar', 'Nothing to bill')
  const settle = (settled: boolean) => act({ do: 'settleOrder', id, settled }, settled ? { said: none, undo: { do: 'settleOrder', id, settled: false } } : {})
  const papers = [
    ...estimates.map((e) => ({ id: e.id, name: e.number ? tx(`Estimado ${e.number}`, `Estimate ${e.number}`) : tx('Estimado', 'Estimate'), ...standing.estimate(e, true), left: '', total: totalOf(e), open: () => onEstimate(e.id) })),
    ...invoices.map((i) => {
      const left = balanceOf(owner.payments, i), part = i.sent && !i.void && left > 0 && left < totalOf(i), name = i.kind === 'deposit' ? tx('Depósito', 'Deposit') : tx('Factura', 'Invoice')
      return { id: i.id, name: i.number ? `${name} ${i.number}` : name, ...standing.invoice(i, i.kind !== 'deposit'), left: part ? tx(`Faltan ${usd(left)}`, `${usd(left)} left`) : '', total: totalOf(i), open: () => onInvoice(i.id) }
    }),
  ]
  /** A deposit that nobody finished opens again. */
  const deposit = () => onInvoice(invoices.find((i) => !i.sent && i.kind === 'deposit')?.id ?? newId(), about!.id)
  return (
    <Part title={<>{tx('Precio y pagos', 'Price and payments')}<LockSimpleIcon aria-label={tx('Solo los dueños lo ven', 'Only owners see this')} className="size-3.5 text-soft" /></>} action={job.stage !== 'cancelled' && (
      <DropdownMenu onOpenChange={(open) => { if (open) toast.dismiss() }}><DropdownMenuTrigger asChild><Base variant="ghost" size="sm"><PlusIcon />{tx('Añadir', 'Add')}</Base></DropdownMenuTrigger><DropdownMenuContent align="end">{isOpen(job) && <DropdownMenuItem onSelect={() => onEstimate(newId())}>{tx('Estimado', 'Estimate')}</DropdownMenuItem>}{about && <DropdownMenuItem onSelect={deposit}>{tx('Depósito', 'Deposit')}</DropdownMenuItem>}<DropdownMenuItem onSelect={() => onInvoice(newId())}>{tx('Factura', 'Invoice')}</DropdownMenuItem></DropdownMenuContent></DropdownMenu>)}>
      {papers.length ? <Rows>{papers.map((p) => (
        <button key={p.id} type="button" onClick={p.open} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left -outline-offset-2 hover:bg-muted/60 max-[19rem]:flex-wrap"><span className="min-w-0 max-[19rem]:w-full"><span className="block truncate max-[19rem]:whitespace-normal text-sm font-medium">{p.name}</span><span className={cn('block wrap-anywhere text-xs', p.bad ? 'font-medium text-bad' : 'text-soft')}>{p.text}</span></span><span className="shrink-0 text-right text-sm font-medium tabular-nums">{usd(p.total)}{p.left && <span className="block text-xs font-normal text-soft">{p.left}</span>}</span></button>
      ))}</Rows> : <p className="text-sm text-soft">{job.limit !== null ? tx(`Precio sugerido: ${usd(job.limit)}`, `Suggested price: ${usd(job.limit)}`) : tx('Todavía no hay estimado ni factura.', 'No estimate or invoice yet.')}</p>}
      {/* The price row says the rest. This is only what no invoice asks for yet. */}
      {price !== null && asked > 0 && toAsk > 0 && <p className="mt-2 px-1 text-xs text-soft tabular-nums">{tx(`Quedan ${usd(toAsk)} por facturar`, `${usd(toAsk)} left to bill`)}</p>}
      {/* At the other side, so the second press of a double tap does not take it back. */}
      {job.settled && <div className={cn('mt-1 flex min-h-9 flex-wrap items-center justify-between gap-x-3 text-xs text-soft', papers.length > 0 && 'pl-1')}>{none}{toBill(owner, { ...job, settled: null }) && <Button look="quiet" size="sm" className="ml-auto" onClick={() => settle(false)}>{tx('Falta algo por facturar', 'There’s more to bill')}</Button>}</div>}
      {rest && <Button look="quiet" size="sm" className="mt-1 -ml-2" onClick={() => settle(true)}>{billed ? tx('No facturar el resto', 'Don’t bill the rest') : tx('No facturar este trabajo', 'Don’t bill this job')}</Button>}
    </Part>
  )
}
