import { createExportApi } from '../server/export.ts'
import { siteAuth } from '../server/site.ts'
import { vercelPool } from '../server/vercel.ts'

// The address /api/export on Vercel. Locally, server/dev.ts does the same job.

const pool = vercelPool()
export default { fetch: createExportApi(pool, siteAuth(pool, process.env)) }
