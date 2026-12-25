import { betterAuth } from 'better-auth'
import { createAuthMiddleware } from 'better-auth/api'
import { magicLink } from 'better-auth/plugins/magic-link'
import type pg from 'pg'

// Everybody signs in with a one-time link by email. The people table says who may enter and as what.

export interface AuthOptions {
  pool: pg.Pool
  /** The address people open, such as https://example.com. */
  site: string
  secret: string
  sendLink: (email: string, url: string) => Promise<void>
}

export const LINK_MINUTES = 10
const DAY = 86400
/** Someone else may keep asking for links to one address. That inbox gets a few, and each one works. */
const MAX_LINKS = 5

export function createAuth({ pool, site, secret, sendLink }: AuthOptions) {
  const clean = (email: unknown) => (typeof email === 'string' ? email.trim().toLowerCase() : '')
  // One email can work in several companies, and signs in once for all of them.
  const mayEnter = async (email: unknown) => (await pool.query('select company from people where email = $1 and active limit 1', [clean(email)])).rowCount === 1

  const auth = betterAuth({
    baseURL: site,
    basePath: '/api/auth',
    secret,
    database: pool,
    telemetry: { enabled: false },
    // Without this line the library logs a whole database error, which can carry an email. createAuthApi logs only its message.
    onAPIError: { throw: true },
    user: { modelName: 'auth_users' },
    account: { modelName: 'auth_accounts' },
    verification: { modelName: 'auth_links' },
    // Without the cookie cache, every request asks the database. With it, a phone that was signed out would go on for minutes.
    session: { modelName: 'auth_sessions', expiresIn: 30 * DAY, updateAge: DAY, cookieCache: { enabled: false } },
    // Kept in the database, because each server on Vercel has its own memory.
    rateLimit: { enabled: true, storage: 'database', modelName: 'auth_attempts', window: 60, max: 60 },
    advanced: {
      // Vercel writes this header itself. A visitor cannot fake it.
      ipAddress: { ipAddressHeaders: ['x-real-ip'] },
      // Written out, because the library turns both checks off during tests.
      disableOriginCheck: false,
      disableCSRFCheck: false,
    },
    hooks: {
      // Answers the same for every email, so nobody can find out who works here.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === '/sign-in/magic-link' && !(await mayEnter(ctx.body?.email))) return ctx.json({ status: true })
      }),
    },
    databaseHooks: { user: { create: { before: async (user) => mayEnter(user.email) } } },
    plugins: [
      magicLink({
        expiresIn: LINK_MINUTES * 60,
        storeToken: 'hashed',
        sendMagicLink: async ({ email, token }) => {
          const { rows } = await pool.query(`select count(*)::int as live from auth_links where identifier like 'magic-link:%' and "expiresAt" > now() and position($1 in lower(value)) > 0`, [JSON.stringify(clean(email))])
          if (rows[0].live > MAX_LINKS) return
          // Opens a page with a button. Mail scanners open links, and this one works only once.
          await sendLink(email, `${site}/#entrar-${token}`)
        },
      }),
    ],
  })

  return {
    handler: auth.handler,
    site,
    /** The email of this session, or null. The caller still has to find it among the active people. */
    async emailOf(headers: Headers): Promise<string | null> {
      const session = await auth.api.getSession({ headers })
      return session ? clean(session.user.email) : null
    },
  }
}
/** This browser still has the cookie of a session. The cookie and the session end on the same day, and signing out there takes it away, so without its session somebody ended it from another place. */
export const hadSession = (headers: Headers) => /(^|;\s*)(__Secure-)?better-auth\.session_token=./.test(headers.get('cookie') ?? '')
export type Auth = ReturnType<typeof createAuth>
