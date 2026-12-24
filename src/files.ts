import type { Reply } from '../server/api'
import type { Started } from '../server/files'
import { MAX_FILE, privateByDefault, typeOf } from './domain/files'
import type { Folder, Problem } from './domain/types'

// Sends a file from this phone. Our server gives the address, the file goes straight to the storage, and then the server checks that it arrived.

/** Besides the problems of the rules. notSent: it did not arrive whole. noStorage: this site cannot keep files. stopped: the person stopped it. */
export type FileFailure = Problem | 'offline' | 'signed-out' | 'notSent' | 'noStorage' | 'stopped'
export interface Sending {
  /** The new view, or why it was not saved. Sending it again with the same id is safe. */
  done: Promise<Reply | FileFailure>
  stop: () => void
}
export interface SendOptions {
  id: string
  job: string | null
  folder: Folder
  /** Without it, what the folder says. */
  private?: boolean
  company?: string
  /** From 0 to 1. */
  onProgress?: (part: number) => void
}

const address = (query: Record<string, string | undefined>) => `/api/file?${new URLSearchParams(Object.entries(query).filter((q): q is [string, string] => q[1] !== undefined))}`
/** For a link that opens in another tab. A pdf or a picture shows there. Anything else downloads. */
export const fileUrl = (id: string, company?: string) => address({ id, company })

/** No bytes in this time means that the connection is gone. */
const QUIET = 45_000

async function ask<T>(method: string, url: string, company: string | undefined, body: unknown, stop?: AbortSignal): Promise<T | FileFailure> {
  const limit = new AbortController()
  const end = () => limit.abort()
  const timer = setTimeout(end, 30_000)
  stop?.addEventListener('abort', end)
  try {
    if (stop?.aborted) return 'stopped'
    const r = await fetch(url, { method, signal: limit.signal, headers: { ...(company && { 'x-company': company }), ...(body !== undefined && { 'content-type': 'application/json' }) }, ...(body !== undefined && { body: JSON.stringify(body) }) })
    if (r.ok) return (await r.json()) as T
    return r.status === 401 ? 'signed-out' : r.status === 409 ? 'notSent' : r.status === 503 ? 'noStorage' : 'offline'
  } catch { return stop?.aborted ? 'stopped' : 'offline' } finally {
    clearTimeout(timer)
    stop?.removeEventListener('abort', end)
  }
}

/** False when this site has no storage yet. Null when nobody answers. */
export async function canStore(company?: string): Promise<boolean | null> {
  const r = await ask<{ on: boolean }>('GET', '/api/file', company, undefined)
  return typeof r === 'string' ? null : r.on
}

/** fetch() cannot tell how much was sent. The answer is false when the connection was lost. */
const put = ({ url, method, headers }: NonNullable<Started['upload']>, file: Blob, stop: AbortSignal, onProgress: (part: number) => void) =>
  new Promise<boolean>((done) => {
    const r = new XMLHttpRequest()
    let timer = setTimeout(() => r.abort(), QUIET)
    const end = () => r.abort()
    stop.addEventListener('abort', end)
    r.upload.onprogress = (e) => {
      clearTimeout(timer)
      timer = setTimeout(() => r.abort(), QUIET)
      if (e.lengthComputable) onProgress(e.loaded / e.total)
    }
    r.onloadend = () => {
      clearTimeout(timer)
      stop.removeEventListener('abort', end)
      done(r.status !== 0)
    }
    r.open(method, url)
    for (const [name, value] of Object.entries(headers)) r.setRequestHeader(name, value)
    r.send(file)
  })

/** What the server accepts as a name. Macs write an accent as two signs, and a very long name keeps its end. */
export function cleanName(name: string) {
  const clean = name.normalize('NFC').replace(/[/\\\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/gu, '-').trim()
  const end = clean.slice(clean.lastIndexOf('.'))
  return clean.length > 200 ? clean.slice(0, 200 - end.length) + end : clean
}

export function sendFile(file: globalThis.File, { id, job, folder, company, onProgress = () => {}, ...rest }: SendOptions): Sending {
  const stop = new AbortController()
  let over = false
  const name = cleanName(file.name)
  const url = fileUrl(id, company)

  async function send(): Promise<Reply | FileFailure> {
    const type = typeOf(name)
    if (!type) return 'fileType'
    if (!file.size || file.size > MAX_FILE) return 'fileSize'
    const started = await ask<Started>('POST', '/api/file', company, { id, job, folder, name, type, size: file.size, private: rest.private ?? privateByDefault(folder) }, stop.signal)
    if (typeof started === 'string') return started
    if (started.problem) return started.problem
    const sent = !started.upload || (await put(started.upload, file, stop.signal, onProgress))
    if (stop.signal.aborted) return 'stopped'
    // Asked even after a refusal: a file that arrived while the answer was lost cannot arrive twice.
    const reply = await ask<Reply>('PUT', url, company, undefined, stop.signal)
    if (reply === 'notSent' && !sent) return 'offline'
    if (typeof reply !== 'string') onProgress(1)
    return typeof reply === 'string' ? reply : reply.problem ?? reply
  }

  return {
    done: send().finally(() => { over = true }),
    stop() {
      if (over || stop.signal.aborted) return
      stop.abort()
      // Its place is free at once. Without an answer, the server forgets it in a day.
      void ask('POST', '/api/work', company, { do: 'removeFile', id })
    },
  }
}
