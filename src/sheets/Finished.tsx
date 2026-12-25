import { CaretRightIcon, DotsThreeIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button as Base } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { linkOf, linkState, paperOf, type PaperView } from '../domain/paper'
import type { Estimate, Invoice, Lang } from '../domain/types'
import { invoiceState } from '../domain/money'
import { titleOf, useLabels, usd } from '../labels'
import { Speak, useLang } from '../lang'
import { cn } from '../lib/utils'
import { newId, useStore } from '../store'
import { useAct, useSay } from '../ui/bits'
import { goTo } from '../ui/back'
import { Done, Grow, useSettle } from '../ui/flow'
import { Ask, Button, complete, Over } from '../ui/kit'
import { printable, PrintButton } from '../ui/Paper'
import { PaperDoc } from '../ui/PaperDoc'
import { hasMenu, ShareButton, useShare } from '../ui/Share'
import { standingOf } from './standing'

/** The sentences of `standingOf` for who is looking. Only an owner has them. */
export function useStanding() {
  const { view, today } = useStore()
  const { lang } = useLang()
  const { short } = useLabels()
  return standingOf({ lang, owner: view.owner!, today, short })
}

/** The language of the customer's papers, and the button that changes it. */
export function PrintsIn({ place: id }: { place: string }) {
  const { view } = useStore()
  const { tx } = useLang()
  const act = useAct()
  const place = view.owner!.places.find((p) => p.id === id)!, other: Lang = place.lang === 'es' ? 'en' : 'es'
  return (
    <div className="text-sm text-soft"><p aria-live="polite">{place.lang === 'es' ? tx('El papel sale en español.', 'The paper prints in Spanish.') : tx('El papel sale en inglés.', 'The paper prints in English.')} {tx('Lo que escribes sale tal cual.', 'What you type stays as you wrote it.')}</p>
      <Button look="quiet" size="sm" className="-ml-3 text-brand pointer-coarse:min-h-11" onClick={() => act({ do: 'savePlace', id, place: { lang: other }, from: [{ lang: place.lang }] })}>{other === 'es' ? tx('Cambiar a español', 'Change to Spanish') : tx('Cambiar a inglés', 'Change to English')}</Button></div>
  )
}

/** The name of a paper and its number, for a title or a message. The number never breaks in two lines. */
export const Numbered = ({ name, number }: { name: string; number: string | null }) => <>{name} <span className="whitespace-nowrap">{number}</span></>

/** A closed part of a form. Its summary says what is inside, and a wrong field opens it. */
export function More({ summary, children }: { summary: string; children: ReactNode }) {
  const { tx } = useLang()
  const [open, setOpen] = useState(false)
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <Grow className="flex flex-wrap items-center gap-x-3 text-sm"><CollapsibleTrigger className="group flex min-h-9 items-center gap-1.5 font-medium text-brand pointer-coarse:min-h-11"><CaretRightIcon aria-hidden="true" className="size-3.5 transition-transform group-data-[state=open]:rotate-90" />{tx('Más detalles', 'More details')}</CollapsibleTrigger>{!open && <span className="text-soft">{summary}</span>}</Grow>
      <CollapsibleContent forceMount onInvalidCapture={() => setOpen(true)} className="pt-4"><div className="grid gap-5 sm:grid-cols-2">{children}</div></CollapsibleContent>
    </Collapsible>
  )
}

