import { describe, expect, it } from 'vitest'
import { readAction } from '../../server/input'
import { BATCH, filled, reader } from './read'

/** A page where time passes by hand. `look` says what is on the screen for so many milliseconds. */
function page(answer: (ids: string[]) => boolean | Promise<boolean> = () => true) {
  const sent: string[][] = []
  let now = 0
  const read = reader(async (ids) => { sent.push(ids); return answer(ids) })
  const look = async (ms: number, ...ids: string[]) => { for (const end = now + ms; now < end;) { now += 250; read.look(now, ids); await null; await null; await null } }
  return { sent, look, read, sleep: (ms: number) => { now += ms } }
}

describe('a comment is read', () => {
  it('after a whole second on the screen, and not before', async () => {
    const { sent, look } = page()
    await look(1000, 'a')
    expect(sent).toEqual([])
    await look(250, 'a')
    expect(sent).toEqual([['a']])
    await look(5000, 'a')
    expect(sent).toHaveLength(1)
  })
  it('only when that second is in one piece', async () => {
    const { sent, look } = page()
    for (let i = 0; i < 5; i++) { await look(750, 'a'); await look(250) }
    expect(sent).toEqual([])
  })
  it('without the time of a page that slept', async () => {
    const { sent, look, sleep } = page()
    await look(250, 'a')
    sleep(60_000)
    await look(500, 'a')
    expect(sent).toEqual([])
  })
  it('together with the others that were there, and without one that just came', async () => {
    const { sent, look } = page()
    await look(500, 'a', 'b')
    await look(750, 'a', 'b', 'late')
    expect(sent).toEqual([['a', 'b']])
    await look(2000, 'late')
    expect(sent).toEqual([['a', 'b'], ['late']])
  })
})
describe('what is sent', () => {
  it('is a few requests for somebody who goes down a long list', async () => {
    const { sent, look } = page(), all = Array.from({ length: 60 }, (_, i) => `c${i}`)
    for (let i = 0; i < 60; i++) await look(250, ...all.slice(i, i + 6))
    await look(2500)
    expect(sent.length).toBeLessThanOrEqual(8)
    expect(sent.flat().sort()).toEqual(all.slice(0, 60).filter((id) => sent.flat().includes(id)).sort())
    expect(new Set(sent.flat()).size).toBe(sent.flat().length)
    expect(sent.flat().length).toBeGreaterThan(50)
  })
  it('never waits behind when the page goes away', async () => {
    const { sent, look, read } = page()
    await look(1250, 'a')
    await look(1250, 'b')
    expect(sent).toEqual([['a']])
    read.end()
    expect(sent).toEqual([['a'], ['b']])
  })
  it('is one request at a time, each of a size that the server takes', async () => {
    let answer = (_: boolean) => {}
    const { sent, look } = page(() => new Promise((done) => { answer = done })), all = Array.from({ length: BATCH + 9 }, (_, i) => `c${i}`)
    await look(9000, ...all)
    expect(sent.map((s) => s.length)).toEqual([BATCH])
    expect(() => readAction({ do: 'seeComments', id: 'j', notes: sent[0] })).not.toThrow()
    answer(true)
    await look(500, ...all)
    expect(sent.map((s) => s.length)).toEqual([BATCH, 9])
  })
  it('is sent again after a failure only when somebody comes back to it', async () => {
    const { sent, look } = page(() => false)
    await look(20_000, 'a')
    expect(sent).toHaveLength(1)
    await look(250)
    await look(2500, 'a')
    expect(sent).toHaveLength(2)
  })
})
describe('on the screen', () => {
  it('is most of a comment, or a comment on most of the screen', () => {
    const screen = { top: 100, bottom: 700 }
    // Whole, half behind the bar, more than half, and out of it.
    expect([[200, 260], [70, 130], [80, 140], [720, 780]].map(([top, bottom]) => filled({ top, bottom }, screen))).toEqual([true, false, true, false])
    // Taller than the screen: at its start, in its middle, at its end, and only its first lines.
    expect([[150, 4000], [-2000, 1856], [-3300, 500], [500, 4356]].map(([top, bottom]) => filled({ top, bottom }, screen))).toEqual([true, true, true, false])
    // The keyboard of a phone leaves no screen.
    expect(filled({ top: 200, bottom: 260 }, { top: 300, bottom: 250 })).toBe(false)
  })
})
