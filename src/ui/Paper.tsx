import { useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import type { PaperView } from '../domain/paper'
import type { Lang } from '../domain/types'
import { Speak, useLang } from '../lang'
import { paperWords } from '../paperWords'
import { Button } from './form'
import { PaperDoc } from './PaperDoc'

/** A paper that still counts. A draft, a voided one or a refused one is never printed. */
export const printable = (paper: PaperView | null): paper is PaperView => !!paper?.body && paper.state !== 'declined'

/** Prints the customer's copy, in the language of the paper unless the customer chose the other one on their page. One that no longer counts is not offered, so no paper can ask for its money. The paper comes from `paperOf`. */
export function PrintButton({ paper, look, lang = paper.lang, className }: { paper: PaperView; look?: 'main' | 'plain' | 'quiet'; lang?: Lang; className?: string }) {
  const { tx, lang: here } = useLang()
  const [times, setTimes] = useState(0)
  if (!printable(paper)) return null
  const print = () => {
    flushSync(() => setTimes(times + 1))
    // The browser offers the page's title as the name of the PDF.
    const title = document.title
    addEventListener('afterprint', () => { document.title = title }, { once: true })
    document.title = [paper.company, paperWords(lang).kind[paper.kind], paper.number].filter(Boolean).join(' ')
    window.print()
  }
  return (
    <>
      <Button look={look} onClick={print} lang={here} className={className}>{tx('Imprimir o guardar PDF', 'Print or save PDF')}</Button>
      {/* A phone draws the page after print() returns, so the paper stays. A new key puts the last one asked for at the end of the body. */}
      {times > 0 && createPortal(<Speak key={times} lang={lang}><PaperDoc paper={paper} /></Speak>, document.body, String(times))}
    </>
  )
}
