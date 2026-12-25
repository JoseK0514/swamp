import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import { Button as Base } from '@/components/ui/button'
import { MAX } from '../domain/actions'
import type { LinkAnswer, PaperStore, PaperView } from '../domain/paper'
import type { Lang } from '../domain/types'
import { Speak, useLang } from '../lang'
import { paperWords } from '../paperWords'
import { OnBack } from '../ui/back'
import { bring, Done, Grow, settled } from '../ui/flow'
import { Button, Field, Opened } from '../ui/form'
import { PrintButton } from '../ui/Paper'
import { PaperDoc } from '../ui/PaperDoc'
import { inside, WaitCompany, WaitCustomer } from '../ui/Waiting'

type Answer = LinkAnswer['answer']
const OWED = ['sent', 'partial', 'late'], ANSWERED = ['approved', 'changes', 'declined']
/** The height for a thumb. With large text the words of a button can take two lines. */
const TALL = 'h-11 max-[19rem]:pointer-coarse:h-auto', TALLER = 'h-12 text-base max-[19rem]:pointer-coarse:h-auto'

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
  /** Why the answer did not arrive, and how many times. */
  const [problem, setProblem] = useState<{ why: string; times: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const title = useRef<HTMLHeadingElement>(null), bar = useRef<HTMLDivElement>(null), said = useRef<HTMLParagraphElement>(null)
  /** Counts requests, so a slow old reading never replaces a newer answer. */
  const turn = useRef(0)
  const touched = useRef(false), sending = useRef(false), last = useRef<LinkAnswer | null>(null), from = useRef<Answer | null>(null)
  const lang = chosen ?? paper?.lang ?? first, w = paperWords(lang)

  const read = async () => {
    const mine = ++turn.current
    try {
      const r = await store.read(paperKey)
      if (mine !== turn.current) return
      // What they just did is no longer the news when something else happened since then.
      if (r.paper.state !== paper?.state) setNow(null)
      setPaper(r.paper)
      setTrouble(null)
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
  /** The page has only a sentence. When that changes, the keyboard goes to the new one. */
  const alone = !paper && trouble, before = useRef<string | null>(null)
  useEffect(() => {
    if (before.current || (alone && from.current)) title.current?.focus({ preventScroll: true })
    before.current = alone || null
  }, [alone])
  // The answers and their form open and close in the same bar, over the paper, which stays where it is. With large text or on a low screen the bar is at the end of the page, and then it has to come into view.
  const show = () => settled(() => { const el = bar.current; if (el && getComputedStyle(el).position === 'static') bring(el, el.querySelector<HTMLElement>('[role=alert], [data-wrong]')) })
  useEffect(() => {
    if (step) return show()
    if (!from.current) return
    bar.current?.querySelector<HTMLElement>(`[data-step=${from.current}]`)?.focus({ preventScroll: true })
    from.current = null
  }, [step])
  useEffect(() => { if (problem) show() }, [problem])
  useEffect(() => {
    if (now === 'done') {
      said.current?.focus({ preventScroll: true })
      // An approval adds a line to the paper. It starts to open in the next picture, and only then `settled` can wait for it.
      return void requestAnimationFrame(() => requestAnimationFrame(show))
    }
    if (!now) return
    // Their answer did not count, and the reason is over the paper.
    scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    title.current?.focus({ preventScroll: true })
  }, [now])
  const b = paper?.body, state = paper?.state ?? '', asks = state === 'pending' && !!b, done = now === 'done' && !!b
  // What has the focus stays out from under the bar (styles.css).
  useLayoutEffect(() => {
    const el = bar.current
    if (!el) return
    const seen = new ResizeObserver(() => document.documentElement.style.setProperty('--answers', getComputedStyle(el).position === 'sticky' ? `${el.offsetHeight}px` : '0px'))
    seen.observe(el)
    return () => seen.disconnect()
  }, [asks || done])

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
    setBusy(true)
    const mine = ++turn.current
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
      else setProblem((was) => ({ why, times: (was?.times ?? 0) + 1 }))
    } finally { sending.current = false; setBusy(false) }
  }
  const open = (next: Answer) => { from.current = next; setNow(null); setProblem(null); setStep(next) }

  // Right after an answer the news is in the bar, where they pressed. The page over it still says what it said, so nothing moves while they read.
  const stands = done ? 'pending' : state, owed = OWED.includes(stands), answered = ANSWERED.includes(stands)
  // The words that ask for a call have the number beside them.
  const callNow = !b || stands === 'expired' || answered || (owed && !paper.howToPay)
  const call = paper?.phone && <Base asChild variant="outline" className={TALL}><a href={`tel:${paper.phone}`}>{w.page.call(paper.phone)}</a></Base>
  const says = !paper ? (trouble === 'link' ? w.page.badLink : trouble === 'slow' ? w.page.slow : w.page.notOpened) : w.sentence(done ? { ...paper, state: 'pending' } : paper)
  /** The first sentence is the large one. A name can have a period, so an approval stays whole. */
  const split = (words: string) => words.match(/^(.*?\.) (.+)$/)?.slice(1) ?? [words, '']
  const [big, small] = state === 'approved' && !done ? [says, ''] : split(says), [arrived, news] = done ? split(w.sentence(paper!, true)) : ['', '']
  const all = b && w.steps(paper, b.total, b.deposit), s = all && step ? all[step] : null
  return (
    <Speak lang={lang} choose={setChosen}>
      <div lang={lang} className="flex grow flex-col" onClickCapture={touch}>
        <header className="border-b border-line bg-white print:hidden">
          <div className="mx-auto flex min-h-16 max-w-[44rem] items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
            {paper ? <p className="arrive min-w-0"><span className="block font-semibold">{paper.company}</span><span className="block text-sm text-soft">{w.kind[paper.kind]} {paper.number}</span></p> : alone ? <span /> : <WaitCompany />}
            {/* Until the paper comes nobody knows its language. */}
            {(paper || alone) && <Button look="quiet" className={`arrive -mr-3 ${TALL}`} lang={lang === 'es' ? 'en' : 'es'} onClick={() => setChosen(lang === 'es' ? 'en' : 'es')}>{w.page.other}</Button>}
          </div>
        </header>
        <main className="mx-auto w-full max-w-[44rem] grow space-y-6 px-4 pt-6 pb-8 sm:px-6 sm:pt-8 print:contents">
          {paper || trouble ? (
            <div key={paper ? 'paper' : 'alone'} className="arrive print:hidden"><Grow className="space-y-4">
              {now === 'closed' && answered && <p>{w.page.closed}</p>}
              {now === 'changed' && <p>{w.page.changed}</p>}
              <h1 ref={title} tabIndex={-1}>{big}{small && <span className="mt-1 block text-base font-normal tracking-normal">{small}</span>}</h1>
              {!paper && trouble !== 'link' && <Button look="main" className={TALL} onClick={read}>{w.page.again}</Button>}
              {answered && <p>{w.page.mistake}</p>}
              {owed && (paper!.howToPay ? <section className="rounded-lg bg-white p-5 shadow-card sm:px-8"><h2>{w.page.howToPay}</h2><p className="mt-1 text-base whitespace-pre-line">{paper!.howToPay}</p></section> : <p>{w.page.callToPay}</p>)}
              {callNow && call}
            </Grow></div>
          ) : <WaitCustomer says={w.page.opening} />}
          {paper && b && <>
            <div className={`arrive print:contents ${owed && paper.howToPay ? 'pay-above' : ''}`}><Grow><PaperDoc paper={paper} /></Grow></div>
            <div className={`arrive flex flex-wrap gap-2 print:hidden ${callNow ? '' : 'max-sm:*:grow'}`}>{!callNow && call}<PrintButton paper={paper} lang={lang} look={paper.kind === 'estimate' ? 'quiet' : 'main'} className={callNow && paper.kind === 'estimate' ? `-ml-3.5 ${TALL}` : TALL} /></div>
          </>}
        </main>
        {(asks || done) && (
          <div ref={bar} className="answers arrive sticky bottom-0 border-t border-line bg-white max-[19rem]:static print:hidden [@media(max-height:560px)]:static">
            <div className="mx-auto max-w-[44rem] px-4 pt-3 pb-2 sm:px-6"><Grow>
              {done ? (
                <div key="done" className="arrive flex items-start gap-x-4 gap-y-3 py-3 max-[19rem]:flex-wrap">
                  <Done big />
                  <div className="min-w-0 space-y-3">
                    <p ref={said} tabIndex={-1}><span className="block text-title font-semibold tracking-[-0.02em]">{arrived}</span> <span className="mt-1 block text-base">{news}</span></p>
                    {state === 'approved' && b.deposit && <p>{w.depositComes(b.deposit)}</p>}
                    <p>{w.page.mistake}</p>
                    {call}
                  </div>
                </div>
              ) : step && s ? (
                <form key={step} onSubmit={answer} className="arrive py-3">
                  <OnBack leave={() => { if (!sending.current) setStep(null) }} stays={() => sending.current} />
                  <Opened title={s.title}>
                    <div className="space-y-2"><p>{s.words}</p>{s.deposit && <p>{s.deposit}</p>}</div>
                    <Field label={s.field} value={typed[step]} onChange={(e) => setTyped({ ...typed, [step]: e.target.value })}
                      {...(step === 'approved' ? { autoComplete: 'name', autoCapitalize: 'words', maxLength: MAX.who, wrong: typed.approved.trim().length === 1 && s.missing! } : { lines: 3, maxLength: MAX.said })}
                      {...(s.missing ? { required: true, missing: s.missing } : { optional: true })} />
                    <Grow>{problem && <p key={problem.times} role="alert" className="arrive font-medium">{problem.why === 'slow' ? w.page.slow : w.page.unknown}</p>}</Grow>
                    <div className="flex flex-wrap gap-2"><Button type="submit" look="main" busy={busy} className={`grow px-5 ${TALLER}`}>{s.send}</Button><Button className={`px-5 ${TALLER}`} onClick={() => { if (!sending.current) setStep(null) }}>{w.page.back}</Button></div>
                  </Opened>
                </form>
              ) : (
                <div key="answers" className="arrive">
                  <Button look="main" data-step="approved" className={`w-full ${TALLER}`} onClick={() => open('approved')}>{all!.approved.open}</Button>
                  <div className="mt-1 grid grid-cols-2 gap-2 max-[19rem]:grid-cols-1">{(['changes', 'declined'] as const).map((x) => <Button key={x} look="quiet" data-step={x} className={TALL} onClick={() => open(x)}>{all![x].open}</Button>)}</div>
                </div>
              )}
            </Grow></div>
          </div>
        )}
      </div>
    </Speak>
  )
}
