import { describe, expect, it, vi } from 'vitest'
import { inOrder, untilNextDay } from './answers.ts'
import { dayOf } from './domain/time.ts'
import type { Zone } from './domain/types.ts'

type Answer = { ticks: string } | 'offline' | 'signed-out'
/** A server that saves a tick when it is told to, and answers later, when `answer` says so. */
function phone() {
  const seen: Answer[] = [], waiting: ((a: Answer) => void)[] = [], ends: string[] = []
  const ask = () => new Promise<Answer>((done) => waiting.push(done))
  const order = inOrder<{ ticks: string }, 'offline' | 'signed-out'>(ask as never, (a) => void seen.push(a as Answer))
  const tick = (name: string) => void order.change(ask as never).then((a) => ends.push(typeof a === 'string' ? `${name} ${a}` : name))
  const answer = async (n: number, a: Answer) => { waiting[n](a); await new Promise((r) => setTimeout(r)) }
  return { order, seen, ends, tick, answer, asked: () => waiting.length, now: () => seen.at(-1) }
}

describe('two changes at once', () => {
  it('each one ends only when the screen has it', async () => {
    const p = phone()
    p.tick('one'); p.tick('two')
    await p.answer(0, { ticks: '1' })
    expect([p.now(), p.ends]).toEqual([{ ticks: '1' }, ['one']])
    // Nobody knows if the server saw the first one before it answered the second, so it asks.
    await p.answer(1, { ticks: '12' })
    expect(p.ends).toEqual(['one'])
    await p.answer(2, { ticks: '12' })
    expect([p.now(), p.ends]).toEqual([{ ticks: '12' }, ['one', 'two']])
  })
  it('an answer that comes late does not take the newer one away, and its button waits for the reading', async () => {
    const p = phone()
    p.tick('one'); p.tick('two')
    await p.answer(1, { ticks: '12' })
    await p.answer(0, { ticks: '1' })
    expect([p.now(), p.ends]).toEqual([{ ticks: '12' }, ['two']])
    await p.answer(2, { ticks: '12' })
    expect(p.ends).toEqual(['two', 'one'])
  })
  it('one that lost its answer ends when a reading says how it is', async () => {
    const p = phone()
    p.tick('one'); p.tick('two')
    await p.answer(0, 'offline')
    expect([p.ends, p.asked()]).toEqual([[], 3])
    await p.answer(1, { ticks: '2' })
    // The reading left before the second one was saved, so another one is asked.
    await p.answer(2, { ticks: '1' })
    expect(p.seen).toEqual([])
    await p.answer(3, { ticks: '12' })
    expect([p.now(), p.ends]).toEqual([{ ticks: '12' }, ['two', 'one offline']])
  })
  it('one that was refused ends at once, and one that was lost does not wait long for a reading', async () => {
    const p = phone()
    p.tick('one'); p.tick('two')
    await p.answer(0, 'signed-out')
    expect(p.ends).toEqual(['one signed-out'])
    await p.answer(1, 'offline')
    expect(p.ends).toHaveLength(1)
    vi.useFakeTimers()
    try {
      p.tick('three')
      void p.answer(3, 'offline')
      await vi.advanceTimersByTimeAsync(2900)
      expect(p.ends).not.toContain('three offline')
      await vi.advanceTimersByTimeAsync(200)
      expect(p.ends).toContain('three offline')
    } finally { vi.useRealTimers() }
  })
  it('without a connection for the reading, the button ends and the last answer shows', async () => {
    const p = phone()
    p.tick('one'); p.tick('two')
    await p.answer(0, { ticks: '1' })
    await p.answer(1, { ticks: '12' })
    await p.answer(2, 'offline')
    expect([p.now(), p.ends]).toEqual([{ ticks: '12' }, ['one', 'two']])
  })
  it('a change that takes long, such as a photo, holds nobody else', async () => {
    const p = phone()
    p.tick('tick'); p.tick('photo')
    await p.answer(0, { ticks: '1' })
    expect(p.ends).toEqual(['tick'])
  })
  it('after another company was opened, what was on its way shows nothing and still ends', async () => {
    const p = phone()
    p.tick('one'); p.tick('two')
    await p.answer(0, { ticks: '1' })
    await p.answer(1, { ticks: '12' })
    p.order.restart()
    void p.order.refresh()
    await p.answer(2, { ticks: 'old company' })
    await p.answer(3, { ticks: 'new company' })
    expect([p.seen.slice(1), p.ends]).toEqual([[{ ticks: 'new company' }], ['one', 'two']])
  })
})
describe('readings', () => {
  it('an old one never takes the place of a newer one or of a change, and does not sign anybody out', async () => {
    const p = phone()
    void p.order.refresh(); void p.order.refresh()
    await p.answer(1, { ticks: 'new' })
    await p.answer(0, 'signed-out')
    expect(p.seen).toEqual([{ ticks: 'new' }])
    void p.order.refresh(); p.tick('one')
    await p.answer(3, { ticks: 'new 1' })
    await p.answer(2, { ticks: 'new' })
    expect(p.now()).toEqual({ ticks: 'new 1' })
  })
})
it('the day of the company changes at its own midnight, also on the days of 23 and 25 hours', () => {
  const cases: [string, Zone, number][] = [
    ['2026-06-15T16:00:00Z', 'America/Chicago', 13], ['2026-06-15T16:00:00Z', 'Pacific/Honolulu', 18],
    // From midnight to midnight when the clock goes forward and back.
    ['2027-03-14T06:00:00Z', 'America/Chicago', 23], ['2027-11-07T05:00:00Z', 'America/Chicago', 25], ['2027-03-14T07:00:00Z', 'America/Phoenix', 24],
  ]
  for (const [at, zone, hours] of cases) {
    const now = Date.parse(at), next = now + untilNextDay(now, zone)
    expect([zone, (next - now) / 3600_000]).toEqual([zone, hours])
    expect(dayOf(next, zone) > dayOf(next - 1, zone)).toBe(true)
  }
})