/** What the papers still need from Settings. It never stops anybody. `keep` saves the draft before the page changes, and says if it could. Without it nothing is written yet. */
export function Missing({ invoice, keep }: { invoice?: boolean; keep?: () => Promise<boolean> }) {
  const { view } = useStore()
  const { tx } = useLang()
  const set = view.owner!.settings[0]
  const phone = !set?.phone, pay = !!invoice && !set?.howToPay
  if (!phone && !pay) return null
  const says = phone && pay ? tx('Va a salir sin tu teléfono y sin cómo pagarte.', 'Your phone and how to pay you will be missing.') : phone ? tx('Va a salir sin tu teléfono.', 'Your phone number will be missing.') : tx('Va a salir sin cómo pagarte.', 'How to pay you will be missing.')
  return <div><p className="font-medium">{says}</p><Button look="quiet" size="sm" className="-ml-3 h-auto min-h-8 text-left whitespace-normal text-brand pointer-coarse:min-h-11" onClick={async (e) => { if (!keep || (complete(e) && await keep())) goTo('settings') }}>{keep ? tx('Guardar borrador y abrir Ajustes', 'Save draft and open Settings') : tx('Abrir Ajustes', 'Open Settings')}</Button></div>
}

/** A name and its answer on one line. The last one can be the strongest. */
export const Line = ({ name, strong, children }: { name: ReactNode; strong?: boolean; children: ReactNode }) => <div className={cn('flex items-center justify-between gap-4 py-2', strong && 'text-base font-semibold')}><dt className={cn('min-w-0', !strong && 'text-soft')}>{name}</dt><dd className="shrink-0 text-right tabular-nums">{children}</dd></div>

/** Everything about a finished paper that both kinds share. */
export function usePaper(row: Estimate | Invoice) {
  const { view, today } = useStore()
  const owner = view.owner!, invoice = 'due' in row, standing = useStanding()
  const says = invoice ? standing.invoice(row) : standing.estimate(row)
  return { owner, says, days: standing.days(row, says.said), paper: paperOf(owner, invoice ? { invoice: row.id } : { estimate: row.id }, today)!, link: linkOf(owner, row.id), linked: linkState(owner, row.id), order: owner.orders.find((o) => o.id === row.job)! }
}

/** The first thing on a finished paper: the amount, one line of state, its other days, and the paper itself. `lines` goes with the days and `children` before the paper. `fresh`: somebody finished it here a moment ago, and the big mark says so. */
export function Finished({ row, amount, fresh, lines, children }: { row: Estimate | Invoice; amount: number; fresh?: boolean; lines?: ReactNode; children?: ReactNode }) {
  const { view } = useStore()
  const { tx } = useLang()
  const { says, days, paper, order } = usePaper(row)
  const at = useRef<HTMLDivElement>(null), state = useSettle<HTMLParagraphElement>(says.text)
  // It took the place of the form, and the button that had the focus is gone.
  useEffect(() => { const next = requestAnimationFrame(() => { if (document.activeElement === document.body || !document.activeElement?.closest('form')) at.current?.focus() }); return () => cancelAnimationFrame(next) }, [])
  return (
    <>
      <div ref={at} tabIndex={-1} className="flex items-center justify-between gap-4 outline-none max-[19rem]:flex-col-reverse max-[19rem]:items-start">
        <div className="min-w-0"><p className="text-sm text-soft">{[titleOf(order), view.places.find((p) => p.id === order.place)?.name].filter(Boolean).join(', ')}</p>
        <p className="mt-1.5 text-title font-semibold tabular-nums">{usd(amount)}</p>
        <p ref={state} aria-live="polite" className={cn('-mx-1 mt-0.5 rounded-sm px-1 whitespace-pre-line', says.bad && 'font-medium text-bad')}>{says.text}</p></div>
        {fresh && <Done big />}
      </div>
      <Grow>{(lines || days.length > 0) && <dl className="divide-y divide-line border-y border-line text-sm">{lines}{days.map((d) => <Line key={d.name} name={d.name}>{d.value}</Line>)}</dl>}</Grow>
      {children}
      {paper.body ? <Collapsible>
        <CollapsibleTrigger className="group flex min-h-9 items-center gap-1.5 text-sm font-medium text-brand pointer-coarse:min-h-11"><CaretRightIcon aria-hidden="true" className="size-3.5 transition-transform group-data-[state=open]:rotate-90" />{tx('Ver el papel', 'See the paper')}</CollapsibleTrigger>
        <CollapsibleContent show className="pt-3"><div lang={paper.lang} className="-m-0.5 overflow-x-auto p-0.5"><Speak lang={paper.lang}><PaperDoc paper={paper} /></Speak></div></CollapsibleContent>
      </Collapsible> : <p className="text-sm whitespace-pre-line text-soft">{row.what}</p>}
    </>
  )
}

