import { createPaperApi } from '../server/paper.ts'
import { sitePaper } from '../server/site.ts'
import { vercelPool } from '../server/vercel.ts'

// The address /api/paper on Vercel, for the customer's page. Locally, server/dev.ts does the same job.

const pool = vercelPool()
export default { fetch: createPaperApi(pool, sitePaper(process.env)) }
