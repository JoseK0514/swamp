import { createAuthApi, siteAuth } from '../server/site.ts'
import { vercelPool } from '../server/vercel.ts'

// Every address under /api/auth on Vercel. vercel.json sends them here. Locally, server/dev.ts does the same job.

export default { fetch: createAuthApi(siteAuth(vercelPool(), process.env)) }
