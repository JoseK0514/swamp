import { useLayoutEffect, useRef, useState } from 'react'
import { useLang } from '../lang'
import { paperWords } from '../paperWords'
import { useStore } from '../store'
import { OnBack } from '../ui/back'
import { Button } from '../ui/form'
import { Icon } from '../ui/Icon'
import { CustomerPage } from './CustomerPage'

/** The example only: every paper that an owner shared, to open one as its customer. */
export function Papers() {
  const { papers } = useStore()
  const { tx, lang } = useLang()
  const [open, setOpen] = useState<string | null>(null)
  const all = papers!.list(), list = useRef<HTMLUListElement>(null), last = useRef<{ key: string; top: number } | null>(null)
  // The keyboard goes with the page: to the paper, and back to its row.
  const top = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (open) { scrollTo(0, 0); top.current?.querySelector('button')?.focus({ preventScroll: true }) }
    else if (last.current) { scrollTo(0, last.current.top); list.current?.querySelector<HTMLElement>(`[data-key="${last.current.key}"]`)?.focus({ preventScroll: true }) }
    else scrollTo(0, 0)
  }, [open])
  if (open) return (
    <div className="flex grow flex-col">
      <OnBack leave={() => setOpen(null)} />
      <div ref={top} className="border-b border-line bg-white print:hidden"><div className="mx-auto max-w-[44rem] px-4 py-1 sm:px-6"><Button look="quiet" icon="back" className="-ml-3" onClick={() => setOpen(null)}>{tx('Todos los papeles', 'All papers')}</Button></div></div>
      <CustomerPage key={open} store={papers!} paperKey={open} />
    </div>
  )
  return (
    <main className="arrive mx-auto w-full max-w-[44rem] grow px-4 py-6 sm:px-6 sm:py-8">
      <h1>{tx('Papeles que recibieron los clientes', 'Papers the customers received')}</h1>
      {all.length ? <ul ref={list} className="mt-5 divide-y divide-line overflow-hidden rounded-lg bg-white shadow-card">{all.map(({ key, customer, paper }) => { const w = paperWords(lang); return (
        <li key={key}><button type="button" data-key={key} className="flex w-full items-center gap-3 px-4 py-3 text-left -outline-offset-2 hover:bg-muted sm:px-6" onClick={() => { last.current = { key, top: scrollY }; setOpen(key) }}>
          <span className="min-w-0 grow"><span className="flex flex-wrap justify-between gap-x-3"><span className="font-medium">{customer}</span><span className="text-sm text-soft">{w.kind[paper.kind]} {paper.number}</span></span><span className="mt-0.5 block text-sm">{w.sentence(paper)}</span></span>
          <Icon name="next" className="size-4 text-soft" />
        </button></li>
      ) })}</ul> : <p className="mt-4 text-soft">{tx('Nadie ha compartido un papel. Entra como Elena y comparte un estimado.', 'Nobody has shared a paper yet. View as Elena and share an estimate.')}</p>}
    </main>
  )
}
