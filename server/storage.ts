import { BlobNotFoundError, del, get, getDownloadUrl, head, issueSignedToken, list, parseStoreIdFromDelegationToken, presignUrl, put } from '@vercel/blob'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ALLOWED, isPicture } from '../src/domain/files.ts'

// Where the files themselves live. The database only keeps their names. Phones send and open files here directly. Only the photos of visits and the daily copies go through our server.

export interface Upload { url: string; method: 'PUT'; headers: Record<string, string> }
export interface Storage {
  /** An address that takes one file, once, with this type and no more than this size. */
  uploadUrl(key: string, type: string, size: number): Promise<Upload>
  /** An address that lasts a few minutes. Only a pdf or a picture opens in the browser. Anything else downloads. */
  downloadUrl(key: string, name: string, type: string): Promise<string>
  /** The size of a stored file, or null when it is not there. */
  exists(key: string, type: string): Promise<number | null>
  /** Removing something that is not there is fine. */
  remove(key: string): Promise<void>
  /** Keeps something that our server already has. */
  write(key: string, type: string, data: Buffer): Promise<void>
  /** All of it, or null when it is not there. */
  read(key: string, type: string): Promise<Buffer | null>
}
/** Where the daily copies of the database go. Their names begin with `copies/`, and no address of the app opens one. */
export interface Copies {
  list(): Promise<{ name: string; size: number }[]>
  write(name: string, data: Buffer): Promise<void>
  /** From the storage itself, never from a cache. */
  read(name: string): Promise<Buffer | null>
  remove(names: string[]): Promise<void>
}

/** A slow phone needs time to begin a big file. */
const UPLOAD_LIFE = 30 * 60_000
const OPEN_LIFE = 5 * 60_000
const opens = (type: string) => type === 'application/pdf' || type === 'image/heic' || isPicture(type)

// Vercel Blob

/** Blob names a download after its path and takes no other name, so the path carries the ending. Without it a phone cannot open a sheet or a plan. */
const ENDINGS = Object.keys(ALLOWED)
const path = (key: string, type: string) => `${key}.${ENDINGS.find((e) => ALLOWED[e] === type)}`

/** The version of the address that the installed @vercel/blob speaks. server/files.check.ts compares both. */
const BLOB_VERSION = '13'

type Env = Record<string, string | undefined>
function blobAccount(env: Env) {
  const { BLOB_READ_WRITE_TOKEN: token, BLOB_STORE_ID: storeId } = env
  const who = env.VERCEL && storeId ? { storeId } : token ? { token } : null
  // Without a limit the library keeps trying for minutes.
  return who && ((seconds = 10) => ({ ...who, abortSignal: AbortSignal.timeout(seconds * 1000) }))
}
const allOf = async (found: Awaited<ReturnType<typeof get>>) => (found?.stream ? Buffer.from(await new Response(found.stream).arrayBuffer()) : null)

/**
 * A private Vercel Blob store. Null when none is connected.
 * On Vercel, BLOB_STORE_ID is enough: the library adds the project's own short-lived identity. Anywhere else it needs BLOB_READ_WRITE_TOKEN.
 */
export function blobStorage(env: Env): Storage | null {
  const now = blobAccount(env)
  if (!now) return null
  return {
    async uploadUrl(key, type, size) {
      const limits = { pathname: path(key, type), allowedContentTypes: [type], maximumSizeInBytes: size }
      const signed = await issueSignedToken({ ...now(), ...limits, operations: ['put'], validUntil: Date.now() + UPLOAD_LIFE })
      const { presignedUrl } = await presignUrl(signed, { ...limits, operation: 'put', access: 'private', allowOverwrite: false, addRandomSuffix: false })
      // The same words that the library's own browser upload sends.
      return { url: presignedUrl, method: 'PUT', headers: { 'content-type': type, 'x-content-type': type, 'x-vercel-blob-access': 'private', 'x-vercel-blob-store-id': parseStoreIdFromDelegationToken(signed.delegationToken), 'x-api-version': BLOB_VERSION } }
    },
    async downloadUrl(key, _name, type) {
      const pathname = path(key, type)
      const signed = await issueSignedToken({ ...now(), pathname, operations: ['get'], validUntil: Date.now() + OPEN_LIFE })
      const { presignedUrl } = await presignUrl(signed, { operation: 'get', pathname, access: 'private' })
      return opens(type) ? presignedUrl : getDownloadUrl(presignedUrl)
    },
    async exists(key, type) {
      try { return (await head(path(key, type), now())).size } catch (error) {
        if (error instanceof BlobNotFoundError) return null
        throw error
      }
    },
    // Only the key is known by then. Blob ignores the paths that are not there.
    remove: (key) => del(ENDINGS.map((e) => `${key}.${e}`), now()),
    // The library tries again by itself, so its second try may find the first one there.
    write: async (key, type, data) => void (await put(path(key, type), data, { ...now(25), access: 'private', contentType: type, addRandomSuffix: false, allowOverwrite: true })),
    read: async (key, type) => allOf(await get(path(key, type), { ...now(), access: 'private' })),
  }
}

