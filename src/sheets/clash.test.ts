import { describe, expect, it } from 'vitest'
import { seed } from '../domain/seed.ts'
import { addDays, dayOf } from '../domain/time.ts'
import type { State } from '../domain/types.ts'
import { viewFor } from '../domain/view.ts'
import { clashesWith } from './clash.ts'

// Thursday. In the example Iván goes to the office park (o4) today at 10:00, and Marta and Noel to the café (o3) on Saturday at 7:00.
const today = '2026-12-24', s = seed(today)
const as = (state: State, id: string) => viewFor(state, state.people.find((p) => p.id === id)!)
const view = as(s, 'elena')
const draft = { id: 'new', job: 'o5', day: today, time: '10:00', people: ['ivan'] }

describe('who is already somewhere else', () => {
  it('names the person and the other job, for an owner and a manager', () => {
    for (const who of ['elena', 'dana']) {
      const [c, more] = clashesWith(as(s, who), { ...draft, people: ['ivan', 'marta'] }, today)
      expect([c.people, c.jobs.filter((j) => j !== 'o5'), more]).toEqual([['ivan'], ['o4'], undefined])
    }
  })
  it('needs the same time, another customer and an active person', () => {
    const left = { ...s, people: s.people.map((p) => (p.id === 'ivan' ? { ...p, active: false } : p)) }
    expect(clashesWith(view, { ...draft, time: '10:30' }, today)).toEqual([])
    expect(clashesWith(view, { ...draft, time: '' }, today)).toEqual([])
    expect(clashesWith(view, { ...draft, day: '' }, today)).toEqual([])
    expect(clashesWith(view, { ...draft, job: 'o11' }, today)).toEqual([])
    expect(clashesWith(as(left, 'elena'), draft, today)).toEqual([])
  })
  it('never compares a visit with what it was', () => {
    expect(clashesWith(view, { id: 'v6', job: 'o4', day: today, time: '10:00', people: ['ivan'] }, today)).toEqual([])
  })
  it('counts a job that is not saved yet, but not at the same customer', () => {
    expect(clashesWith(view, { ...draft, job: 'fresh' }, today, 'faro')).toHaveLength(1)
    expect(clashesWith(view, { ...draft, job: 'fresh' }, today, 'colmena')).toEqual([])
  })
  it('works on a weekend, and weeks from now, where Today does not look yet', () => {
    const later = addDays(today, 30), far = { ...s, visits: [...s.visits, { ...s.visits.find((v) => v.id === 'v6')!, id: 'far', day: later }] }
    expect(clashesWith(view, { ...draft, day: '2026-12-26', time: '07:00', people: ['marta'] }, today).map((c) => c.people)).toEqual([['marta']])
    expect(clashesWith(as(far, 'elena'), { ...draft, day: later }, today)).toHaveLength(1)
  })
  it('warns about the night before and the morning after', () => {
    // Iván goes there at 1:00 tomorrow, and this one lasts from 23:00 until 2:00.
    const before = { ...draft, day: '2026-12-24', time: '23:00', minutes: 180 }
    const next = { ...s, visits: s.visits.map((v) => (v.id === 'v6' ? { ...v, day: '2026-12-25', time: '01:00', minutes: 60 } : v)) }
    expect(clashesWith(as(next, 'elena'), before, today).map((c) => c.days)).toEqual([['2026-12-24', '2026-12-25']])
  })
  it('uses the day of each company at the same instant', () => {
    const at = Date.parse('2026-12-25T05:30:00Z'), east = dayOf(at, 'America/New_York'), west = dayOf(at, 'America/Phoenix')
    expect([east, west]).toEqual(['2026-12-25', '2026-12-24'])
    // In New York that visit was yesterday, so there is nothing left to warn about.
    expect([clashesWith(view, draft, east).length, clashesWith(view, draft, west).length]).toEqual([0, 1])
  })
  it('knows who goes in a company of one, and is quiet without jobs', () => {
    const one = { ...s, people: s.people.map((p) => ({ ...p, active: p.id === 'elena' })), visits: s.visits.map((v) => (v.id === 'v6' ? { ...v, people: ['elena'] } : v)) }
    expect(clashesWith(as(one, 'elena'), { ...draft, people: [] }, today).map((c) => c.people)).toEqual([['elena']])
    expect(clashesWith(as({ ...s, orders: [], tasks: [], visits: [], notes: [], files: [] }, 'elena'), { ...draft, job: 'fresh' }, today, 'faro')).toEqual([])
  })
})
