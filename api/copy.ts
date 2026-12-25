import { createCopyApi, siteCopy } from '../server/copies.ts'
import { vercelPool } from '../server/vercel.ts'

// The address /api/copy on Vercel. The cron job of vercel.json calls it once a day, with CRON_SECRET. Locally, server/dev.ts does the same job.

export default { fetch: createCopyApi(vercelPool(), siteCopy(process.env)) }
