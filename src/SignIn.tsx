import signature from './assets/nevora-field.svg'
import { useEffect, useRef, useState } from 'react'
import { useLang } from './lang'
import { Done, Grow } from './ui/flow'
import { Button, Field } from './ui/kit'
import { WaitDoor } from './ui/Waiting'

type Answer = 'ok' | 'refused' | 'offline' | 'busy'
async function ask(path: string, init?: RequestInit): Promise<Answer> {
  try {
    const r = await fetch(`/api/auth${path}`, { redirect: 'manual', signal: AbortSignal.timeout(15_000), ...init })
    return r.ok ? 'ok' : r.status === 429 ? 'busy' : r.status >= 500 ? 'offline' : 'refused'
  } catch { return 'offline' }
}

const tokenHere = () => location.hash.match(/^#entrar-(.+)$/)?.[1]

/** Asks for a link. When the address already carries one, waits for a tap, because mail scanners open links too. */
export function SignIn({ onDone }: { onDone: () => Promise<void> }) {
  const { lang, setLang, tx } = useLang()
  const [token, setToken] = useState(tokenHere)
  const [email, setEmail] = useState('')
  const [answer, setAnswer] = useState<Answer | null>(null)
  /** How many answers came. The same problem again is said again. */
  const [times, setTimes] = useState(0)
  // The link can open in a tab that already shows this page.
  useEffect(() => {
    const arrive = () => { const next = tokenHere(); if (next) { setToken(next); setAnswer(null) } }
    addEventListener('hashchange', arrive)
    return () => removeEventListener('hashchange', arrive)
  }, [])
  const enter = async () => {
    const a = await ask(`/magic-link/verify?token=${encodeURIComponent(token!)}`)
    setTimes((n) => n + 1)
    if (a === 'refused') { setToken(undefined); history.replaceState(null, '', location.pathname) }
    if (a !== 'ok') return setAnswer(a)
    history.replaceState(null, '', `${location.pathname}#today`)
    await onDone()
    // Still here: the link was good, and this person has no company to open.
    setToken(undefined)
  }
  const send = async () => {
    setAnswer(await ask('/sign-in/magic-link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: email.trim() }) }))
    setTimes((n) => n + 1)
  }
  const [busy, setBusy] = useState(false)
  /** What the card asks for or says now. The keyboard goes with it. */
  const stage = token ? 'enter' : answer === 'ok' ? 'sent' : 'form', card = useRef<HTMLDivElement>(null), first = useRef(stage)
  useEffect(() => {
    if (first.current === stage) return
    first.current = stage
    card.current?.querySelector<HTMLElement>(stage === 'form' ? 'input' : '[role=status], button')?.focus({ preventScroll: true })
  }, [stage])
  const trouble = { ok: '', refused: tx('Ese enlace ya se usó o venció. Pide otro.', 'That link was used or has expired. Ask for another.'), offline: tx('Sin conexión. Inténtalo otra vez.', 'No connection. Try again.'), busy: tx('Demasiados intentos. Espera un minuto.', 'Too many attempts. Wait a minute.') }
  const why = (key: 'refused' | 'other') => { const mine = answer && answer !== 'ok' && (answer === 'refused') === (key === 'refused'); return <Grow>{mine && <p key={times} role="alert" className={`arrive font-medium text-bad ${key === 'refused' ? 'pb-5' : 'pt-4'}`}>{trouble[answer]}</p>}</Grow> }
  return (
    <WaitDoor logo={signature}>
      <h1 className="arrive mb-5">{tx('Entra a tus trabajos', 'Sign in to your jobs')}</h1>
      <div ref={card} className="arrive"><Grow>
        {stage === 'enter' ? <div key="enter"><Button look="main" className="w-full" onClick={enter}>{tx('Entrar', 'Sign in')}</Button>{why('other')}</div> : stage === 'sent' ? (
          <div key="sent" className="arrive">
            <Done big className="mb-4 -ml-1 size-11" />
            <p role="status" tabIndex={-1} className="outline-none">{tx(`Si ${email.trim()} tiene acceso, el enlace va en camino. Dura 10 minutos y sirve una sola vez. Si no llega, busca en el correo no deseado o prueba con otro correo.`, `If ${email.trim()} has access, the link is on its way. It lasts 10 minutes and works once. If it doesn’t arrive, check your spam folder or try another email.`)}</p>
            <Button className="mt-5 w-full" onClick={() => setAnswer(null)}>{tx('Usar otro correo', 'Use another email')}</Button>
          </div>
        ) : (
          <form key="form" className="arrive" onSubmit={async (e) => { e.preventDefault(); if (busy) return; setBusy(true); await send(); setBusy(false) }}>
            {why('refused')}
            <Field label={tx('Tu correo', 'Your email')} type="email" autoComplete="email" maxLength={200} required missing={tx('Escribe tu correo.', 'Enter your email.')} value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button look="main" type="submit" className="mt-5 w-full" busy={busy}>{tx('Enviarme un enlace', 'Send me a link')}</Button>
            {why('other')}
          </form>
        )}
      </Grow></div>
      <Button look="quiet" className="arrive mt-5 -ml-3.5" lang={lang === 'es' ? 'en' : 'es'} onClick={() => setLang(lang === 'es' ? 'en' : 'es')}>{lang === 'es' ? 'English' : 'Español'}</Button>
    </WaitDoor>
  )
}
