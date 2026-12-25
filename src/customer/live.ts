import type { PaperReply, PaperStore } from '../domain/paper'

/** One paper of the server, by the key of its link. The key travels in a header, so no address and no log has it. */
async function call(key: string, init?: RequestInit): Promise<PaperReply> {
  const r = await fetch('/api/paper', { credentials: 'omit', signal: AbortSignal.timeout(15_000), ...init, headers: { 'x-paper-key': key, ...(init?.body ? { 'content-type': 'application/json' } : {}) } }).catch(() => null)
  if (r?.ok) return r.json()
  throw new Error(r?.status === 404 ? 'link' : r?.status === 429 ? 'slow' : 'offline')
}
export const live: PaperStore = { read: (key) => call(key), ask: (key, request) => call(key, { method: 'POST', body: JSON.stringify(request) }) }
