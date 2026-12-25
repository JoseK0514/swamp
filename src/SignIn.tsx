import signature from './assets/nevora-field.svg'
import { useEffect, useRef, useState } from 'react'
import { useLang } from './lang'
import { Done, Grow } from './ui/flow'
import { Button, Field, Sheet } from './ui/kit'
import { hasKept } from './ui/typed'
import { WaitDoor } from './ui/Waiting'

type Answer = 'ok' | 'refused' | 'offline' | 'busy'
async function ask(path: string, init?: RequestInit): Promise<Answer> {
  try {
    const r = await fetch(`/api/auth${path}`, { redirect: 'manual', signal: AbortSignal.timeout(15_000), ...init })
    return r.ok ? 'ok' : r.status === 429 ? 'busy' : r.status >= 500 ? 'offline' : 'refused'
  } catch { return 'offline' }
}

const tokenHere = () => location.hash.match(/^#entrar-(.+)$/)?.[1]

/** The email, and asking for its link. */
function useLink() {
  const { tx } = useLang()
  const [email, setEmail] = useState('')
  const [answer, setAnswer] = useState<Answer | null>(null)
  /** Where the link went. The field can change before the answer comes. */
  const [asked, setAsked] = useState('')
  /** How many answers came. The same problem again is said again. */
  const [times, setTimes] = useState(0), [busy, setBusy] = useState(false)
  const said = (a: Answer) => { setAnswer(a); setTimes((n) => n + 1) }
  const send = async () => {
    if (busy) return
    const to = email.trim()
    setBusy(true)
    setAnswer(null)
    setAsked(to)
    said(await ask('/sign-in/magic-link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: to }) }))
    setBusy(false)
  }
  const trouble = { ok: '', refused: tx('Ese enlace ya se usó o venció. Pide otro.', 'That link was used or has expired. Ask for another.'), offline: tx('Sin conexión. Inténtalo otra vez.', 'No connection. Try again.'), busy: tx('Demasiados intentos. Espera un minuto.', 'Too many attempts. Wait a minute.') }
  return {
    answer, setAnswer, said, times, busy, send, trouble,
    field: <Field label={tx('Tu correo', 'Your email')} type="email" autoComplete="email" maxLength={200} required missing={tx('Escribe tu correo.', 'Enter your email.')} value={email} onChange={(e) => setEmail(e.target.value)} />,
    sent: tx(`Si ${asked} tiene acceso, el enlace va en camino. Dura 10 minutos y sirve una sola vez. Si no llega, busca en el correo no deseado o prueba con otro correo.`, `If ${asked} has access, the link is on its way. It lasts 10 minutes and works once. If it doesn’t arrive, check your spam folder or try another email.`),
  }
}

/** The session ended while somebody was writing. Their page stays under this. The link opens in another tab, and this one goes on when they come back to it. */
export function SignInOver({ onClose }: { onClose: () => void }) {
  const { tx } = useLang()
  const { answer, setAnswer, times, busy, send, trouble, field, sent } = useLink()
  const done = answer === 'ok', at = useRef<HTMLParagraphElement>(null)
  useEffect(() => { if (done) at.current?.focus({ preventScroll: true }) }, [done])
  return (
    <Sheet title={tx('Tu sesión venció', 'Your session ended')} onClose={onClose} onSubmit={done ? undefined : send} footer={done ? <Button onClick={() => setAnswer(null)}>{tx('Usar otro correo', 'Use another email')}</Button> : <Button look="main" type="submit" busy={busy}>{tx('Enviarme un enlace', 'Send me a link')}</Button>}>
      {/* An email here is not something to save. */}
      <div data-door onChange={(e) => e.stopPropagation()}><Grow>{done ? (
        <div key="sent" className="arrive space-y-3">
          <p ref={at} role="status" tabIndex={-1} className="outline-none">{sent}</p>
          <p className="font-medium">{tx('Entra con el enlace y vuelve a esta pestaña. Lo que escribiste te espera aquí.', 'Sign in with the link and come back to this tab. What you wrote will be waiting here.')}</p>
        </div>
      ) : (
        <div key="form" className="arrive space-y-5">
          <p>{tx('Lo que escribiste sigue aquí. Entra otra vez para guardarlo.', 'What you wrote is still here. Sign in again to save it.')}</p>
          {field}
          {answer && <p key={times} role="alert" className="arrive text-sm font-medium text-bad">{trouble[answer]}</p>}
        </div>
      )}</Grow></div>
    </Sheet>
  )
}

/** Asks for a link. When the address already carries one, waits for a tap, because mail scanners open links too. */
export function SignIn({ onDone, ended }: { onDone: () => Promise<void>; /** Their session ended, and nobody signed out. */ ended?: boolean }) {
  const { lang, setLang, tx } = useLang()
  const [token, setToken] = useState(tokenHere)
  const { answer, setAnswer, said, times, busy, send, trouble, field, sent } = useLink()
  const [waiting] = useState(hasKept)
  // The link can open in a tab that already shows this page.
  useEffect(() => {
    const arrive = () => { const next = tokenHere(); if (next) { setToken(next); setAnswer(null) } }
    addEventListener('hashchange', arrive)
    return () => removeEventListener('hashchange', arrive)
  }, [])
  const enter = async () => {
    setAnswer(null)
    const a = await ask(`/magic-link/verify?token=${encodeURIComponent(token!)}`)
    if (a === 'refused') { setToken(undefined); history.replaceState(null, '', location.pathname) }
    if (a !== 'ok') return said(a)
    history.replaceState(null, '', `${location.pathname}#today`)
    await onDone()
    // Still here: the link was good, and this person has no company to open.
    setToken(undefined)
  }
  /** What the card asks for or says now. The keyboard goes with it. */
  const stage = token ? 'enter' : answer === 'ok' ? 'sent' : 'form', card = useRef<HTMLDivElement>(null), first = useRef(stage)
  useEffect(() => {
    if (first.current === stage) return
    first.current = stage
    card.current?.querySelector<HTMLElement>(stage === 'form' ? 'input' : '[role=status], button')?.focus({ preventScroll: true })
  }, [stage])
  const why = (key: 'refused' | 'other') => { const mine = answer && answer !== 'ok' && (answer === 'refused') === (key === 'refused'); return <Grow>{mine && <p key={times} role="alert" className={`arrive font-medium text-bad ${key === 'refused' ? 'pb-5' : 'pt-4'}`}>{trouble[answer]}</p>}</Grow> }
  return (
    <WaitDoor logo={signature}>
      <h1 className="arrive mb-5">{tx('Entra a tus trabajos', 'Sign in to your jobs')}</h1>
      {ended && stage !== 'sent' && <p className="arrive -mt-3 mb-5">{tx('Tu sesión venció.', 'Your session ended.')}{waiting && ` ${tx('Lo que escribiste sigue aquí.', 'What you wrote is still here.')}`}</p>}
      <div ref={card} className="arrive"><Grow>
        {stage === 'enter' ? <div key="enter"><Button look="main" className="w-full" onClick={enter}>{tx('Entrar', 'Sign in')}</Button>{why('other')}</div> : stage === 'sent' ? (
          <div key="sent" className="arrive">
            <Done big className="mb-4 -ml-1 size-11" />
            <p role="status" tabIndex={-1} className="outline-none">{sent}</p>
            <Button className="mt-5 w-full" onClick={() => setAnswer(null)}>{tx('Usar otro correo', 'Use another email')}</Button>
          </div>
        ) : (
          <form key="form" className="arrive" onSubmit={(e) => { e.preventDefault(); void send() }}>
            {why('refused')}
            {field}
            <Button look="main" type="submit" className="mt-5 w-full" busy={busy}>{tx('Enviarme un enlace', 'Send me a link')}</Button>
            {why('other')}
          </form>
        )}
      </Grow></div>
      <Button look="quiet" className="arrive mt-5 -ml-3.5" lang={lang === 'es' ? 'en' : 'es'} onClick={() => setLang(lang === 'es' ? 'en' : 'es')}>{lang === 'es' ? 'English' : 'Español'}</Button>
    </WaitDoor>
  )
}
