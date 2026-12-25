import { useEffect, useState } from 'react'
import { Button as Base } from '@/components/ui/button'
import type { PaperReply, PaperStore } from '../domain/paper'
import { Speak, useLang } from '../lang'
import { paperWords } from '../paperWords'
import { Button } from '../ui/form'
import { PrintButton } from '../ui/Paper'
import { PaperDoc } from '../ui/PaperDoc'

/** What a customer sees with a link, on /p/ and in the example. It knows nothing about the owner's store, and it keeps nothing on the phone. */
export function CustomerPage({ store, paperKey }: { store: PaperStore; paperKey: string }) {
  const { lang: first } = useLang()
  const [reply, setReply] = useState<PaperReply | null>(null)
  const [trouble, setTrouble] = useState<string | null>(null)
  const read = () => { setTrouble(null); return store.read(paperKey).then(setReply, (e: Error) => setTrouble(e.message)) }
  useEffect(() => void read(), [paperKey])
  const paper = reply?.paper, lang = paper?.lang ?? first, w = paperWords(lang)
  return (
    <Speak lang={lang}><main lang={lang} className="mx-auto max-w-[44rem] space-y-6 bg-white px-4 py-6">
      {paper ? <>
        <p className="font-semibold">{paper.company}</p>
        <h1>{w.sentence(paper)}</h1>
        <PaperDoc paper={paper} />
        <div className="flex flex-wrap gap-2">{paper.phone && <Base asChild variant="outline"><a href={`tel:${paper.phone}`}>{w.page.call(paper.phone)}</a></Base>}<PrintButton paper={paper} look="quiet" /></div>
      </> : trouble && <><h1>{trouble === 'link' ? w.page.badLink : trouble === 'slow' ? w.page.slow : w.page.notOpened}</h1>{trouble !== 'link' && <Button onClick={read}>{w.page.again}</Button>}</>}
    </main></Speak>
  )
}
