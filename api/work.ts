import { createWorkApi } from '../server/api.ts'
import { siteAuth } from '../server/site.ts'
import { blobStorage } from '../server/storage.ts'
import { vercelPool } from '../server/vercel.ts'

// The address /api/work on Vercel. Locally, server/dev.ts does the same job.

const pool = vercelPool()
export default { fetch: createWorkApi(pool, siteAuth(pool, process.env), Date.now, blobStorage(process.env)) }