/** The three dots of a finished paper, at the left of its buttons. `children` are the ones of its kind. */
export function PaperMenu({ row, children }: { row: Estimate | Invoice; children?: ReactNode }) {
  const { tx } = useLang()
  const { paper, link } = usePaper(row)
  const { copy, field } = useShare(link, paper)
  const say = useSay()
  const print = useRef<HTMLSpanElement>(null)
  const [stop, setStop] = useState(false)
  const prints = printable(paper), copies = !!link && !!paper.body && hasMenu(), stops = !!link?.shared
  if (!prints && !copies && !stops && !children) return null
  return (
    <>
      {/* A message from before would cover the choices on a phone. */}
      <DropdownMenu onOpenChange={(open) => { if (open) toast.dismiss() }}>
        <DropdownMenuTrigger asChild><Base type="button" variant="ghost" size="icon" className="mr-auto -ml-2 pointer-coarse:min-w-11" aria-label={tx('Más opciones', 'More options')}><DotsThreeIcon weight="bold" className="size-5" /></Base></DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" className="min-w-52">
          {prints && <DropdownMenuItem onSelect={() => print.current!.querySelector('button')!.click()}>{tx('Imprimir o guardar PDF', 'Print or save PDF')}</DropdownMenuItem>}
          {copies && <DropdownMenuItem onSelect={async () => { if (await copy()) say(tx('Enlace copiado', 'Link copied')) }}>{tx('Copiar enlace', 'Copy link')}</DropdownMenuItem>}
          {stops && <DropdownMenuItem onSelect={() => setStop(true)}>{tx('Dejar de compartir', 'Stop sharing')}</DropdownMenuItem>}
          {children}
        </DropdownMenuContent>
      </DropdownMenu>
      {/* The button that prints lives longer than the menu, which goes away with the tap. */}
      <span ref={print} hidden>{prints && <PrintButton paper={paper} />}</span>
      {field}
      {stop && link && <Over><Ask title={tx('Dejar de compartir', 'Stop sharing')} yes={tx('Dejar de compartir', 'Stop sharing')} action={{ do: 'stopLink', id: link.id }} onClose={() => setStop(false)}>{tx('El enlace deja de funcionar para todos.', 'The link stops working for everyone.')}</Ask></Over>}
    </>
  )
}

/** Share link, Share again, Share a reminder or Create link, whichever comes next for this paper. A new link keeps the focus on the button, which now shares it. */
export function LinkButton({ row, look }: { row: Estimate | Invoice; look?: 'main' | 'plain' }) {
  const { tx } = useLang()
  const act = useAct()
  const { owner, paper, link } = usePaper(row), { today } = useStore()
  // Pressed again after a lost answer, it is the same new link.
  const [fresh, setFresh] = useState(newId), [made, setMade] = useState(false)
  if (link) return <ShareButton link={link} paper={paper} look={look} again={!!link.shared} late={'due' in row && invoiceState(owner.payments, row, today) === 'late'} autoFocus={made} />
  return <Button look={look} onClick={async () => { setMade(true); if (await act({ do: 'makeLink', id: fresh, ...('due' in row ? { invoice: row.id } : { estimate: row.id }) })) setFresh(newId()) }}>{tx('Crear enlace', 'Create link')}</Button>
}

/** Under the button that shares, before anybody shares. */
export function useWhoSees(paper: PaperView) {
  const { tx } = useLang()
  return paper.kind === 'estimate' ? tx('Cualquiera con este enlace puede verlo y contestar.', 'Anyone with this link can see it and answer.') : tx('Cualquiera con este enlace puede verla.', 'Anyone with this link can see it.')
}
