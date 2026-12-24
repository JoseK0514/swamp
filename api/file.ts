import { createFileApi } from '../server/files.ts'
import { siteAuth } from '../server/site.ts'
import { blobStorage } from '../server/storage.ts'
import { vercelPool } from '../server/vercel.ts'

// The address /api/file on Vercel. Locally, server/dev.ts does the same job.

const pool = vercelPool()
export default { fetch: createFileApi(pool, siteAuth(pool, process.env), blobStorage(process.env)) }
