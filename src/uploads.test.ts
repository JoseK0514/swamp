import { expect, it } from 'vitest'
import type { Failure } from './labels'
import { dropUpload, upload, uploadsNow } from './uploads'

const what = { id: 'f1', company: 'main', me: 'elena', job: 'o1', file: new File(['x'], 'plan.pdf') }

it('keeps a file that failed, with its reason, until it arrives or somebody drops it', async () => {
  let end: (failure: Failure | null) => void = () => {}
  const send = (onProgress: (part: number) => void) => { onProgress(0.5); return { done: new Promise<Failure | null>((r) => { end = r }), stop: () => end('stopped') } }
  const first = upload(what, send)
  expect(uploadsNow()).toMatchObject([{ id: 'f1', failure: null }])
  end('offline')
  expect(await first).toBe('offline')
  expect(uploadsNow()).toMatchObject([{ id: 'f1', failure: 'offline' }])

  const second = upload(what, send)
  expect(uploadsNow()).toMatchObject([{ id: 'f1', failure: null }])
  end(null)
  expect(await second).toBeNull()
  expect(uploadsNow()).toEqual([])

  const third = upload(what, send)
  uploadsNow()[0].stop()
  expect(await third).toBeNull()
  expect(uploadsNow()).toEqual([])

  const fourth = upload(what, send)
  end('full')
  await fourth
  dropUpload('f1')
  expect(uploadsNow()).toEqual([])
})
