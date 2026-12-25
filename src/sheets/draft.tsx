import { useState } from 'react'
import { estimateDraft, invoiceDraft, type EstimateDraft, type InvoiceDraft } from '../domain/actions'
import { totalOf } from '../domain/money'
import type { Estimate, Invoice } from '../domain/types'
import { usd } from '../labels'
import { useLang } from '../lang'
import { Grow } from '../ui/flow'
import { Button } from '../ui/kit'

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Two owners in one draft. `was` is what the form showed or sent, for the action of the same name. `other` is what somebody else saved since, or null when they deleted it, and undefined while nobody did. Once it is on the screen, saving again keeps what is written here. */
function useDraft<T extends object>(saved: T | null) {
  const [all] = useState<(T | null)[]>(() => [saved]), known = all.some((d) => same(d, saved)), [, draw] = useState(0)
  const add = (d: T | null) => { if (!all.some((x) => same(x, d))) all.push(d) }
  return {
    other: known ? undefined : saved,
    /** With it, what this form is about to save. */
    was: (next?: T) => { add(saved); const list = [...all]; if (next) add(next); return list },
    /** Theirs is in the form now. */
    take: () => { add(saved); draw((n) => n + 1) },
  }
}
export const useEstimateDraft = (old: Estimate | undefined) => useDraft<EstimateDraft>(old && !old.sent ? estimateDraft(old) : null)
export const useInvoiceDraft = (old: Invoice | undefined) => useDraft<InvoiceDraft>(old && !old.sent ? invoiceDraft(old) : null)

/** Says it over the buttons, with what they saved, and brings theirs with one tap. */
export function Theirs({ other, onUse }: { other: EstimateDraft | InvoiceDraft | null | undefined; onUse: () => void }) {
  const { tx } = useLang()
  const deposit = other && 'deposit' in other ? other.deposit : null
  return (
    <Grow show>{other === undefined ? null : <div role="alert" className="text-sm">
      <p className="font-medium">{other ? tx('Otra persona guardó este borrador mientras lo tenías abierto.', 'Someone else saved this draft while you had it open.') : tx('Otra persona borró este borrador mientras lo tenías abierto. Si lo guardas, vuelve con lo que ves aquí.', 'Someone else deleted this draft while you had it open. Saving brings it back with what you see here.')}</p>
      {other && <>
        <p className="mt-1 line-clamp-4 wrap-anywhere whitespace-pre-line text-soft">{usd(totalOf(other))}{deposit ? tx(`, depósito de ${usd(deposit)}`, `, ${usd(deposit)} deposit`) : ''}. {other.what}</p>
        <Button look="quiet" size="sm" className="-ml-3 h-auto min-h-8 text-left whitespace-normal text-brand pointer-coarse:min-h-11" onClick={onUse}>{tx('Usar lo que guardó', 'Use what they saved')}</Button>
        <p className="text-soft">{tx('Si guardas o terminas ahora, queda lo tuyo.', 'If you save or finish now, yours is kept.')}</p>
      </>}
    </div>}</Grow>
  )
}
