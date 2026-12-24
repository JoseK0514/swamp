import { useState } from 'react'
import { useLang } from './lang'
import { Button, Field } from './ui/kit'
import { Logo } from './ui/Mark'

type Answer = 'ok' | 'refused' | 'offline' | 'busy'
async function ask(path: string, init?: RequestInit): Promise<Answer> {
  try {
    const r = await fetch(`/api/auth${path}`, { redirect: 'manual', signal: AbortSignal.timeout(15_000), ...init })
    return r.ok ? 'ok' : r.status === 429 ? 'busy' : r.status >= 500 ? 'offline' : 'refused'
  } catch { return 'offline' }
}

/** Asks for a link. When the address already carries one, waits for a tap, because mail scanners open links too. */
export function SignIn({ onDone }: { onDone: () => void }) {
  const { lang, setLang, tx } = useLang()
  const [token, setToken] = useState(() => location.hash.match(/^#entrar-(.+)$/)?.[1])
  const [email, setEmail] = useState('')
  const [answer, setAnswer] = useState<Answer | null>(null)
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
        <Logo className="mb-6 size-10" /><h1 className="mb-5">{tx('Entra a tus trabajos', 'Sign in to your jobs')}</h1>
        {answer && answer !== 'ok' && <p role="alert" className="mb-4 font-medium text-bad">{trouble[answer]}</p>}
        {token ? <Button look="main" className="w-full" onClick={enter}>{tx('Entrar', 'Sign in')}</Button> : answer === 'ok' ? (
          <>
            <p role="status">{tx('Si ese correo está en la lista, el enlace va en camino. Dura 10 minutos y sirve una sola vez.', 'If that email is on the list, the link is on its way. It lasts 10 minutes and works once.')}</p>
            <Button className="mt-5 w-full" onClick={() => setAnswer(null)}>{tx('No llegó, pedir otro', 'It didn’t arrive, ask again')}</Button>
          </>
        ) : (
          <form className="space-y-5" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await send(); setBusy(false) }}>
            <Field label={tx('Tu correo', 'Your email')} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button look="main" type="submit" className="w-full" busy={busy}>{tx('Enviarme un enlace', 'Send me a link')}</Button>
          </form>
        )}
        <Button look="quiet" className="mt-5 -ml-2" lang={lang === 'es' ? 'en' : 'es'} onClick={() => setLang(lang === 'es' ? 'en' : 'es')}>{lang === 'es' ? 'English' : 'Español'}</Button>
      </div>
    </main>
  )
}
