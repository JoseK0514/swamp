import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { finishedOf } from '../domain/money'
import type { PaperView } from '../domain/paper'
import type { Link } from '../domain/types'
import { useLang } from '../lang'
import { paperWords } from '../paperWords'
import { DEMO, useStore } from '../store'
import { useSay } from './bits'
import { Done } from './flow'
import { Button, Field, Over, Sheet } from './kit'

/** A computer often has no menu to share, and then the link is copied. */
export const hasMenu = () => DEMO || 'share' in navigator

/** Where nothing else worked: the link itself, already selected. */
function CopySheet({ url, onClose, onCopied }: { url: string; onClose: () => void; onCopied: () => Promise<unknown> }) {
  const { tx } = useLang()
  const at = useRef<HTMLDivElement>(null)
  // After the sheet itself takes the focus.
  useEffect(() => { const next = requestAnimationFrame(() => { const field = at.current?.querySelector('input'); field?.focus(); field?.select() }); return () => cancelAnimationFrame(next) }, [])
  return (
    <Over><Sheet title={tx('Copia este enlace', 'Copy this link')} onClose={onClose} footer={<><Button onClick={onClose}>{tx('Volver', 'Go back')}</Button><Button look="main" onClick={async () => { await onCopied(); onClose() }}>{tx('Ya lo copié', 'I copied it')}</Button></>}>
      <div ref={at}><Field label={tx('Enlace', 'Link')} readOnly value={url} onFocus={(e) => e.target.select()} hint={tx('Pégalo en un mensaje para tu cliente.', 'Paste it in a message to your customer.')} /></div>
    </Sheet></Over>
  )
}

/** Gives the link of a paper to the customer. `again` is a reminder. `field` goes next to the button. */
export function useShare(link: Link | undefined, paper: PaperView | null, again?: boolean) {
  const { view, become, send } = useStore()
  const { tx } = useLang()
  const say = useSay()
  const [failed, setFailed] = useState(false)
  const owner = view.owner!, url = `${location.origin}/p/#${link?.key}`
  const mine = owner.estimates.find((e) => e.id === link?.estimate)
  // Another price came before this one, and this one is not extra work.
  const renewed = !!mine && finishedOf(owner, mine.job)[0]?.id !== mine.id && (!mine.paper?.before || mine.paper.before.replaces)
  /** The link already went out, so a problem here only means that the program does not know it. */
  const mark = async (): Promise<boolean> => {
    const failure = await send({ do: 'markShared', id: link!.id })
    if (failure === 'gone') toast.error(tx('Este enlace ya no funciona. Crea uno nuevo.', 'This link no longer works. Create a new one.'), { duration: 10_000 })
    else if (failure) toast.error(tx('No se anotó que lo compartiste.', 'We couldn’t note that you shared it.'), { duration: 20_000, action: { label: tx('Anotar otra vez', 'Try again'), onClick: () => void mark() } })
    return !failure
  }
  const example = async () => { if (await mark()) say(paper?.kind === 'invoice' ? tx('Compartida', 'Shared') : tx('Compartido', 'Shared'), { label: tx('Ver como el cliente', 'See it as the customer'), go: () => become!('customer') }) }
  /** True when the link is in the clipboard. */
  const copy = async (): Promise<boolean> => {
    if (DEMO) { await example(); return false }
    try { await navigator.clipboard.writeText(url) } catch { setFailed(true); return false }
    await mark()
    return true
  }
  const share = async (): Promise<boolean> => {
    if (DEMO || !hasMenu()) return copy()
    // Nothing waits before the menu: a phone opens it only inside the tap.
    try { await navigator.share({ text: paperWords(paper!.lang).share(paper!, { renewed, again }), url }) } catch (e) {
      // Closed without choosing, nothing was shared. Anything else means that this phone refused.
      if ((e as Error).name !== 'AbortError') setFailed(true)
      return false
    }
    await mark()
    return false
  }
  return { share, copy, field: failed && <CopySheet url={url} onClose={() => setFailed(false)} onCopied={mark} /> }
}

/** Opens the phone's menu with the link of a paper, or copies it. `full` names the paper, where nothing else on the screen does. An owner's page only. */
export function ShareButton({ link, paper, again, late, look, full, autoFocus }: { link: Link; paper: PaperView; again?: boolean; /** Its day to pay passed. */ late?: boolean; look?: 'main' | 'plain'; full?: boolean; autoFocus?: boolean }) {
  const { tx } = useLang()
  const say = useSay()
  const { share, field } = useShare(link, paper, again)
  const [copied, setCopied] = useState(false), [shown] = useState(Date.now)
  useEffect(() => { if (!copied) return; const end = setTimeout(() => setCopied(false), 4000); return () => clearTimeout(end) }, [copied])
  /** Everything that it can say here, so it has the room of the longest one from the start and nothing beside it moves. */
  const all = !hasMenu() ? [tx('Copiar enlace', 'Copy link'), ...(full ? [] : [<span className="inline-flex items-center gap-1.5"><Done className="size-4" />{tx('Enlace copiado', 'Link copied')}</span>])]
    : full ? [paper.kind === 'estimate' ? tx('Compartir estimado', 'Share estimate') : tx('Compartir factura', 'Share invoice')]
    : [tx('Compartir enlace', 'Share link'), late ? tx('Compartir recordatorio', 'Share a reminder') : tx('Compartir otra vez', 'Share again')]
  const label = all[(hasMenu() ? again : copied) && !full ? 1 : 0]
  // It often takes the place of the button that finished the paper, and the second press of a double tap must not share it.
  // On a job the button changes to the next step at once, so a message says it.
  return <><Button look={look} autoFocus={autoFocus} onClick={async () => { if (Date.now() - shown < 500) return; if (await share()) { if (full) say(tx('Enlace copiado', 'Link copied')); else setCopied(true) } }}><span className="grid items-center justify-items-center *:[grid-area:1/1]">{all.map((words, i) => <span key={i} aria-hidden="true" className="invisible max-[19rem]:hidden">{words}</span>)}<span aria-live="polite">{label}</span></span></Button>{field}</>
}
