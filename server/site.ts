import { waitUntil } from '@vercel/functions'
import type pg from 'pg'
import { createAuth, LINK_MINUTES, type Auth } from './auth.ts'
import { resend, type Mail } from './mail.ts'

// Reads the settings from the environment. README.md lists them.

type Env = Record<string, string | undefined>
const why = (error: unknown) => (error instanceof Error ? error.message : 'unknown error')

const sendLink = (env: Env) => async (to: string, url: string) => {
  const mailer = resend(env)
  if (!mailer) return console.log(`Sign-in link for ${to}: ${url}`)
  const sent = mailer.send({
    to: [to],
    subject: 'NEVORA Field: your sign-in link / tu enlace para entrar',
    text: `Open this link to sign in to NEVORA Field. It lasts ${LINK_MINUTES} minutes and works once.\nAbre este enlace para entrar a NEVORA Field. Dura ${LINK_MINUTES} minutos y sirve una sola vez.\n\n${url}\n\nIf you didn’t ask for it, ignore this email.\nSi no lo pediste, ignora este correo.`,
  })
  // Nobody waits for it. A failure or a delay in the answer would tell a stranger who works here.
  waitUntil(sent.catch((error) => console.error('nevora-field: a sign-in email was not sent:', why(error))))
}

/** Production uses its own domain. Any other branch uses the address that Vercel gives it. */
const address = (env: Env) => {
  const host = (env.VERCEL_ENV === 'production' ? env.VERCEL_PROJECT_PRODUCTION_URL : env.VERCEL_BRANCH_URL) || env.VERCEL_URL
  return env.SITE_URL || (host && `https://${host}`)
}

/** What every address needs, or an error that names what is missing. */
function basics(env: Env) {
  const site = address(env)
  // On Vercel nobody can enter without email, so a missing key stops everything at once and shows in the log.
  const missing = [!site && 'SITE_URL', ...['AUTH_SECRET', ...(env.VERCEL ? ['RESEND_API_KEY', 'EMAIL_FROM'] : [])].map((name) => !env[name] && name)].filter(Boolean)
  if (missing.length) throw new Error(`nevora-field: missing ${missing.join(', ')}`)
  return { site: new URL(site!).origin, secret: env.AUTH_SECRET! }
}
export const siteAuth = (pool: pg.Pool, env: Env) => createAuth({ pool, ...basics(env), sendLink: sendLink(env) })

/** For the customer's page. The owners hear of an answer by email, and the customer does not wait for it. */
export const sitePaper = (env: Env) => ({
  ...basics(env),
  tell: (mail: Mail) => {
    const mailer = resend(env)
    if (!mailer) return console.log(`Email for ${mail.to.join(', ')}\n${mail.subject}\n${mail.text}`)
    waitUntil(mailer.send(mail).catch((error) => console.error('nevora-field: an email about an answer was not sent:', why(error))))
  },
})

/** Vercel sends every address under /api/auth to one file and puts the rest of the address in ?path=. */
function originalAddress(request: Request): Request {
  const url = new URL(request.url)
  const path = url.searchParams.get('path')
  if (path === null) return request
  url.searchParams.delete('path')
  url.pathname = `/api/auth/${path}`
  return new Request(url, request)
}

/** Every address under /api/auth. An error that the library lets through never reaches the visitor. */
export const createAuthApi = (auth: Pick<Auth, 'handler'>) => async (request: Request): Promise<Response> => {
  try { return await auth.handler(originalAddress(request)) } catch (error) {
    console.error('nevora-field:', why(error))
    return Response.json({ error: 'server' }, { status: 500, headers: { 'cache-control': 'no-store' } })
  }
}
