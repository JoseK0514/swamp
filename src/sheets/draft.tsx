import { useLayoutEffect, useRef, useState } from 'react'
import { estimateDraft, invoiceDraft, type EstimateDraft, type InvoiceDraft } from '../domain/actions'
import { totalOf } from '../domain/money'
import { DEFAULTS, type Estimate, type Invoice } from '../domain/types'
import { useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { useStore } from '../store'
import { Grow } from '../ui/flow'
import { Button } from '../ui/kit'

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Two owners in one draft. `mine` is what this form says now.
 * `was`: what it showed or saved, for the action of the same name. `other`: what somebody else saved since, null when it was deleted, and undefined while there is nothing to say. Once it is on the screen, saving again keeps what is written here.
 * `ended`: it was finished, and the paper does not say what this form says now. `own`: this form finished it, and more was written later, as after an answer that got lost. When both say the same, `onFinish` puts the paper in its place.
 * `gone`: this form deleted it. */
function useDraft<T extends object, R extends { sent: string | null }>(row: R | undefined, plain: (row: R) => T, mine: T, finished: (mine: T, row: R) => boolean, onFinish: (mine: boolean) => void) {
  const saved = row && !row.sent ? plain(row) : null, [all] = useState<(T | null)[]>(() => [saved]), [tries] = useState<T[]>([]), dropped = useRef<T | null>(null), now = useRef(mine), [, draw] = useState(0)
  now.current = mine
  const gone = !row && same(dropped.current, mine), known = gone || !!row?.sent || same(saved, mine) || all.some((d) => same(d, saved)), own = !!row?.sent && tries.some((t) => finished(t, row)), whole = own && finished(mine, row!)
  const add = (d: T | null) => { if (!all.some((x) => same(x, d))) all.push(d) }
  useLayoutEffect(() => { if (whole) onFinish(true) }, [whole])
  return {
    other: known ? undefined : saved, ended: row?.sent && !whole ? { row, own } : null, gone,
    /** For saving and finishing, when every field is right. An answer can get lost, so what leaves counts too. */
    was: () => { dropped.current = null; add(saved); add(mine); return [...all] },
    /** For deleting. What is written here does not matter, and it may be half done. */
    drops: () => { dropped.current = mine; add(saved); return [...all] },
    finishing: () => { tries.push(mine) },
    /** It was saved. What somebody wrote while it was on its way stays on the screen. */
    finished: () => { if (same(now.current, tries.at(-1))) onFinish(true) },
    /** Theirs is in the form now. */
    take: () => { add(saved); draw((n) => n + 1) },
  }
}
// The last day and what it replaces are written when it is finished, so only the rest says whose it is.
export const useEstimateDraft = (row: Estimate | undefined, mine: EstimateDraft, onFinish: (mine: boolean) => void) => useDraft(row, estimateDraft, mine, (a, e) => same({ ...a, until: null, replaces: null }, { ...estimateDraft(e), until: null, replaces: null }) && (!a.until || a.until === e.until), onFinish)
export const useInvoiceDraft = (row: Invoice | undefined, mine: InvoiceDraft, onFinish: (mine: boolean) => void) => useDraft(row, invoiceDraft, mine, (a, i) => same(a, invoiceDraft(i)), onFinish)

/** Says it over the buttons: what they saved that is not the same here, with one tap to use it, or that they finished it. */
export function Theirs<T extends InvoiceDraft | EstimateDraft>({ mine, other, ended, onUse }: { mine: T; other: T | null | undefined; ended: { row: Estimate | Invoice; own: boolean } | null; onUse: () => void }) {
  const { view } = useStore()
  const { tx } = useLang()
  const { short } = useLabels()
  const taxName = view.owner!.settings[0]?.taxName ?? DEFAULTS.taxName
  const facts = (o: T): string[] => [
    ...(o.amount !== mine.amount ? [`${tx('Precio', 'Price')}: ${usd(o.amount)}`] : []),
    ...(o.taxRate !== mine.taxRate ? [`${taxName}: ${o.taxRate === null ? tx('ninguno', 'none') : `${o.taxRate}%`}`] : []),
    ...('until' in o && 'until' in mine ? [
      ...(o.deposit !== mine.deposit ? [`${tx('Depósito', 'Deposit')}: ${o.deposit === null ? tx('ninguno', 'none') : usd(o.deposit)}`] : []),
      ...(o.until !== mine.until ? [`${tx('Válido hasta', 'Valid until')}: ${o.until ? short(o.until) : tx('30 días después de su fecha', '30 days after its date')}`] : []),
      ...(!same(o.replaces, mine.replaces) ? [o.replaces === null ? tx('Sin escoger si reemplaza o se suma', 'Not chosen if it replaces or adds up') : o.replaces.length ? tx('Reemplaza el aprobado', 'Replaces the approved one') : tx('Es trabajo extra', 'It is extra work')] : []),
    ] : []),
    ...(o.what !== mine.what ? [`${tx('Descripción', 'Description')}: ${o.what}`] : []),
  ]
  return (
    <Grow show>{ended ? <div role="alert" className="text-sm"><p className="font-medium">{ended.own ? tx(`Este borrador ya se había terminado. Es ${ended.row.number}, de ${usd(totalOf(ended.row))}.`, `This draft was already finished. It is ${ended.row.number}, for ${usd(totalOf(ended.row))}.`) : tx(`Otra persona terminó este borrador mientras lo tenías abierto. Es ${ended.row.number}, de ${usd(totalOf(ended.row))}.`, `Someone else finished this draft while you had it open. It is ${ended.row.number}, for ${usd(totalOf(ended.row))}.`)}</p><p className="mt-1 text-soft">{ended.own ? tx('Lo que cambiaste después no se guardó. Cópialo antes de salir si lo necesitas.', 'What you changed after that was not saved. Copy it before you leave if you need it.') : tx('Lo que escribiste aquí no se guardó. Cópialo antes de salir si lo necesitas.', 'What you wrote here was not saved. Copy it before you leave if you need it.')}</p></div>
      : other === undefined ? null : <div role="alert" className="text-sm">
        <p className="font-medium">{other ? tx('Otra persona guardó este borrador mientras lo tenías abierto. Esto es distinto:', 'Someone else saved this draft while you had it open. This is different:') : tx('Este borrador se borró mientras lo tenías abierto. Si lo guardas, vuelve con lo que ves aquí.', 'This draft was deleted while you had it open. Saving brings it back with what you see here.')}</p>
        {other && <>
          <ul className="mt-1 text-soft">{facts(other).map((f) => <li key={f} className="line-clamp-4 wrap-anywhere whitespace-pre-line">{f}</li>)}</ul>
          <Button look="quiet" size="sm" className="-ml-3 h-auto min-h-8 text-left whitespace-normal text-brand pointer-coarse:min-h-11" onClick={onUse}>{tx('Usar lo que guardó', 'Use what they saved')}</Button>
          <p className="text-soft">{tx('Si guardas o terminas ahora, queda lo tuyo.', 'If you save or finish now, yours is kept.')}</p>
        </>}
      </div>}</Grow>
  )
}
