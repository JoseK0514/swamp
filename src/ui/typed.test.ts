import { beforeEach, expect, it } from 'vitest'
import { belongTo, dropKept, hasKept, readKept, writeKept } from './typed'

const box = new Map<string, string>()
globalThis.sessionStorage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) } as unknown as Storage
const word = { form: '', title: '', label: 'Report', nth: 0, was: '', now: 'Six tiles are in', text: true }
beforeEach(() => { box.clear(); belongTo('main marta'); writeKept({ at: 'job-o1', opener: null, photos: 0, words: [word] }) })

it('what somebody wrote waits for the same person in the same company', () => {
  belongTo('main marta')
  expect(readKept()).toMatchObject({ who: 'main marta', at: 'job-o1', words: [word] })
})
it('nobody else gets it, and it is erased as soon as somebody else comes', () => {
  for (const who of ['main ivan', 'other marta']) {
    belongTo('main marta')
    writeKept({ at: 'job-o1', opener: null, photos: 0, words: [word] })
    belongTo(who)
    expect([readKept(), hasKept(), box.size]).toEqual([null, false, 0])
  }
})
it('signing out leaves nothing', () => {
  dropKept()
  expect(box.size).toBe(0)
})
