import signature from './assets/nevora-field.svg'
import { useEffect, useState } from 'react'
import { useLang } from './lang'
import { Button, Field } from './ui/kit'

type Answer = 'ok' | 'refused' | 'offline' | 'busy'
async function ask(path: string, init?: RequestInit): Promise<Answer> {
  try {
    const r = await fetch(`/api/auth${path}`, { redirect: 'manual', signal: AbortSignal.timeout(15_000), ...init })
    return r.ok ? 'ok' : r.status === 429 ? 'busy' : r.status >= 500 ? 'offline' : 'refused'
  } catch { return 'offline' }
}

const tokenHere = () => location.hash.match(/^#entrar-(.+)$/)?.[1]

/** Asks for a link. When the address already carries one, waits for a tap, because mail scanners open links too. */
export function SignIn({ onDone }: { onDone: () => void }) {
  const { lang, setLang, tx } = useLang()
  const [token, setToken] = useState(tokenHere)
  const [email, setEmail] = useState('')
  const [answer, setAnswer] = useState<Answer | null>(null)
  // The link can open in a tab that already shows this page.
  useEffect(() => {
    const arrive = () => { const next = tokenHere(); if (next) { setToken(next); setAnswer(null) } }
    addEventListener('hashchange', arrive)
    return () => removeEventListener('hashchange', arrive)
  }, [])
  const enter = async () => {
    const a = await ask(`/magic-link/verify?token=${encodeURIComponent(token!)}`)
    if (a === 'refused') { setToken(undefined); history.replaceState(null, '', location.pathname) }
    if (a !== 'ok') return setAnswer(a)
    history.replaceState(null, '', `${location.pathname}#today`)
    onDone()
  }
  const send = async () => setAnswer(await ask('/sign-in/magic-link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: email.trim() }) }))
  const [busy, setBusy] = useState(false)
  const trouble = { ok: '', refused: tx('Ese enlace ya se usó o venció. Pide otro.', 'That link was used or has expired. Ask for another.'), offline: tx('Sin conexión. Inténtalo otra vez.', 'No connection. Try again.'), busy: tx('Demasiados intentos. Espera un minuto.', 'Too many attempts. Wait a minute.') }
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-sm rounded-xl border border-transparent bg-white p-6 shadow-card sm:p-8">
        {/* The file has room around it. This puts the Flag in line with the words below. */}<img src={signature} alt="NEVORA Field" width="1310" height="336" className="-mt-3 -ml-[2.4%] mb-4 h-auto w-[90%]" /><h1 className="mb-5">{tx('Entra a tus trabajos', 'Sign in to your jobs')}</h1>
        {answer && answer !== 'ok' && <p role="alert" className="mb-4 font-medium text-bad">{trouble[answer]}</p>}
        {token ? <Button look="main" className="w-full" onClick={enter}>{tx('Entrar', 'Sign in')}</Button> : answer === 'ok' ? (
          <>
            <p role="status">{tx(`Si ${email.trim()} tiene acceso, el enlace va en camino. Dura 10 minutos y sirve una sola vez. Si no llega, busca en el correo no deseado o prueba con otro correo.`, `If ${email.trim()} has access, the link is on its way. It lasts 10 minutes and works once. If it doesn’t arrive, check your spam folder or try another email.`)}</p>
            <Button className="mt-5 w-full" onClick={() => setAnswer(null)}>{tx('Usar otro correo', 'Use another email')}</Button>
          </>
        ) : (
          <form className="space-y-5" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await send(); setBusy(false) }}>
            <Field label={tx('Tu correo', 'Your email')} type="email" autoFocus={!!email} autoComplete="email" maxLength={200} required missing={tx('Escribe tu correo.', 'Enter your email.')} value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button look="main" type="submit" className="w-full" busy={busy}>{tx('Enviarme un enlace', 'Send me a link')}</Button>
          </form>
        )}
        <Button look="quiet" className="mt-5 -ml-2" lang={lang === 'es' ? 'en' : 'es'} onClick={() => setLang(lang === 'es' ? 'en' : 'es')}>{lang === 'es' ? 'English' : 'Español'}</Button>
      </div>
    </main>
  )
}
