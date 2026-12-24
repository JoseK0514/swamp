import { useSyncExternalStore } from 'react'
import type { Failure } from './labels'

// Files on their way. They live outside the pages, so leaving a job does not lose one, or its reason when it fails.

export interface Upload { id: string; company: string; me: string; job: string; file: File; part: number; failure: Failure | null; stop: () => void }
type Send = (onProgress: (part: number) => void) => { done: Promise<Failure | null>; stop: () => void }

let all: Upload[] = []
const heard = new Set<() => void>()
const set = (next: Upload[]) => { all = next; for (const tell of heard) tell() }
const change = (id: string, to: Partial<Upload>) => set(all.map((u) => (u.id === id ? { ...u, ...to } : u)))
export const dropUpload = (id: string) => set(all.filter((u) => u.id !== id))

/** Starts it, or tries again with the same id. The answer is why it failed, and null when it arrived or somebody stopped it. */
export async function upload(what: Pick<Upload, 'id' | 'company' | 'me' | 'job' | 'file'>, send: Send): Promise<Failure | null> {
  const { done, stop } = send((part) => change(what.id, { part }))
  set([...all.filter((u) => u.id !== what.id), { ...what, part: 0, failure: null, stop }])
  const failure = await done.catch(() => 'offline' as const)
  if (failure && failure !== 'stopped') { change(what.id, { failure }); return failure }
  dropUpload(what.id)
  return null
}

const hear = (tell: () => void) => { heard.add(tell); return () => { heard.delete(tell) } }
export const uploadsNow = () => all
export const useUploads = () => useSyncExternalStore(hear, uploadsNow)