/** In the same store, apart from the companies. */
export function blobCopies(env: Env): Copies | null {
  const now = blobAccount(env)
  return now && {
    async list() {
      const all: { name: string; size: number }[] = []
      for (let cursor: string | undefined, more = true; more;) {
        const page = await list({ ...now(), prefix: 'copies/', cursor })
        all.push(...page.blobs.map((b) => ({ name: b.pathname, size: b.size })))
        cursor = page.cursor
        more = page.hasMore
      }
      return all
    },
    write: async (name, data) => void (await put(name, data, { ...now(60), access: 'private', contentType: 'application/gzip', addRandomSuffix: false, allowOverwrite: true })),
    read: async (name) => allOf(await get(name, { ...now(60), access: 'private', useCache: false })),
    remove: (names) => del(names, now()),
  }
}

// A folder on this computer, for npm run dev and the tests

/** The name of a file for a header. Accents travel in filename*, and nothing in a name can start another header. */
export function disposition(name: string, type: string) {
  const plain = name.replace(/[^\x20-\x7e]|["\\%]/g, '_')
  const full = encodeURIComponent(name.replace(/\p{Cc}|\p{Cs}/gu, '_')).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
  return `${opens(type) ? 'inline' : 'attachment'}; filename="${plain}"; filename*=UTF-8''${full}`
}

/** Keeps the same promises as the live store. `open` answers its addresses, which begin with `address`. */
export function diskStorage(folder: string, address: string, secret: string, clock = Date.now): Storage & { open: (request: Request) => Promise<Response> } {
  mkdirSync(folder, { recursive: true })
  const file = (key: string) => join(folder, encodeURIComponent(key))
  const sign = (words: URLSearchParams) => createHmac('sha256', secret).update(words.toString()).digest('hex')
  const signed = (words: Record<string, string>, life: number) => {
    const all = new URLSearchParams({ ...words, until: String(clock() + life) })
    return `${address}?${all}&sign=${sign(all)}`
  }
  const no = (status: number) => new Response(null, { status })
  return {
    uploadUrl: async (key, type, size) => ({ url: signed({ can: 'PUT', key, type, size: String(size) }, UPLOAD_LIFE), method: 'PUT', headers: { 'content-type': type } }),
    downloadUrl: async (key, name, type) => signed({ can: 'GET', key, type, name }, OPEN_LIFE),
    exists: (key) => stat(file(key)).then((s) => s.size, () => null),
    remove: (key) => rm(file(key), { force: true }),
    write: (key, _type, data) => writeFile(file(key), data),
    read: (key) => readFile(file(key)).catch(() => null),
    async open(request) {
      const words = new URL(request.url).searchParams
      const given = Buffer.from(words.get('sign') ?? '')
      words.delete('sign')
      const right = Buffer.from(sign(words))
      const { can, key, type, size, name, until } = Object.fromEntries(words) as Record<string, string>
      if (given.length !== right.length || !timingSafeEqual(given, right) || can !== request.method || Number(until) < clock()) return no(403)
      if (can === 'PUT') {
        const data = Buffer.from(await request.arrayBuffer())
        if (request.headers.get('content-type') !== type) return no(415)
        if (data.length > Number(size)) return no(413)
        // "wx" refuses a file that is already there.
        return writeFile(file(key), data, { flag: 'wx' }).then(() => no(200), () => no(409))
      }
      const data = await readFile(file(key)).catch(() => null)
      return data ? new Response(data, { headers: { 'content-type': type, 'content-disposition': disposition(name, type), 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' } }) : no(404)
    },
  }
}
