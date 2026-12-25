import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import { Button as Base } from '@/components/ui/button'
import { MAX } from '../domain/actions'
import type { LinkAnswer, PaperStore, PaperView } from '../domain/paper'
import type { Lang } from '../domain/types'
import { Speak, useLang } from '../lang'
import { paperWords } from '../paperWords'
import { OnBack } from '../ui/back'
import { Button, Field, Opened } from '../ui/form'
import { PrintButton } from '../ui/Paper'
import { PaperDoc } from '../ui/PaperDoc'

type Answer = LinkAnswer['answer']
const OWED = ['sent', 'partial', 'late'], ANSWERED = ['approved', 'changes', 'declined']
/** The height for a thumb. With large text the words of a button can take two lines. */
const TALL = 'h-11 max-[19rem]:pointer-coarse:h-auto', TALLER = 'h-12 text-base max-[19rem]:pointer-coarse:h-auto'
/** Somebody of the company is looking on their own phone. That is not the customer opening it. */
const inside = () => { try { return localStorage.getItem('inside') !== null } catch { return false } }

/** What a customer sees with a link, on /p/ and in the example. It knows nothing about the owner's store, and it keeps nothing on the phone. */
export function CustomerPage({ store, paperKey }: { store: PaperStore; paperKey: string }) {
  const { lang: first } = useLang()
  const [paper, setPaper] = useState<PaperView | null>(null)
  const [trouble, setTrouble] = useState<string | null>(null)
  const [chosen, setChosen] = useState<Lang | null>(null)
  const [step, setStep] = useState<Answer | null>(null)
  /** Their name to approve, and their words for the other two. Going back keeps them. */
  const [typed, setTyped] = useState<Record<Answer, string>>({ approved: '', changes: '', declined: '' })
  /** What just happened: the answer arrived, there was one before, or the page showed another total. */
  const [now, setNow] = useState<'done' | 'closed' | 'changed' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const title = useRef<HTMLHeadingElement>(null), bar = useRef<HTMLDivElement>(null)
  /** Counts requests, so a slow old reading never replaces a newer answer. */
  const turn = useRef(0)
  const touched = useRef(false), sending = useRef(false), last = useRef<LinkAnswer | null>(null), from = useRef<{ y: number; step: Answer } | null>(null)
  const lang = chosen ?? paper?.lang ?? first, w = paperWords(lang)

  const read = async () => {
    const mine = ++turn.current
    try {
      const r = await store.read(paperKey)
      if (mine === turn.current) { setPaper(r.paper); setTrouble(null) }
    } catch (e) { if (mine === turn.current) stop((e as Error).message) }
  }
  /** Without a signal the paper that is there stays. A link that stopped shows nothing more. */
  const stop = (why: string) => { setTrouble(why); if (why === 'link') { setPaper(null); setStep(null) } }
  useEffect(() => void read(), [paperKey])
  // Somebody comes back to a page that was open since before.
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible' && paper && !step) void read() }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  })
  const name = paper && `${paper.company}: ${w.kind[paper.kind]} ${paper.number}`
  useEffect(() => {
    if (!name) return
    const before = document.title, spoke = document.documentElement.lang
    document.title = name
    document.documentElement.lang = lang
    return () => { document.title = before; document.documentElement.lang = spoke }
  }, [name, lang])
  // This page says where it stands after each step.
  useEffect(() => {
    const before = history.scrollRestoration
    history.scrollRestoration = 'manual'
    return () => { history.scrollRestoration = before }
  }, [])
  useEffect(() => {
    if (step) { const next = requestAnimationFrame(() => bar.current?.scrollIntoView({ block: 'start' })); return () => cancelAnimationFrame(next) }
    if (!from.current) return
    scrollTo(0, from.current.y)
    bar.current?.querySelector<HTMLElement>(`[data-step=${from.current.step}]`)?.focus({ preventScroll: true })
    from.current = null
  }, [step])
  // What went wrong pushes the buttons down, and they are what comes next.
  useEffect(() => { if (problem) bar.current?.scrollIntoView({ block: 'start' }) }, [problem])
  useEffect(() => { if (now) { scrollTo(0, 0); title.current?.focus({ preventScroll: true }) } }, [now, paper?.state])

  /** The first tap says that somebody opened it. Nothing waits for it. */
  const touch = (e: MouseEvent) => {
    if (touched.current || !paper || !(e.target as Element).closest('a, button') || inside()) return
    touched.current = true
    store.ask(paperKey, { do: 'open' }).catch(() => { touched.current = false })
  }
  const answer = async (e: FormEvent) => {
    e.preventDefault()
    if (sending.current || !step || !paper?.body) return
    const words = typed[step].trim(), own = step === 'approved'
    const ask = { answer: step, name: own ? words : '', said: own ? '' : words, total: paper.body.total }, sent = last.current
    // The same answer keeps its id while they try again, so it counts once. Other words are another answer.
    const same = sent && sent.answer === ask.answer && sent.name === ask.name && sent.said === ask.said && sent.total === ask.total
    last.current = same ? sent : { id: crypto.randomUUID(), ...ask }
    sending.current = true
    const mine = ++turn.current
    setProblem('')
    try {
      const r = await store.ask(paperKey, { do: 'answer', ...last.current })
      if (mine !== turn.current) return
      from.current = null
      setNow(r.problem ?? 'done')
      setPaper(r.paper)
      setStep(null)
      setProblem(null)
    } catch (e) {
      const why = (e as Error).message
      if (why === 'link') stop(why)
      setProblem(why)
    } finally { sending.current = false }
  }
  const open = (next: Answer) => { from.current = { y: scrollY, step: next }; setNow(null); setProblem(null); setStep(next) }

  const b = paper?.body, state = paper?.state ?? '', owed = OWED.includes(state), answered = ANSWERED.includes(state)
  // The words that ask for a call have the number beside them.
  const callNow = !b || state === 'expired' || answered || (owed && !paper.howToPay)
  const call = paper?.phone && <Base asChild variant="outline" className={TALL}><a href={`tel:${paper.phone}`}>{w.page.call(paper.phone)}</a></Base>
  const says = paper ? w.sentence(paper, now === 'done') : trouble === 'link' ? w.page.badLink : trouble === 'slow' ? w.page.slow : w.page.notOpened
  // The first sentence is the large one. A name can have a period, so an approval stays whole.
  const [, big, small] = (state !== 'approved' || now === 'done' ? says.match(/^(.*?\.) (.+)$/) : null) ?? [, says, '']
  const s = b && step ? w.steps(paper, b.total, b.deposit)[step] : null, all = b && w.steps(paper, b.total, b.deposit)
  return (
    <Speak lang={lang} choose={setChosen}>
      <div lang={lang} className="flex grow flex-col" onClickCapture={touch}>
        <header className="border-b border-line bg-white print:hidden">
          <div className="mx-auto flex min-h-16 max-w-[44rem] items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
            <p className="min-w-0">{paper && <><span className="block font-semibold">{paper.company}</span><span className="block text-sm text-soft">{w.kind[paper.kind]} {paper.number}</span></>}</p>
            <Button look="quiet" className={`-mr-3 ${TALL}`} lang={lang === 'es' ? 'en' : 'es'} onClick={() => setChosen(lang === 'es' ? 'en' : 'es')}>{w.page.other}</Button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[44rem] grow space-y-6 px-4 pt-6 pb-8 sm:px-6 sm:pt-8 print:contents">
          {paper || trouble ? (
            <div className="space-y-4 print:hidden">
              {now === 'closed' && answered && <p>{w.page.closed}</p>}
              {now === 'changed' && <p>{w.page.changed}</p>}
              <h1 ref={title} tabIndex={-1}>{big}{small && <span className="mt-1 block text-base font-normal tracking-normal">{small}</span>}</h1>
              {!paper && trouble !== 'link' && <Button look="main" className={TALL} onClick={read}>{w.page.again}</Button>}
              {now === 'done' && state === 'approved' && b?.deposit && <p>{w.depositComes(b.deposit)}</p>}
              {answered && <p>{w.page.mistake}</p>}
              {owed && (paper!.howToPay ? <section className="rounded-lg bg-white p-5 shadow-card sm:px-8"><h2>{w.page.howToPay}</h2><p className="mt-1 text-base whitespace-pre-line">{paper!.howToPay}</p></section> : <p>{w.page.callToPay}</p>)}
              {callNow && call}
            </div>
          ) : <Opening words={w.page.opening} />}
          {paper && b && <>
            <PaperDoc paper={paper} />
            <div className={`flex flex-wrap gap-2 print:hidden ${callNow ? '' : 'max-sm:*:grow'}`}>{!callNow && call}<PrintButton paper={paper} lang={lang} look={paper.kind === 'estimate' ? 'quiet' : 'main'} className={callNow && paper.kind === 'estimate' ? `-ml-3.5 ${TALL}` : TALL} /></div>
          </>}
        </main>
        {state === 'pending' && all && (
          <div ref={bar} className={`scroll-mt-0 border-t border-line bg-white print:hidden ${s ? '' : 'answers sticky bottom-0 max-[19rem]:static [@media(max-height:500px)]:static'}`}>
            <div className="mx-auto max-w-[44rem] px-4 pt-3 pb-2 sm:px-6">
              {step && s ? (
                <form onSubmit={answer} className="animate-in py-3 duration-200 fade-in slide-in-from-bottom-2">
                  <OnBack leave={() => setStep(null)} stays={() => sending.current} />
                  <Opened key={step} title={s.title}>
                    <div className="space-y-2">{/* The name of a company can end with a period of its own. */}<p>{s.words.replace(/\.\.$/, '.')}</p>{s.deposit && <p>{s.deposit}</p>}</div>
                    <Field label={s.field} value={typed[step]} onChange={(e) => setTyped({ ...typed, [step]: e.target.value })}
                      {...(step === 'approved' ? { autoComplete: 'name', autoCapitalize: 'words', maxLength: MAX.who, wrong: typed.approved.trim().length === 1 && s.missing! } : { lines: 3, maxLength: MAX.said })}
                      {...(s.missing ? { required: true, missing: s.missing } : { optional: true })} />
                    {problem && <p role="alert" className="font-medium">{problem === 'slow' ? w.page.slow : w.page.unknown}</p>}
                    <div className="flex flex-wrap gap-2"><Button type="submit" look="main" busy={problem === ''} className={`grow px-5 ${TALLER}`}>{s.send}</Button><Button className={`px-5 ${TALLER}`} onClick={() => { if (!sending.current) setStep(null) }}>{w.page.back}</Button></div>
                  </Opened>
                </form>
              ) : <>
                <Button look="main" data-step="approved" className={`w-full ${TALLER}`} onClick={() => open('approved')}>{all.approved.open}</Button>
                <div className="mt-1 grid grid-cols-2 gap-2 max-[19rem]:grid-cols-1">{(['changes', 'declined'] as const).map((x) => <Button key={x} look="quiet" data-step={x} className={TALL} onClick={() => open(x)}>{all[x].open}</Button>)}</div>
              </>}
            </div>
          </div>
        )}
      </div>
    </Speak>
  )
}

/** Only when it takes a while, so a fast page does not blink. */
function Opening({ words }: { words: string }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => { const wait = setTimeout(() => setSlow(true), 300); return () => clearTimeout(wait) }, [])
  return <p role="status" className="text-soft">{slow && words}</p>
}
