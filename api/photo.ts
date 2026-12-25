import { createPhotoApi } from '../server/photos.ts'
import { siteAuth } from '../server/site.ts'
import { blobStorage } from '../server/storage.ts'
import { vercelPool } from '../server/vercel.ts'

// The address /api/photo on Vercel. Locally, server/dev.ts does the same job.

const pool = vercelPool()
export default { fetch: createPhotoApi(pool, siteAuth(pool, process.env), Date.now, blobStorage(process.env)) }
