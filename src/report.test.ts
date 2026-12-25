import { describe, expect, it } from 'vitest'
import { act } from './domain/actions.ts'
import { seed } from './domain/seed.ts'
import type { State } from './domain/types.ts'
import { viewFor } from './domain/view.ts'
import type { Failure } from './labels.ts'
import { isSaved, sendPhotos, sendWords, type Report, type Tries } from './report.ts'

const today = '2026-12-24', now = { today, at: `${today}T18:00:00.000Z` }
const picture = new Blob(['x'])
const words: Report = { do: 'reportVisit', id: 'v3', job: 'o1', day: today, people: ['marta'], report: 'Grout done', tasks: ['o1-t3'], finished: false, photos: ['f1', 'f2', 'f3'] }

/** The real rules, and a phone that hears each answer as `plan` says: 'lost' saves it and loses the answer, 'cut' never arrives. */
function phone(who = 'marta', state: State = seed(today)) {
  const box = { state, plan: [] as ('lost' | 'cut' | Failure | null)[], asked: 0, sent: [] as string[] }
  let seen = viewFor(state, state.people.find((p) => p.id === who)!)
  const person = () => box.state.people.find((p) => p.id === who)!
  const run = (save: () => Failure | null): Failure | null => {
    const how = box.plan.shift() ?? null
    if (how === 'cut') return 'offline'
    if (how && how !== 'lost') return how
    const failure = save()
    if (how === 'lost') return 'offline'
    seen = viewFor(box.state, person())
    return failure
  }
  return Object.assign(box, {
    latest: () => seen,
    send: async (action: Parameters<typeof act>[2]) => { box.asked++; return run(() => { const r = act(box.state, person(), action, now); if (r.ok) box.state = r.state; return r.ok ? null : r.problem }) },
    addPhoto: async (visit: string, id: string) => { box.sent.push(id); return run(() => { box.state = { ...box.state, photos: [...box.state.photos.filter((p) => p.id !== id), { id, visit }] }; return null }) },
    visit: (id = 'v3') => box.state.visits.find((v) => v.id === id)!,
    lines: () => box.state.notes.filter((n) => n.data?.code === 'visit' && n.data.visit === 'v3').length,
  })
}
const fresh = (): Tries => ({ known: [], sent: null })
const files = ['f1', 'f2', 'f3'].map((id) => ({ id, picture }))

describe('a report from an open form', () => {
  it('is saved once when its answer gets lost', async () => {
    const p = phone(), tries = fresh()
    p.plan = ['lost']
    expect(await sendWords(p, words, true, tries)).toBe('offline')
    expect(await sendWords(p, words, true, tries)).toBeNull()
    expect([p.visit().report, p.lines(), p.asked]).toEqual(['Grout done', 1, 2])
    expect(isSaved(p.latest(), words)).toBe(true)
  })
  it('keeps what somebody changed after a lost answer, in words, tasks and photos', async () => {
    for (const how of ['lost', 'cut'] as const) {
      const p = phone(), tries = fresh(), next = { ...words, report: 'Grout done, and sealed', finished: true, tasks: ['o1-t3'], photos: ['f1', 'f4'] }
      p.plan = [how]
      await sendWords(p, words, true, tries)
      expect(await sendWords(p, next, true, tries)).toBeNull()
      expect([p.visit().report, p.lines(), p.visit().coming.includes('f4'), p.state.orders.find((o) => o.id === 'o1')!.stage]).toEqual([next.report, 1, true, 'review'])
      expect(isSaved(p.latest(), next)).toBe(true)
    }
  })
  it('keeps the last words after two lost answers', async () => {
    const p = phone(), tries = fresh(), second = { ...words, report: 'Second' }, third = { ...words, report: 'Third' }
    p.plan = ['lost', null, 'lost']
    await sendWords(p, words, true, tries)
    expect(await sendWords(p, second, true, tries)).toBe('offline')
    expect(await sendWords(p, third, true, tries)).toBeNull()
    expect([p.visit().report, p.lines()]).toEqual(['Third', 1])
  })
  it('never writes over what an owner corrected since then', async () => {
    const p = phone(), tries = fresh(), elena = p.state.people.find((x) => x.id === 'elena')!
    p.plan = ['lost']
    await sendWords(p, words, true, tries)
    const fixed = act(p.state, elena, { ...words, report: 'Fixed by Elena', from: 'Grout done' }, now)
    p.state = fixed.ok ? fixed.state : p.state
    expect(await sendWords(p, words, true, tries)).toBeNull()
    expect(p.visit().report).toBe('Fixed by Elena')
    expect(await sendWords(p, { ...words, report: 'Mine again' }, true, tries)).toBe('changed')
    expect(p.visit().report).toBe('Fixed by Elena')
  })
  it('says so when somebody else reported the visit first', async () => {
    const s = seed(today), ivan = s.people.find((x) => x.id === 'ivan')!, his = act(s, ivan, { ...words, people: ['ivan'], report: 'His', from: null }, now)
    const p = phone('marta', his.ok ? his.state : s)
    expect(await sendWords(p, words, true, fresh())).toBe('changed')
    expect(p.visit().report).toBe('His')
    expect(await sendWords(p, { ...words, id: 'own' }, true, fresh())).toBeNull()
    expect([p.visit().report, p.visit('own').report]).toEqual(['His', 'Grout done'])
  })
  it('corrects a report after a lost answer, also with other words', async () => {
    const p = phone(), tries: Tries = { known: ['Took it apart'], sent: null }
    p.state = { ...p.state, visits: p.state.visits.map((v) => (v.id === 'v3' ? { ...v, report: 'Took it apart', by: 'marta' } : v)) }
    p.plan = ['lost']
    expect(await sendWords(p, words, false, tries)).toBe('offline')
    expect(await sendWords(p, { ...words, report: 'Other words' }, false, tries)).toBeNull()
    expect(p.visit().report).toBe('Other words')
  })
})

describe('the photos of a report', () => {
  it('sends the others when one is refused, and then only that one', async () => {
    const p = phone()
    await sendWords(p, words, true, fresh())
    p.plan = [null, 'photo', null]
    const told: string[] = []
    expect(await sendPhotos(p, 'v3', files, (id, how) => told.push(`${id} ${how}`))).toBe('photo')
    expect(told).toEqual(['f1 going', 'f1 there', 'f2 going', 'f2 failed', 'f3 going', 'f3 there'])
    expect(p.latest().photos.filter((x) => x.visit === 'v3').map((x) => x.id)).toEqual(['f1', 'f3'])
    expect(await sendPhotos(p, 'v3', files)).toBeNull()
    expect(p.sent).toEqual(['f1', 'f2', 'f3', 'f2'])
    expect(p.state.photos.filter((x) => x.visit === 'v3')).toHaveLength(3)
  })
  it('stops after two in a row, and at once without room', async () => {
    const p = phone()
    p.plan = ['photo', 'photo', null]
    expect(await sendPhotos(p, 'v3', files)).toBe('photo')
    p.plan = ['noRoom']
    expect(await sendPhotos(p, 'v3', files)).toBe('noRoom')
    expect(p.sent).toEqual(['f1', 'f2', 'f1'])
  })
})
