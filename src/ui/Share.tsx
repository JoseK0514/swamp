import { finishedOf } from '../domain/money'
import type { PaperView } from '../domain/paper'
import type { Link } from '../domain/types'
import { useLang } from '../lang'
import { paperWords } from '../paperWords'
import { DEMO, useStore } from '../store'
import { useAct, useSay } from './bits'
import { Button } from './kit'

/** Opens the phone's menu with the link of a paper, or copies it. `again` is a reminder. An owner's page only. */
export function ShareButton({ link, paper, again, look }: { link: Link; paper: PaperView; again?: boolean; look?: 'main' | 'plain' }) {
  const { view, become } = useStore()
  const { tx } = useLang()
  const act = useAct(), say = useSay()
  const url = `${location.origin}/p/#${link.key}`, owner = view.owner!
  const mine = owner.estimates.find((e) => e.id === link.estimate)
  // Another price came before this one, and this one is not extra work.
  const renewed = !!mine && finishedOf(owner, mine.job)[0]?.id !== mine.id && (!mine.paper?.before || mine.paper.before.replaces)
  const text = paperWords(paper.lang).share(paper, { renewed, again }), menu = !DEMO && 'share' in navigator
  const share = async () => {
    if (DEMO) {
      if (await act({ do: 'markShared', id: link.id })) say(tx('Compartido. Míralo como el cliente.', 'Shared. See it as the customer.'), { label: tx('Ver', 'See it'), go: () => become!('customer') })
      return
    }
    // Nothing waits before the menu: a phone opens it only inside the tap. Closed without choosing, nothing was shared.
    try { await (menu ? navigator.share({ text, url }) : navigator.clipboard.writeText(`${text} ${url}`)) } catch { return }
    await act({ do: 'markShared', id: link.id }, menu ? {} : tx('Enlace copiado', 'Link copied'))
  }
  return <Button look={look} onClick={share}>{menu || DEMO ? (paper.kind === 'estimate' ? tx('Compartir estimado', 'Share estimate') : tx('Compartir factura', 'Share invoice')) : tx('Copiar enlace', 'Copy link')}</Button>
}
