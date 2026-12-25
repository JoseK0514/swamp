import { describe, expect, it } from 'vitest'
import { wordsFor } from '../words.ts'
import { act, may, type Action } from './actions.ts'
import { clashes, clashesAhead, clashesOf, dueList, jobsOf, leftIn, lineOf, mayOpen, needsOf, nextStep, nextVisit, scheduleOf, shownOf, snagOf, startRows, todayOf } from './attention.ts'
import { asksWhy, checkDay, checkRange } from './due.ts'
import { examples, seed } from './seed.ts'
import { addDays, nowFor } from './time.ts'
import { DEFAULTS, type CrewOrder, type Day, type Estimate, type Invoice, type Lang, type Order, type Person, type State, type Task, type Visit, type Zone } from './types.ts'
import { viewFor } from './view.ts'
import { joining, lateBy } from './work.ts'

// The two lists of Today, their one reason, and the dates. Every case is small and made up. 2027-01-08 is a Friday.

const who = (id: string, role: Person['role'] = 'crew', active = true): Person => ({ id, name: id[0].toUpperCase() + id.slice(1), email: `${id}@example.com`, role, active })
const [ana, max, ben, eva] = [who('ana', 'owner'), who('max', 'manager'), who('ben'), who('eva')]
const job = (id: string, more: Partial<Order> = {}): Order => ({ id, number: '', place: 'p1', title: `Job ${id}`, about: '', issued: '2026-12-01', due: null, first: more.due ?? null, crew: ['ben'], quote: false, started: null, begun: null, stage: 'open', closed: null, hold: '', holdWhy: null, holdCheck: null, urgent: false, limit: null, note: '', settled: null, ...more })
const visit = (id: string, of: string, day: Day, more: Partial<Visit> = {}): Visit => ({ id, job: of, day, time: null, people: ['ben'], plan: '', report: null, by: null, was: {}, minutes: null, coming: [], ...more })
const task = (id: string, of: string | null, more: Partial<Task> = {}): Task => ({ id, job: of, position: 0, what: `Task ${id}`, done: null, doneBy: null, who: null, due: null, by: of ? null : 'ana', ...more })
/** The parts of an estimate and of an invoice that most cases leave alone. */
const NEW = { until: null, deposit: null, replaces: [], said: '', linkAt: null, unseen: false, paper: null }, BILL = { kind: 'work' as const, closed: null, paper: null }
const world = (more: Partial<State> = {}, zone: Zone = 'America/New_York'): State => ({
  settings: [{ id: 'main', ...DEFAULTS, company: 'Example Co.', zone }], people: [ana, max, ben, eva],
  places: ['p1', 'p2'].map((id) => ({ id, name: `Place ${id}`, town: '', state: '', zip: '', address: '', contact: '', phone: '', active: true, email: null, lang: 'en' })),
  orders: [], tasks: [], visits: [], photos: [], estimates: [], invoices: [], payments: [], refunds: [], links: [], notes: [], files: [], ...more,
})
const at = (day: Day, time = '17:00') => ({ today: day, at: `${day}T${time}:00.000Z` })
const run = (s: State, me: Person, day: Day, ...actions: Action[]) => actions.reduce((state, a) => {
  const r = act(state, me, a, at(day))
  if (!r.ok) throw new Error(`${a.do}: ${r.problem}`)
  return r.state
}, s)
const problem = (s: State, me: Person, day: Day, a: Action) => { const r = act(s, me, a, at(day)); return r.ok ? null : r.problem }
const get = (s: State, id: string) => s.orders.find((o) => o.id === id)!
/** The first list as somebody reads it. A star is red. */
const dates = (s: State, today: Day, lang: Lang = 'en', me = ana) => { const view = viewFor(s, me), w = wordsFor({ lang, view, today }); return dueList(view, today).lines.map((l) => { const line = w.dueLine(l); return (line.bad ? '*' : '') + w.sentence(line) }) }
const needs = (s: State, today: Day, lang: Lang = 'en', me = ana) => { const view = viewFor(s, me), w = wordsFor({ lang, view, today }); return needsOf(view, today).map((n) => { const line = w.needLine(n); return (line.bad ? '*' : '') + w.sentence(line) }) }
const both = (s: State, today: Day) => [dates(s, today)[0], dates(s, today, 'es')[0]]

const FRI = '2027-01-08', SAT = '2027-01-09', SUN = '2027-01-10', MON = '2027-01-11', TUE = '2027-01-12'

describe('a late job', () => {
  const s = world({ orders: [job('a', { due: FRI })], visits: [visit('v', 'a', FRI, { time: '18:30' })] })
  it('is not late on its own day, and one day late the next', () => {
    expect(both(s, FRI)).toEqual(['Due today. Visit today, 6:30 PM', expect.stringMatching(/^Para hoy\. Visita hoy, 6:30/)])
    const planned = { ...s, visits: [visit('v', 'a', TUE)] }
    expect(both(planned, SAT)).toEqual(['*1 day late. Next visit Jan 12', '*1 día de atraso. Próxima visita 12 ene'])
    expect(both(planned, MON)).toEqual(['*3 days late. Next visit Jan 12', '*3 días de atraso. Próxima visita 12 ene'])
    expect(both(planned, TUE)[0]).toBe('*4 days late. Visit today')
  })
  it('is not known for three days when the visit until then has no report, and late from the fourth', () => {
    for (const day of [SAT, SUN, MON]) {
      expect(both(s, day)).toEqual(['Was due Jan 8. That visit has no report', 'Era para el 8 ene. Falta el informe'])
      expect(dueList(viewFor(s, ana), day).late).toBe(0)
      // The cards say the same, also to the crew.
      for (const me of [ana, max, ben]) expect(lateBy(viewFor(s, me), get(s, 'a'), day)).toBe(0)
    }
    expect(both(s, TUE)).toEqual(['*4 days late. The Jan 8 visit has no report', '*4 días de atraso. Falta el informe del 8 ene'])
    expect([lateBy(viewFor(s, ben), get(s, 'a'), TUE), lateBy({ visits: [] }, get(s, 'a'), SAT)]).toEqual([4, 1])
    // A visit after the date says nothing about that day.
    expect(both({ ...s, visits: [visit('v', 'a', SAT)] }, SUN)[0]).toBe('*2 days late. The Jan 9 visit has no report')
  })
  it('stays late on hold, and leaves the list when it is ready to check, done, cancelled or has another date', () => {
    const late = world({ orders: [job('a', { due: FRI, holdWhy: 'material', holdCheck: '2027-01-20' })] })
    expect(both(late, MON)).toEqual(['*3 days late. On hold: material', '*3 días de atraso. En pausa: material'])
    for (const more of [{ stage: 'review' }, { stage: 'done', closed: MON }, { stage: 'cancelled', closed: MON }, { due: '2027-02-01' }] as Partial<Order>[]) expect(dates(world({ orders: [job('a', { due: FRI, ...more })] }), MON)).toEqual([])
  })
  it('is never a job that waits for its approval', () => expect(dates(world({ orders: [job('a', { due: FRI, quote: true })] }), MON)).toEqual([]))
  it('counts the days across the days when clocks change', () => {
    for (const [due, day] of [['2027-03-13', '2027-03-15'], ['2027-11-06', '2027-11-08']]) expect(dates(world({ orders: [job('a', { due, crew: [] })] }), day)).toEqual(['*2 days late. Unassigned'])
  })
})

describe('the one reason', () => {
  const due = '2027-01-12'
  const why = (o: Partial<Order>, more: Partial<State> = {}, today = FRI) => both(world({ orders: [job('a', { due, ...o })], ...more }), today)
  it('is the first one that is true', () => {
    const past = visit('old', 'a', '2027-01-06'), hold = { holdWhy: 'permit', holdCheck: MON } as const, done = [task('t', 'a', { done: '2027-01-06' })]
    expect(why({ ...hold, crew: [] }, { visits: [past], tasks: done })).toEqual(['Due Jan 12. The Jan 6 visit has no report', 'Para el 12 ene. Falta el informe del 6 ene'])
    expect(why({ ...hold, crew: [] }, { tasks: done })).toEqual(['Due Jan 12. On hold: permit or inspection', 'Para el 12 ene. En pausa: permiso o inspección'])
    expect(why({ ...hold, crew: [] }, {}, MON)).toEqual(['Due tomorrow. On hold, check today', 'Para mañana. En pausa, revisa hoy'])
    expect(why({ crew: [] }, { tasks: done })).toEqual(['Due Jan 12. Unassigned', 'Para el 12 ene. Sin asignar'])
    expect(why({}, { tasks: done })).toEqual(['Due Jan 12. All tasks done. Is the job finished?', 'Para el 12 ene. Tareas terminadas. ¿Damos el trabajo por terminado?'])
    expect(why({}, { tasks: [...done, task('u', 'a')] })).toEqual(['Due Jan 12. No visit planned', 'Para el 12 ene. Sin visita planeada'])
    expect(why({}, { visits: [visit('v', 'a', '2027-01-13')] })).toEqual(['Due Jan 12. Next visit Jan 13, too late', 'Para el 12 ene. Próxima visita 13 ene, muy tarde'])
    expect(why({}, { visits: [visit('v', 'a', MON)], tasks: [task('t', 'a', { who: 'ben', due: '2027-01-07' })] })).toEqual(['Due Jan 12. 1 task late: Task t, Ben', 'Para el 12 ene. 1 tarea atrasada: Task t, Ben'])
    expect(why({}, { visits: [visit('v', 'a', MON)], tasks: [task('t', 'a')] })).toEqual(['Due Jan 12. Visit Jan 11', 'Para el 12 ene. Visita 11 ene'])
  })
  it('says nothing about a late task while somebody is there today', () =>
    expect(why({}, { visits: [visit('v', 'a', FRI)], tasks: [task('t', 'a', { due: '2027-01-07' })] })[0]).toBe('Due Jan 12. Visit today'))
  it('does not count people who left, for the crew or for a visit', () => {
    const people = [ana, max, who('ben', 'crew', false), eva]
    expect(why({}, { people })[0]).toBe('Due Jan 12. Unassigned')
    expect(why({ crew: ['ben', 'eva'] }, { people, visits: [visit('v', 'a', MON)] })).toEqual(['Due Jan 12. Nobody is going on Jan 11', 'Para el 12 ene. Nadie va el 11 ene'])
    const s = world({ people, orders: [job('a', { crew: ['eva'] })], visits: [visit('v', 'a', MON), visit('w', 'a', TUE, { people: ['ben', 'eva'] })] })
    expect(nextVisit(s, 'a', FRI)!.id).toBe('w')
  })
  it('names the reason that somebody wrote when none of the six fits', () => {
    expect(why({ holdWhy: 'other', hold: 'Key at the office', holdCheck: MON })[0]).toBe('Due Jan 12. On hold: Key at the office')
    expect(why({ holdWhy: 'other', holdCheck: MON })[0]).toBe('Due Jan 12. On hold')
  })
})

describe('what comes in seven days', () => {
  it('goes from today to the same day of next week, with the weekend and the Monday after', () => {
    const s = world({ orders: ['2027-01-08', '2027-01-09', '2027-01-15', '2027-01-16'].map((due, i) => job(`a${i}`, { due, crew: [] })) })
    expect(dates(s, FRI)).toEqual(['Due today. Unassigned', 'Due tomorrow. Unassigned', 'Due Jan 15. Unassigned'])
    expect(dueList(viewFor(s, ana), FRI)).toMatchObject({ until: '2027-01-15', late: 0 })
  })
  it('puts the late ones first with the urgent on top, then what nobody knows, then by date with a problem first on its day', () => {
    const ok = (id: string, due: Day) => visit(`v${id}`, id, due)
    const s = world({
      orders: [job('fine', { due: SAT }), job('problem', { due: TUE, crew: [] }), job('unknown', { due: '2027-01-07' }), job('late', { due: '2027-01-02', crew: [] }), job('ready', { due: TUE }), job('urgent', { due: '2027-01-05', crew: [], urgent: true }), job('later', { due: '2027-01-14', urgent: true, crew: [] })],
      visits: [ok('fine', SAT), ok('ready', TUE), visit('x', 'unknown', '2027-01-07')],
    })
    expect(dueList(viewFor(s, ana), FRI).lines.map((l) => l.job)).toEqual(['urgent', 'late', 'unknown', 'fine', 'problem', 'ready', 'later'])
    expect(wordsFor({ lang: 'es', view: viewFor(s, ana), today: FRI }).dueTitle(dueList(viewFor(s, ana), FRI))).toEqual({ title: 'Fechas límite', until: 'Hasta el vie, 15 ene', late: '2 atrasados' })
  })
})

describe('tasks and to-dos with a date', () => {
  const late = [task('t', 'a', { who: 'ben', due: '2027-01-05' }), task('u', 'a', { due: '2027-01-06' })]
  it('is one line for each job without a date of its own in the list', () => {
    const s = world({ orders: [job('a')], tasks: late })
    expect(both(s, FRI)).toEqual(['*2 tasks late: Task t and Task u', '*2 tareas atrasadas: Task t y Task u'])
    expect(dates(world({ orders: [job('a', { due: FRI })], tasks: late }), FRI)).toHaveLength(1)
    for (const more of [{ visits: [visit('v', 'a', FRI)] }, { visits: [visit('v', 'a', '2027-01-07')] }, { orders: [job('a', { holdWhy: 'weather', holdCheck: MON })] }, { orders: [job('a', { quote: true })] }] as Partial<State>[]) expect(dates({ ...s, ...more }, FRI)).toEqual([])
  })
  it('leaves a missing report and a hold to look at today for the other list', () => {
    const s = world({ orders: [job('a'), job('b', { holdWhy: 'material', holdCheck: FRI })], visits: [visit('v', 'a', '2027-01-07')], tasks: [task('t', 'a', { due: SAT }), task('u', 'b', { due: SAT })] })
    expect(dates(s, FRI)).toEqual([])
    expect(needs(s, FRI)).toEqual(['On hold, check today: material', 'The Jan 7 visit has no report: Ben'])
  })
  it('says when nobody has one that comes soon, or whoever had it left', () => {
    const s = world({ orders: [job('a')], tasks: [task('t', 'a', { due: SAT }), task('u', 'a', { who: 'ben', due: FRI })] })
    expect(both(s, FRI)).toEqual(['Task t. Due tomorrow, unassigned', 'Task t. Para mañana, sin asignar'])
    expect(dates({ ...s, people: [ana, max, who('ben', 'crew', false), eva] }, FRI)).toEqual(['Task u. Due today, unassigned'])
  })
  it('has the to-dos of no job, late or soon, with the name of who has it', () => {
    const s = world({ tasks: [task('t', null, { who: 'ana', due: '2027-01-06' }), task('u', null, { who: 'max', due: '2027-01-15' }), task('v', null, { who: 'ana', due: '2027-01-16' }), task('w', null, { who: 'ana' }), task('x', null, { who: 'ana', due: FRI, done: FRI })] })
    expect(dates(s, FRI)).toEqual(['*Task t. 2 days late', 'Task u. Due Jan 15'])
    const w = wordsFor({ lang: 'es', view: viewFor(s, ana), today: FRI })
    expect(dueList(viewFor(s, ana), FRI).lines.map(w.dueLine)).toMatchObject([{ about: 'Pendiente, Ana', to: null }, { about: 'Pendiente, Max', to: null }])
  })
})

describe('what needs a decision', () => {
  const invoice = (id: string, of: string, due: Day): Invoice => ({ id, job: of, number: `2026-00${id}`, what: '', amount: 100, taxRate: null, sent: '2026-12-01', due, void: false, ...BILL })
  const estimate = (of: string, sent: Day | null, answer: Estimate['answer'] = null): Estimate => ({ id: `e${of}`, job: of, number: sent && 'E2027-001', what: '', amount: 1, taxRate: null, sent, answer, answered: answer && sent, who: '', ...NEW })
  it('has one line for each reason, in its order, and the ones about money only for an owner', () => {
    const s = world({
      orders: [job('bill', { stage: 'done', closed: '2027-01-02' }), job('ask', { quote: true, due: '2027-02-01' }), job('made', { quote: true }), job('plan'), job('nobody', { crew: [] }), job('report'), job('hold', { holdWhy: 'customer', holdCheck: '2027-01-05' }), job('check', { stage: 'review' }), job('one'), job('two', { place: 'p2' })],
      visits: [visit('r', 'report', '2027-01-06', { people: ['ben', 'eva'] }), visit('c1', 'one', SAT, { time: '10:00' }), visit('c2', 'two', SAT, { time: '10:00' })],
      invoices: [invoice('1', 'one', '2027-01-04')], estimates: [estimate('ask', '2027-01-05')],
    })
    const work = ['Sat, Jan 9: Ben has two visits that overlap', 'Check the finished work', 'On hold, check was due Jan 5: customer', 'The Jan 6 visit has no report: Ben and Eva', 'Assign someone', 'Plan the first visit']
    expect(needs(s, FRI, 'en', max)).toEqual(work)
    expect(needs(s, FRI)).toEqual([work[0], '*Collect $100.00. It was due Jan 4', ...work.slice(1), 'Create the estimate', 'No answer since Jan 5. They want it by Feb 1', 'Create the invoice'])
    expect(needs(s, FRI, 'es').slice(1)).toEqual(['*Cobra $100.00. Venció el 4 ene', 'Revisa el trabajo terminado', 'En pausa, tocaba revisar el 5 ene: cliente', 'Falta el informe del 6 ene: Ben y Eva', 'Asigna a alguien', 'Planea la primera visita', 'Haz el estimado', 'Sin respuesta desde el 5 ene. Lo quieren para el 1 feb', 'Haz la factura'])
    expect(needs(s, FRI, 'en', ben)).toEqual([])
    expect(needs({ ...s, invoices: [...s.invoices, invoice('2', 'two', '2027-01-02')] }, FRI)[1]).toBe('*2 overdue invoices, $200.00')
  })
  it('never repeats a job that has a date in the other list', () => {
    const s = world({ orders: [job('a', { due: MON, crew: [] }), job('b', { crew: [] })] })
    const view = viewFor(s, ana)
    expect([dueList(view, FRI).lines.map((l) => l.job), needsOf(view, FRI).map((n) => n.job)]).toEqual([['a'], ['b']])
  })
  it('does not forget a crew that was there in the last three days', () => {
    const s = world({ orders: [job('a')], visits: [visit('v', 'a', FRI, { report: 'Half done', by: 'ben' })], tasks: [task('t', 'a')] })
    expect([FRI, SAT, MON, TUE].map((day) => needs(s, day))).toEqual([[], [], [], ['Plan the next visit']])
    // A visit from before the approval was only to look.
    expect(needs({ ...s, orders: [job('a', { quote: true, started: SAT })] }, SAT)).toEqual(['Plan the first visit'])
  })
  it('becomes one line from the third job with the same reason, and opens only those', () => {
    const plan = (n: number) => world({ orders: Array.from({ length: n }, (_, i) => job(`a${i}`)) })
    expect(needs(plan(2), FRI)).toHaveLength(2)
    expect(needs(plan(9), FRI)).toEqual(['Plan a visit: 9 jobs'])
    expect(needs(plan(9), FRI, 'es')).toEqual(['Planea una visita: 9 trabajos'])
    expect(jobsOf(viewFor(plan(9), ana), FRI, 'plan')).toHaveLength(9)
    expect(jobsOf(viewFor(plan(9), ben), FRI, 'plan')).toEqual([])
    // A manager opens the ones about the work, and not the ones about money.
    const three = world({ orders: ['a', 'b', 'c'].map((id) => job(id, { stage: 'done', closed: FRI })) })
    expect([jobsOf(viewFor(three, ana), FRI, 'invoice').length, jobsOf(viewFor(three, max), FRI, 'invoice'), jobsOf(viewFor(plan(9), max), FRI, 'plan').length]).toEqual([3, [], 9])
    expect([ana, max, ben].map((me) => (['noDate', 'review', 'estimate', 'changes', 'declined', 'expired', 'answer', 'deposit', 'invoice'] as const).filter((only) => mayOpen(me, only)).length)).toEqual([9, 2, 0])
    // A date is its own promise, so that list is never one line.
    expect(dates(world({ orders: Array.from({ length: 5 }, (_, i) => job(`a${i}`, { due: FRI, crew: [] })) }), FRI)).toHaveLength(5)
  })
})

describe('a clash', () => {
  const two = (a: Partial<Visit>, b: Partial<Visit>, place = 'p2', more: Partial<Order> = {}) => clashes(world({ orders: [job('a'), job('b', { place, ...more })], visits: [visit('v', 'a', SAT, { time: '10:00', ...a }), visit('w', 'b', SAT, { time: '10:00', ...b })] }), FRI)
  it('is the same person, day and hour in two places, with everybody in one line', () => {
    expect(two({}, {})).toHaveLength(1)
    expect(two({ people: ['ben', 'eva', 'max', 'ana'] }, { people: ['ben', 'eva', 'max', 'ana'] })).toMatchObject([{ people: ['ben', 'eva', 'max', 'ana'], visits: ['v', 'w'], jobs: ['a', 'b'] }])
    expect(two({ people: ['ben', 'eva'] }, { people: ['eva'] })).toMatchObject([{ people: ['eva'] }])
  })
  it('is not one without an hour, at the same place, reported, cancelled, past or after seven days', () => {
    for (const c of [two({ time: null }, { time: null }), two({ time: '10:15' }, {}), two({}, {}, 'p1'), two({ report: 'x' }, {}), two({}, {}, 'p2', { stage: 'cancelled', closed: FRI }), two({ day: '2027-01-07' }, { day: '2027-01-07' }), two({ day: '2027-01-16' }, { day: '2027-01-16' }), two({ people: ['eva'] }, {})]) expect(c).toEqual([])
    expect(two({ day: '2027-01-15' }, { day: '2027-01-15' })).toHaveLength(1)
  })
  it('goes past midnight, from the day before too', () => {
    const night = { time: '23:00', minutes: 180 }, one = { day: SUN, time: '01:00', minutes: 60 }
    const s = (a: Partial<Visit>, b: Partial<Visit>) => world({ orders: [job('a'), job('b', { place: 'p2' })], visits: [visit('v', 'a', SAT, a), visit('w', 'b', SAT, b)] })
    for (const day of [FRI, SAT, SUN]) expect(clashes(s(night, one), day)).toMatchObject([{ visits: ['v', 'w'], days: [SAT, SUN], times: ['23:00', '01:00'], day: day === SUN ? SUN : SAT }])
    // Not when the later one is over too, or starts as the other ends.
    expect([clashes(s(night, one), MON), clashes(s(night, { ...one, time: '02:00' }), SAT), clashes(s({ ...night, minutes: 60 }, one), SAT)]).toEqual([[], [], []])
    const view = viewFor(s(night, one), ana), w = wordsFor({ lang: 'en', view, today: SAT }), es = wordsFor({ lang: 'es', view, today: SAT }), [c] = clashesOf(view, 'a', SAT)
    expect([w.clashAt(c, 'v'), w.clashAt(c, 'w')]).toEqual(['Ben also has Job b, 1:00 to 2:00 AM on Sun, Jan 10', 'Ben also has Job a, 11:00 PM to 2:00 AM on Sat, Jan 9'])
    expect(es.clashAt(c, 'v')).toMatch(/^Ben también tiene Job b, 1:00.*a\.\s?m\. del dom, 10 ene$/)
    expect(w.needLine(c).about).toBe('Job a, 11:00 PM to 2:00 AM. Job b, 1:00 to 2:00 AM on Sun, Jan 10')
  })
  it('of any day to come is there for the visits themselves, while Today and the next step look at seven days', () => {
    // The Sunday that closes one week and the Monday of the next, twelve weeks from now.
    const sun = '2027-04-04', mon = '2027-04-05', night = { time: '23:00', minutes: 180 }, one = { time: '01:00', minutes: 60 }
    const s = world({ orders: [job('a'), job('b', { place: 'p2' })], visits: [visit('v', 'a', sun, night), visit('w', 'b', mon, one), visit('x', 'a', '2027-01-16', { time: '10:00' }), visit('y', 'b', '2027-01-16', { time: '10:00' })] })
    for (const me of [ana, max]) {
      const v = viewFor(s, me)
      expect(clashesAhead(v, FRI)).toMatchObject([{ visits: ['x', 'y'] }, { visits: ['v', 'w'], days: [sun, mon] }])
      expect([needsOf(v, FRI).filter((n) => n.why === 'clash'), clashesOf(v, 'a', FRI), nextStep(v, v.orders[0], FRI)!.step]).toEqual([[], [], { do: 'start' }])
      // One day later those of January are near enough, and what passed is over.
      expect([clashesOf(v, 'a', SAT).length, clashesAhead(v, mon).length, clashesAhead(v, '2027-04-06').length]).toEqual([1, 1, 0])
    }
    expect(clashesAhead(viewFor(s, ben), FRI)).toEqual([])
  })
  it('finds every pair among many visits, and only those', () => {
    const days = Array.from({ length: 300 }, (_, i) => addDays(FRI, i)), orders = Array.from({ length: 20 }, (_, i) => job(`j${i}`, { place: i % 2 ? 'p1' : 'p2' }))
    const s = world({ orders, visits: days.flatMap((d) => orders.map((o, i) => visit(`${o.id} ${d}`, o.id, d, { time: `${String(i).padStart(2, '0')}:00`, minutes: i === 4 ? 90 : 60 }))) })
    expect(clashesAhead(viewFor(s, ana), FRI).map((c) => c.visits)).toEqual(days.map((d) => [`j4 ${d}`, `j5 ${d}`]))
  })
  it('is never one line with others, and says it in Spanish', () => {
    const s = world({ orders: [job('a'), job('b', { place: 'p2' })], visits: ['08:00', '10:00', '12:00'].flatMap((time, i) => [visit(`v${i}`, 'a', SAT, { time, people: ['ben', 'eva'] }), visit(`w${i}`, 'b', SAT, { time, people: ['ben', 'eva'] })]) })
    expect(needs(s, FRI)).toHaveLength(3)
    expect(needs(s, FRI, 'es')[0]).toBe('Sáb, 9 ene: Ben y Eva tienen dos visitas que se cruzan')
  })
})

describe('a hold', () => {
  const s = world({ orders: [job('a')] })
  const hold = (check: Day | null, why: 'material' | 'other' = 'material', note = 'Door closer'): Action => ({ do: 'setHold', id: 'a', hold: { why, note, check } })
  it('proposes three days, or the Monday after a weekend', () => {
    expect(['2027-01-04', '2027-01-06', '2027-01-07', FRI, SAT].map(checkDay)).toEqual(['2027-01-07', MON, MON, MON, TUE])
    for (const start of [FRI, '2027-03-11', '2027-11-04']) for (let i = 0; i < 7; i++) expect([0, 6]).not.toContain(new Date(checkDay(addDays(start, i))).getUTCDay())
  })
  it('takes a day from tomorrow to one year', () => {
    expect(checkRange(FRI)).toEqual({ min: SAT, max: '2028-01-08' })
    for (const day of [FRI, '2028-01-09', null]) expect(problem(s, ben, FRI, hold(day))).toBe('checkDay')
    for (const day of [SAT, '2028-01-08']) expect(problem(s, ben, FRI, hold(day))).toBeNull()
  })
  it('is quiet until its day, and then asks until it goes on', () => {
    const on = run(s, ben, FRI, hold(MON))
    expect([SAT, MON, TUE].map((d) => needs(on, d))).toEqual([[], ['On hold, check today: Door closer'], ['On hold, check was due Jan 11: Door closer']])
    expect(needs(on, MON, 'es')).toEqual(['En pausa, revisa hoy: Door closer'])
    const off = run(on, max, TUE, { do: 'setHold', id: 'a', hold: null })
    expect(get(off, 'a')).toMatchObject({ hold: '', holdWhy: null, holdCheck: null })
    // Taking that back gives the same day, though it passed.
    expect(get(run(off, max, TUE, hold(MON)), 'a').holdCheck).toBe(MON)
    expect(problem(off, max, TUE, hold(FRI))).toBe('checkDay')
  })
  it('from before, without a day, shows at once', () => {
    const old = world({ orders: [job('a', { hold: 'We still need the tile', holdWhy: 'other' })] })
    expect(needs(old, FRI)).toEqual(['On hold, check today: We still need the tile'])
    const line = { id: 'n', job: 'a', by: 'ben', at: '2027-01-02T10:00:00.000Z', kind: 'event' as const, text: '', data: { code: 'hold' as const, hold: 'We still need the tile' }, private: false, unseen: false }
    const off = run(old, ana, FRI, { do: 'setHold', id: 'a', hold: null })
    // Its line in the history is enough to put it back.
    expect(get(run({ ...off, notes: [line, ...off.notes] }, ana, FRI, hold(null, 'other', 'We still need the tile')), 'a')).toMatchObject({ holdWhy: 'other', holdCheck: null })
    expect(problem(off, ana, FRI, hold(null, 'other', 'We still need the tile'))).toBe('checkDay')
    const w = wordsFor({ lang: 'es', view: viewFor(old, ana), today: FRI })
    expect([w.holdEvent({ hold: 'Falta la loseta' }), w.holdEvent({ hold: 'Loseta', why: 'material', check: MON }), w.holdEvent({ hold: '' })]).toEqual(['lo puso en pausa: Falta la loseta', 'lo puso en pausa: material. Loseta. Se revisa el 11 ene', 'quitó la pausa'])
  })
  it('still shows a visit without a report before its day', () =>
    expect(needs(world({ orders: [job('a', { holdWhy: 'weather', holdCheck: TUE })], visits: [visit('v', 'a', '2027-01-07')] }), FRI)).toEqual(['The Jan 7 visit has no report: Ben']))
})

describe('changing a date', () => {
  const add = (due: Day | null, quote = false): Action => ({ do: 'addOrder', id: 'a', order: { number: '', place: 'p1', title: 'x', about: '', issued: FRI, due, crew: ['ben'], urgent: false, limit: null, note: '', quote }, tasks: [] })
  const set = (due: Day | null, why: 'material' | null = null): Action => ({ do: 'setDue', id: 'a', due, why })
  const s = run(world(), max, FRI, add('2027-01-20'))
  const lines = (state: State, lang: Lang = 'en') => { const w = wordsFor({ lang, view: viewFor(state, ana), today: MON }); return state.notes.flatMap((n) => (n.data?.code === 'due' ? [`${w.name(n.by)} ${w.dueEvent(n.data)}`] : [])) }
  it('is a correction on the day it was set, and moves the first date too', () => {
    const fixed = run(s, max, FRI, set('2027-01-25'))
    expect(get(fixed, 'a')).toMatchObject({ due: '2027-01-25', first: '2027-01-25' })
    // On another day the first promise stays.
    expect(get(run(fixed, max, MON, set('2027-01-30', 'material')), 'a')).toMatchObject({ due: '2027-01-30', first: '2027-01-25' })
  })
  it('asks why when it goes later or away on another day, never when it comes sooner', () => {
    expect([set('2027-01-21'), set(null), set('2027-01-19')].map((a) => problem(s, ana, MON, a))).toEqual(['reason', 'reason', null])
    expect([asksWhy(s, 'America/New_York', get(s, 'a'), '2027-01-21', MON), asksWhy(s, 'America/New_York', get(s, 'a'), '2027-01-21', FRI)]).toEqual([true, false])
    const moved = run(s, ana, MON, set('2027-01-30', 'material'))
    expect(get(moved, 'a')).toMatchObject({ due: '2027-01-30', first: '2027-01-20' })
    expect([lines(moved), lines(moved, 'es')]).toEqual([['Ana moved the date from Jan 20 to Jan 30: material'], ['Ana movió la fecha del 20 ene al 30 ene: material']])
    // A reason that nobody asked for is not kept.
    expect(run(s, ana, MON, set('2027-01-19', 'material')).notes.at(-1)!.data).toEqual({ code: 'due', from: '2027-01-20', to: '2027-01-19', why: null })
    expect(lines(run(s, ana, MON, set(null, 'material')))).toEqual(['Ana removed the due date, which was Jan 20: material'])
  })
  it('is undone at once without a trace or a reason, by the same person', () => {
    const undone = (state: State, day: Day, a: Action, back: Action) => run(run(state, ana, day, a), ana, day, back)
    for (const [a, back] of [[set('2027-01-30', 'material'), set('2027-01-20')], [set('2027-01-12'), set('2027-01-20')], [set(null, 'material'), set('2027-01-20')]]) expect(undone(s, MON, a, back)).toEqual(s)
    // It goes back even to a day that passed.
    const late = run(world(), ana, FRI, add(FRI))
    expect(undone(late, TUE, set('2027-01-20', 'material'), set(FRI))).toEqual(late)
    expect(run(run(s, ana, MON, set('2027-01-30', 'material')), max, MON, set('2027-01-20')).notes).toHaveLength(3)
  })
  it('refuses a day before today or before the order', () => {
    expect(problem(s, ana, MON, set(SUN))).toBe('past')
    expect(problem(s, ana, MON, set(MON))).toBeNull()
    expect(problem(world(), ana, FRI, add('2027-01-07'))).toBe('beforeOrder')
    expect(problem(s, ana, FRI, { do: 'editOrder', id: 'a', set: { issued: '2027-01-21' } })).toBe('beforeOrder')
    expect(problem({ ...s, orders: [job('a', { issued: TUE })] }, ana, MON, set(MON))).toBe('beforeOrder')
    expect(problem({ ...s, orders: [job('a', { stage: 'done', closed: FRI })] }, ana, MON, set(TUE))).toBe('locked')
  })
  it('is only for an owner or a manager, and the crew reads who moved it and why', () => {
    expect(problem(s, ben, MON, set('2027-01-30', 'material'))).toBe('notAllowed')
    const view = viewFor(run(s, max, MON, set('2027-01-30', 'material')), ben), w = wordsFor({ lang: 'en', view, today: MON })
    expect(w.movedLine(view.orders[0])).toBe('Max moved the date from Jan 20 to Jan 30: material')
    expect(w.dueOf(view.orders[0])).toEqual({ text: 'Due Jan 30', day: 'Jan 30', first: 'Originally due Jan 20. It moved because of materials.' })
  })
  it('gets its first promise at the approval, and goes back with it', () => {
    const estimate = { id: 'e', job: 'a', number: 'E2027-001', what: '', amount: 1, taxRate: null, sent: FRI, answer: null, answered: null, who: '', ...NEW }
    const wish = { ...run(world(), ana, FRI, add('2027-01-20', true)), estimates: [estimate] }
    // Before the approval it is only a wish, so nobody has to say why.
    const moved = run(wish, ana, SAT, set('2027-01-22'))
    expect(get(moved, 'a').first).toBe('2027-01-22')
    const yes: Action = { do: 'answerEstimate', id: 'e', answer: 'approved', day: SUN, who: '', due: '2027-01-28' }
    const approved = run(moved, ana, MON, yes, yes)
    expect(get(approved, 'a')).toMatchObject({ started: SUN, due: '2027-01-28', first: '2027-01-28' })
    expect(lines(approved).at(-1)).toBe('Ana moved the date from Jan 22 to Jan 28')
    expect(problem(approved, ana, TUE, set('2027-01-29'))).toBe('reason')
    expect(get(run(approved, ana, MON, { do: 'undoAnswer', id: 'e' }), 'a')).toMatchObject({ started: null, due: '2027-01-22', first: '2027-01-22' })
    expect(lines(run(approved, ana, MON, { do: 'undoAnswer', id: 'e' }))).toEqual(['Ana moved the date from Jan 20 to Jan 22'])
    // A date that somebody moved after the approval is not the one that came with it.
    const later = run(run(approved, max, TUE, set('2027-01-30', 'material')), ana, TUE, { do: 'undoAnswer', id: 'e' })
    expect([get(later, 'a').due, lines(later).length]).toEqual(['2027-01-30', 3])
    // On a job that was already going, the first promise stays.
    const going = { ...world({ orders: [job('a', { due: FRI, first: '2027-01-05' })] }), estimates: [estimate] }
    expect(run(going, ana, MON, yes, { do: 'undoAnswer', id: 'e' }).orders).toEqual(going.orders)
    expect(problem(moved, ana, MON, { ...yes, due: SAT })).toBe('past')
    // Without a date it is still approved, and a "no" changes no date.
    expect(get(run(moved, ana, MON, { ...yes, due: null }), 'a').due).toBeNull()
    expect(get(run(moved, ana, MON, { ...yes, answer: 'declined' }), 'a').due).toBe('2027-01-22')
  })
})

describe('a company of one', () => {
  const solo = (more: Partial<State>) => world({ people: [ana, who('ben', 'crew', false)], ...more })
  it('never has to assign anybody', () => {
    const s = solo({ orders: [job('a', { due: MON, crew: [] }), job('b', { crew: [] })], tasks: [task('t', 'c', { due: SAT })], visits: [visit('v', 'a', SAT, { people: [] })] })
    s.orders.push(job('c', { crew: [] }))
    expect(dates(s, FRI)).toEqual(['Task t. Due tomorrow', 'Due Jan 11. Visit Jan 9'])
    expect(needs(s, FRI)).toEqual(['Plan the first visit'])
    expect(JSON.stringify([dates(s, FRI, 'es'), needs(s, FRI, 'es')])).not.toMatch(/Nadie|nadie|Asigna/)
  })
  it('puts that person in a new job and in a visit', () => {
    const s = run(solo({}), ana, FRI, { do: 'addOrder', id: 'a', order: { number: '', place: 'p1', title: 'x', about: '', issued: FRI, due: null, crew: [], urgent: false, limit: null, note: '', quote: false }, tasks: [] }, { do: 'planVisit', id: 'v', visit: { job: 'a', day: MON, time: null, people: [], plan: '' } })
    expect([get(s, 'a').crew, s.visits[0].people]).toEqual([['ana'], ['ana']])
    expect(todayOf(viewFor(s, ana), FRI)).toMatchObject({ scheduleFirst: true, next: { id: 'v' } })
    expect(todayOf(viewFor(world(), ana), FRI)).toMatchObject({ scheduleFirst: false, next: null })
  })
})

describe('planning a visit', () => {
  const s = world({ orders: [job('a'), job('b', { place: 'p2' })] })
  const plan = (more: Partial<Visit> = {}): Action => ({ do: 'planVisit', id: 'v', visit: { job: 'a', day: FRI, time: '09:00', people: ['ben', 'eva'], plan: '', ...more } })
  const said = (state: State, me: Person, lang: Lang = 'en', today = FRI) => { const view = viewFor(state, me); return wordsFor({ lang, view, today }).changed(view.visits[0]) }
  const planned = run(s, max, FRI, plan({ day: SAT }))
  it('adds whoever goes to the crew, so they see it', () => {
    expect(get(planned, 'a').crew).toEqual(['ben', 'eva'])
    expect(planned.notes.at(-1)!.data).toEqual({ code: 'crew', added: ['eva'], removed: [] })
    expect(viewFor(planned, eva).visits).toHaveLength(1)
    const w = wordsFor({ lang: 'en', view: viewFor(s, ana), today: FRI })
    expect([w.joined(joining(s, get(s, 'a'), ['ben', 'eva'])), w.joined(joining(s, get(s, 'a'), ['ben']))]).toEqual(['Eva joined the job’s crew.', null])
  })
  it('tells each person what they knew, until that person opens it', () => {
    const moved = run(planned, max, FRI, plan({ day: SAT, time: '11:00' }), plan({ day: SUN, time: '08:00' }))
    expect([said(moved, ben), said(moved, eva, 'es')]).toEqual(['Changed. It was Sat, 9:00 AM', expect.stringMatching(/^Cambió\. Era el sáb, 9:00/)])
    // The crew learns only of its own.
    expect(Object.keys(viewFor(moved, ben).visits[0].was)).toEqual(['ben'])
    const seen = run(moved, ben, FRI, { do: 'seeVisit', id: 'v' }, { do: 'seeVisit', id: 'v' })
    expect([said(seen, ben), said(seen, eva)]).toEqual([null, 'Changed. It was Sat, 9:00 AM'])
    expect(problem(world({ orders: [job('a', { crew: ['eva'] })], visits: [visit('v', 'a', SAT)] }), ben, FRI, { do: 'seeVisit', id: 'v' })).toBe('gone')
  })
  it('says nothing to who made the change, who is new, or when it is back as it was', () => {
    const moved = run(planned, max, FRI, plan({ day: SUN, people: ['ben', 'eva', 'max'] }))
    expect(said(moved, max)).toBeNull()
    expect(run(moved, max, FRI, plan({ day: SAT })).visits[0].was).toEqual({})
    expect(run(moved, ben, SUN, { do: 'reportVisit', id: 'v', job: 'a', day: SUN, people: ['ben'], report: 'Done', tasks: [] }).visits[0].was).toEqual({})
    expect(run(planned, max, FRI, plan({ day: SAT, plan: 'Bring the ladder' })).visits[0].was).toEqual({})
  })
  it('says the date too when the visit goes to the same weekday of another week', () => {
    const moved = (day: Day, time: string | null = '09:00') => run(planned, max, FRI, plan({ day, time }))
    expect(said(moved('2027-01-16'), ben)).toBe('Changed. It was Sat, 9:00 AM, Jan 9')
    expect(said(moved('2027-01-23'), ben, 'es')).toMatch(/^Cambió\. Era el sáb, 9:00.*, 9 ene$/)
    expect([said(moved('2027-01-17'), ben), said(moved(SAT, '10:00'), ben)]).toEqual(['Changed. It was Sat, 9:00 AM', 'Changed. It was Sat, 9:00 AM'])
    const any = run(s, max, FRI, plan({ day: SAT, time: null }), plan({ day: '2027-01-16', time: null }))
    expect(said(any, ben)).toBe('Changed. It was Sat, Jan 9')
  })
  it('says the day and the old place when both changed', () => {
    const moved = run(planned, max, FRI, plan({ day: SUN }), { do: 'editOrder', id: 'a', set: { place: 'p2' } })
    expect([said(moved, ben), said(moved, ben, 'es')]).toEqual(['Changed. It was Sat, 9:00 AM, at Place p1', expect.stringMatching(/^Cambió\. Era el sáb, 9:00.*, en Place p1$/)])
  })
  it('says the old place when the job goes to another one', () => {
    const moved = run(planned, max, FRI, { do: 'editOrder', id: 'a', set: { place: 'p2' } })
    expect([said(moved, ben), said(moved, ben, 'es')]).toEqual(['Changed. It was at Place p1', 'Cambió. Era en Place p1'])
    expect(run(moved, max, FRI, { do: 'editOrder', id: 'a', set: { place: 'p1' } }).visits[0].was).toEqual({})
  })
})

describe('to-dos without a job', () => {
  const save = (id: string, more = {}): Action => ({ do: 'saveTodo', id, todo: { what: 'Renew the license', who: 'max', due: MON, ...more } })
  const zoe = who('zoe', 'owner')
  const people = [ana, zoe, max, ben, eva]
  it('are for who made it and who has it, and an owner sees them all but what another owner keeps', () => {
    const s = run(run(run(world({ people }), max, FRI, save('mine'), save('ben', { who: 'ben' })), ana, FRI, save('kept', { who: 'ana' })), zoe, FRI, save('given', { who: 'max' }))
    const seen = (me: Person) => viewFor(s, me).tasks.map((t) => t.id)
    expect([ana, zoe, max, ben, eva].map(seen)).toEqual([['mine', 'ben', 'kept', 'given'], ['mine', 'ben', 'given'], ['mine', 'ben', 'given'], ['ben'], []])
    // The full copy of the other owner does not have it either.
    expect(JSON.stringify(viewFor(s, zoe))).not.toContain('kept')
    for (const a of [save('kept'), { do: 'removeTask', id: 'kept' }, { do: 'setTask', id: 'kept', done: true }] as Action[]) expect([problem(s, zoe, FRI, a), problem(s, max, FRI, a)]).toEqual(['gone', 'gone'])
  })
  it('change with who made it or an owner, and finish with who has it', () => {
    const s = run(world(), max, FRI, save('a', { who: 'ben' }), save('a', { who: 'ben' }))
    expect(s.tasks).toEqual([{ id: 'a', job: null, position: 0, what: 'Renew the license', done: null, doneBy: null, who: 'ben', due: MON, by: 'max' }])
    expect(run(s, ben, FRI, { do: 'setTask', id: 'a', done: true }).tasks[0]).toMatchObject({ done: FRI, doneBy: 'ben' })
    expect(problem(s, ben, FRI, { do: 'removeTask', id: 'a' })).toBe('notAllowed')
    expect(run(s, ana, FRI, save('a', { who: 'ana' })).tasks[0]).toMatchObject({ who: 'ana', by: 'max' })
    expect(problem(world({ people: [ana, max, who('ben', 'crew', false)] }), ana, FRI, save('a', { who: 'ben' }))).toBe('missing')
    expect(problem({ ...s, orders: [job('j')], tasks: [task('t', 'j')] }, max, FRI, save('t'))).toBe('gone')
    expect(problem(s, max, FRI, { do: 'editTask', id: 'a', set: { what: 'x' } })).toBe('gone')
  })
  it('are in the list of their person, also for the crew', () => {
    const s = run(world({ orders: [job('j')], tasks: [task('t', 'j', { who: 'ben', due: TUE })] }), ana, FRI, save('a', { who: 'ben' }))
    expect(todayOf(viewFor(s, ben), FRI).mine.map((t) => t.id)).toEqual(['a', 't'])
    expect(todayOf(viewFor(s, ana), FRI).mine).toEqual([])
  })
})

describe('a manager', () => {
  const base = seed('2027-01-08'), dana = base.people.find((p) => p.role === 'manager')!
  const try_ = (a: Action, s = base) => problem(s, dana, '2027-01-08', a)
  it('gets every job and nothing about money or private', () => {
    const marked: State = {
      ...base, orders: base.orders.map((o) => ({ ...o, limit: 987654, note: 'SECRETO', settled: '1987-06-05' })),
      invoices: base.invoices.map((i) => ({ ...i, what: 'SECRETO', amount: 987654 })), estimates: base.estimates.map((e) => ({ ...e, what: 'SECRETO', who: 'SECRETO', amount: 987654 })), payments: base.payments.map((p) => ({ ...p, how: 'SECRETO', amount: 987654 })),
      settings: [{ ...base.settings[0], contact: 'SECRETO', taxName: 'SECRETO', taxRate: 987654 }], notes: base.notes.map((n) => (n.private ? { ...n, text: 'SECRETO' } : n)), files: base.files.map((f) => (f.private || !f.job ? { ...f, name: 'SECRETO' } : f)),
    }
    const view = viewFor(marked, dana), text = JSON.stringify([view, todayOf(view, FRI), view.orders.map((o) => [lineOf(view, o, FRI), nextStep(view, o, FRI)])])
    // The email of a customer is for whoever runs the work. The ones of the people are not.
    expect(text.replaceAll('anna@example.com', '')).not.toMatch(/SECRETO|987654|1987-06-05|settled|"limit"|"note"|estimate|invoice|payment|taxRate|taxName|@example/)
    expect(view.owner).toBeNull()
    expect(view.orders).toHaveLength(base.orders.length)
    expect(view.places).toHaveLength(4)
    expect(view.people).toHaveLength(base.people.length)
    expect(todayOf(view, FRI).money).toBeNull()
    // No line counts something that she cannot see.
    expect(needsOf(view, FRI).map((n) => n.why)).toEqual(['clash', 'review', 'hold'])
    expect(startRows(viewFor(world(), max))).toBeNull()
  })
  it('runs the work of every job', () => {
    const s = run(base, dana, FRI,
      { do: 'addOrder', id: 'x', order: { number: '', place: 'faro', title: 'New', about: '', issued: FRI, due: MON, crew: [], urgent: false, limit: null, note: '', quote: true }, tasks: [] },
      { do: 'editOrder', id: 'o5', set: { crew: ['noel'], title: 'Other' } }, { do: 'setDue', id: 'o5', due: '2027-02-01', why: 'weather' }, { do: 'planVisit', id: 'v', visit: { job: 'o5', day: MON, time: null, people: ['noel'], plan: '' } },
      { do: 'addTask', id: 't', job: 'o5', what: 'One' }, { do: 'editTask', id: 't', set: { who: 'noel' } }, { do: 'setTask', id: 't', done: true }, { do: 'removeTask', id: 't' }, { do: 'setHold', id: 'o4', hold: { why: 'people', note: '', check: MON } },
      { do: 'moveOrder', id: 'o6', to: 'done', day: FRI }, { do: 'moveOrder', id: 'o6', to: 'review', day: FRI }, { do: 'comment', id: 'c', job: 'o9', text: 'Hi', private: false }, { do: 'removeVisit', id: 'v' }, { do: 'savePlace', id: 'new', place: { ...base.places[0], name: 'Other' } })
    expect(get(s, 'o5')).toMatchObject({ title: 'Other', due: '2027-02-01', note: '' })
    expect(get(s, 'o3')).toEqual(get(base, 'o3'))
  })
  it('is refused money, people, settings, a start without approval and a cancellation', () => {
    const names: Action['do'][] = ['startOrder', 'holdOrder', 'cancelOrder', 'saveEstimate', 'dropEstimate', 'sendEstimate', 'answerEstimate', 'undoAnswer', 'saveDraft', 'dropDraft', 'sendInvoice', 'voidInvoice', 'addPayment', 'removePayment', 'settleOrder', 'savePerson', 'saveSettings', 'editFile']
    for (const name of names) { expect(try_({ do: name } as Action)).toBe('notAllowed'); expect(may(dana, name)).toBe(false) }
    const fields = { number: '', place: 'faro', title: 'x', about: '', issued: FRI, due: null, crew: [], urgent: false, limit: null, note: '', quote: false }
    for (const more of [{ limit: 5 }, { note: 'x' }]) expect(try_({ do: 'addOrder', id: 'x', order: { ...fields, ...more }, tasks: [] })).toBe('notAllowed')
    for (const set of [{ limit: 5 }, { limit: null }, { note: '' }]) expect(try_({ do: 'editOrder', id: 'o1', set })).toBe('notAllowed')
    expect(try_({ do: 'comment', id: 'x', job: 'o1', text: 'x', private: true })).toBe('notAllowed')
    expect(try_({ do: 'moveOrder', id: 'o11', to: 'working', day: FRI })).toBe('waiting')
    expect(try_({ do: 'removeVisit', id: 'v1' })).toBe('notAllowed')
    const cancelled = run(base, ana, FRI, { do: 'cancelOrder', id: 'o4' })
    expect(try_({ do: 'moveOrder', id: 'o4', to: 'todo', day: FRI }, cancelled)).toBe('notAllowed')
  })
  it('learns nothing from the refusal of a private comment or file', () => {
    const hidden = base.notes.find((n) => n.private && n.kind === 'comment')!
    for (const id of [hidden.id, 'nothing']) expect(try_({ do: 'comment', id, job: hidden.job, text: 'x', private: false })).toBe(id === 'nothing' ? null : 'gone')
    expect([try_({ do: 'removeComment', id: hidden.id }), try_({ do: 'removeFile', id: 'f2' }), try_({ do: 'removeFile', id: 'f7' })]).toEqual(['gone', 'gone', 'gone'])
  })
})

describe('what Today shows', () => {
  it('never says that all is well while a job has no date', () => {
    const quiet = (due: Day | null) => world({ orders: [job('a', { due, first: due })], visits: [visit('v', 'a', MON)] })
    const w = (s: State, lang: Lang) => wordsFor({ lang, view: viewFor(s, ana), today: FRI }).dueEmpty(dueList(viewFor(s, ana), FRI))
    expect(todayOf(viewFor(quiet('2027-03-01'), ana), FRI)).toMatchObject({ calm: true, needs: [], due: { lines: [] } })
    expect(todayOf(viewFor(quiet(null), ana), FRI)).toMatchObject({ calm: false, needs: [], due: { lines: [], noDate: ['a'] } })
    expect(w(quiet(null), 'en')).toEqual({ text: 'No job is due by Fri, Jan 15.', noDate: '1 job has no due date' })
    expect(w(quiet(null), 'es')).toEqual({ text: 'Ningún trabajo vence hasta el vie, 15 ene.', noDate: '1 trabajo no tiene fecha límite' })
    expect(w(quiet('2027-03-01'), 'en').noDate).toBeNull()
    expect(jobsOf(viewFor(quiet(null), ana), FRI, 'noDate')).toEqual(['a'])
    // A job that waits for its approval or is done does not count.
    expect(dueList(world({ orders: [job('a', { quote: true }), job('b', { stage: 'done', closed: FRI })] }), FRI).noDate).toEqual([])
  })
  it('says a to-do once: in Due dates only when it is not in the lists of this person', () => {
    const tasks = [task('own', null, { who: 'ana', due: '2027-01-07' }), task('gave', null, { who: 'max', due: SAT }), task('other', null, { who: 'ben', by: 'max', due: SAT })]
    const t = (me: Person) => { const { due, mine, given, calm } = todayOf(viewFor(world({ tasks, orders: [job('a', { due: '2027-03-01' })], visits: [visit('v', 'a', MON)] }), me), FRI); return [due!.lines.map((l) => l.key), due!.late, mine.map((x) => x.id), given.map((x) => x.id), calm] }
    expect(t(ana)).toEqual([['todo other'], 0, ['own'], ['gave'], false])
    expect(t(max)).toEqual([[], 0, ['gave'], ['other'], false])
  })
  it('begins with three rows until there is a job', () => {
    const rows = (s: State) => todayOf(viewFor(s, ana), FRI).start?.map((r) => r.done)
    expect(rows(world({ people: [ana], settings: [] }))).toEqual([false, false, false])
    expect(rows(world({ people: [ana, who('ben', 'crew', false)] }))).toEqual([true, false, false])
    expect(rows(world())).toEqual([true, true, false])
    expect(todayOf(viewFor(world(), ana), FRI)).toMatchObject({ calm: false, needs: [], due: { lines: [], noDate: [] } })
    expect(rows(world({ orders: [job('a')] }))).toBeUndefined()
    expect(todayOf(viewFor(world(), ben), FRI)).toMatchObject({ start: null, due: null })
  })
  it('gives the crew their next visit when today has none left, and their missing reports', () => {
    const s = world({ orders: [job('a')], visits: [visit('old', 'a', '2027-01-07'), visit('now', 'a', FRI), visit('b', 'a', MON, { time: '09:00' }), visit('c', 'a', MON, { time: '07:00' }), visit('d', 'a', SAT, { people: ['eva'] })] })
    const mine = (state: State) => todayOf(viewFor(state, ben), FRI)
    expect(mine(s)).toMatchObject({ next: null, missing: [{ id: 'old' }], visits: [{ id: 'now' }] })
    const told = run(s, ben, FRI, { do: 'reportVisit', id: 'now', job: 'a', day: FRI, people: ['ben'], report: 'Done', tasks: [] })
    expect(mine(told).next!.id).toBe('c')
    expect(wordsFor({ lang: 'en', view: viewFor(told, ben), today: FRI }).nextVisitLine(mine(told).next!)).toBe('Next visit: Mon, Jan 11, 7:00 AM')
    expect(todayOf(viewFor(s, ana), FRI).missing).toEqual([])
  })
  it('is on its own day in Phoenix and in New York at the same moment', () => {
    // Sunday in New York, still Saturday in Phoenix.
    const moment = Date.parse('2027-01-10T06:00:00Z'), more = { orders: [job('a', { due: SAT, crew: [] })] }
    const read = (zone: Zone) => { const s = world(more, zone); return dates(s, nowFor(s, moment).today) }
    expect([read('America/New_York'), read('America/Phoenix')]).toEqual([['*1 day late. Unassigned'], ['Due today. Unassigned']])
    const east = world(more), west = world(more, 'America/Phoenix')
    const move = (s: State, due: Day) => { const r = act(s, ana, { do: 'setDue', id: 'a', due, why: 'material' }, nowFor(s, moment)); return r.ok ? null : r.problem }
    expect([move({ ...east, orders: [job('a', { due: FRI })] }, SAT), move({ ...west, orders: [job('a', { due: FRI })] }, SAT)]).toEqual(['past', null])
    // The day a date was set is the day of the company too.
    const made = (s: State) => { const r = act({ ...s, orders: [] }, ana, { do: 'addOrder', id: 'a', order: { number: '', place: 'p1', title: 'x', about: '', issued: FRI, due: MON, crew: [], urgent: false, limit: null, note: '', quote: false }, tasks: [] }, nowFor(s, moment)); if (!r.ok) throw new Error(r.problem); return r.state }
    expect([asksWhy(made(east), 'America/New_York', get(made(east), 'a'), TUE, SUN), asksWhy(made(west), 'America/Phoenix', get(made(west), 'a'), TUE, SUN)]).toEqual([false, true])
  })
  it('opens the example on a believable day, whatever day it is', () => {
    for (let i = 0; i < 400; i += 13) {
      const { main, other } = examples(Date.parse('2026-06-15T16:00:00Z') + i * 86400_000)
      const today = nowFor(main, Date.parse('2026-06-15T16:00:00Z') + i * 86400_000).today, t = todayOf(viewFor(main, main.people[0]), today)
      expect(t.due!.lines.map((l) => `${l.of} ${l.state}`)).toEqual(['job late', 'task soon', 'job soon'])
      expect(t.needs.map((n) => n.why)).toEqual(['clash', 'lateInvoices', 'review', 'hold', 'estimate', 'answer', 'invoice'])
      expect(todayOf(viewFor(other, other.people[0]), today).due!.late).toBeGreaterThan(0)
    }
  })
  it('says in the example what the plan says, on December 24 and 25', () => {
    const s = seed('2026-12-24'), elena = s.people[0]
    expect(dates(s, '2026-12-24', 'en', elena)).toEqual(['*7 days late. Visit today, 6:30 PM', 'Renew the liability insurance. Due Dec 29', 'Test the switches. Due Dec 30, unassigned', 'Due Dec 30. Unassigned'])
    expect(needs(s, '2026-12-24')).toEqual(['Sat, Dec 26: Noel has two visits that overlap', '*Collect $1,230.50. It was due Dec 16', 'Check the finished work. Due Dec 26', 'On hold, check today: Door closer', 'Create the estimate', 'No answer since Dec 18. They want it by Jan 9', 'Create the invoice'])
    expect(dates(s, '2026-12-25', 'es')[0]).toBe('*8 días de atraso. Falta el informe del 24 dic')
    expect(needs(s, '2026-12-25')).toContain('The Dec 24 visit has no report: Iván')
  })
  it('has nothing to say without jobs or people', () => {
    const none = world({ people: [ana], settings: [] })
    expect([dates(none, FRI), needs(none, FRI), clashes(none, FRI)]).toEqual([[], [], []])
    expect(snagOf(none, job('a') as CrewOrder, FRI)).toEqual({ why: 'noVisit' })
  })
})

describe('the main button', () => {
  const step = (o: Partial<Order>, more: Partial<State> = {}, me = ana) => { const s = world({ orders: [job('a', o)], ...more }), v = viewFor(s, me), n = nextStep(v, v.orders[0], FRI); return n && `${n.step.do}${n.also ? `, ${n.also}` : ''}` }
  it('fixes the reason that the line says', () => {
    expect(step({}, { visits: [visit('v', 'a', '2027-01-07')] })).toBe('report')
    expect(step({ holdWhy: 'weather', holdCheck: MON })).toBe('resume')
    expect(step({ crew: [], due: MON })).toBe('assign')
    expect(step({ due: MON })).toBe('plan, start')
    expect(step({ due: SAT }, { visits: [visit('v', 'a', MON)] })).toBe('plan, start')
    expect(step({}, { tasks: [task('t', 'a', { done: FRI })] })).toBe('done')
    expect(step({}, { visits: [visit('v', 'a', MON)] })).toBe('start')
    // An owner closes it without a stop in between. The others send it to be checked.
    expect([ana, max, ben].map((me) => step({ begun: FRI }, { visits: [visit('v', 'a', MON)] }, me))).toEqual(['done', 'review', 'review'])
    expect([step({ stage: 'review' }), step({ stage: 'review' }, {}, max), step({ stage: 'review' }, {}, ben)]).toEqual(['done, back', 'done, back', null])
  })
  it('never offers money or an estimate to a manager or the crew', () => {
    expect([ana, max, ben].map((me) => step({ quote: true }, {}, me))).toEqual(['estimate', null, null])
    expect([ana, max, ben].map((me) => step({ stage: 'done', closed: FRI }, {}, me))).toEqual(['invoice', null, null])
    expect(step({}, { visits: [visit('v', 'a', '2027-01-07', { people: ['eva'] })] }, ben)).toBe('start')
  })
})

// What people ran into when they used the finished build. FRI to TUE has a weekend inside.
describe('leaving a job or a visit', () => {
  const s = world({ orders: [job('a', { due: TUE, crew: ['ben', 'eva'] })], visits: [visit('old', 'a', '2027-01-07', { people: ['ben'], report: 'Measured', by: 'ben' }), visit('v', 'a', SAT, { people: ['ben'] }), visit('w', 'a', MON, { people: ['ben', 'eva'] })] })
  it('takes whoever leaves the crew off the visits to come, also on a weekend, and never off a report', () => {
    const next = run(s, max, FRI, { do: 'editOrder', id: 'a', set: { crew: ['eva'] } })
    expect(next.visits.map((v) => v.people)).toEqual([['ben'], ['eva'], ['eva']])
    const alone_ = run(s, max, FRI, { do: 'editOrder', id: 'a', set: { crew: [] } })
    expect(dates(alone_, FRI)).toEqual(['Due Jan 12. Unassigned'])
    // With only a visit of nobody, somebody has to choose.
    const empty = { ...s, visits: [visit('v', 'a', SAT, { people: [] })] }
    expect(dates(empty, FRI)).toEqual(['Due Jan 12. Nobody is going on Jan 9'])
    // Somebody new on the job goes where all of the crew was going, and nowhere else.
    expect(run(s, max, FRI, { do: 'editOrder', id: 'a', set: { crew: ['ben', 'eva', 'max'] } }).visits.map((v) => v.people)).toEqual([['ben'], ['ben'], ['ben', 'eva', 'max']])
  })
  it('tells whoever was taken off a visit, once, and takes it out of their schedule', () => {
    const next = run(s, max, FRI, { do: 'planVisit', id: 'v', visit: { job: 'a', day: SAT, time: null, people: ['eva'], plan: '' } })
    const says = (state: State, me: Person, lang: Lang = 'en') => { const view = viewFor(state, me); return scheduleOf(view, FRI).map((v) => [v.id, wordsFor({ lang, view, today: FRI }).changed(v)]) }
    expect(says(next, ben)).toEqual([['old', null], ['v', 'You no longer go. Eva goes.'], ['w', null]])
    expect(says(next, ben, 'es')[1]).toEqual(['v', 'Ya no vas. Va Eva.'])
    expect(todayOf(viewFor(next, ben), FRI).changed.map((v) => v.id)).toEqual(['v'])
    expect(next.notes.at(-1)!.data).toEqual({ code: 'off', visit: 'v', day: SAT, people: ['ben'] })
    const seen = run(next, ben, FRI, { do: 'seeVisit', id: 'v' })
    expect(says(seen, ben).map(([id]) => id)).toEqual(['old', 'w'])
    // Put back on it before they looked, there is nothing to tell.
    expect(run(next, max, FRI, { do: 'planVisit', id: 'v', visit: { job: 'a', day: SAT, time: null, people: ['ben'], plan: '' } }).visits.find((v) => v.id === 'v')!.was).toEqual({ eva: { day: SAT, time: null, place: null, off: true } })
  })
  it('tells it the same day too, in the list of today', () => {
    const now = run(world({ orders: [job('a')], visits: [visit('t', 'a', FRI, { time: '18:00' })] }), max, FRI, { do: 'planVisit', id: 't', visit: { job: 'a', day: FRI, time: '18:00', people: ['eva'], plan: '' } }), view = viewFor(now, ben), mine = todayOf(view, FRI)
    expect([mine.visits.map((v) => v.id), mine.changed]).toEqual([['t'], []])
    expect(wordsFor({ lang: 'en', view, today: FRI }).changed(mine.visits[0])).toBe('You no longer go. Eva goes.')
  })
  it('shows on Today a visit of another day that changed, from the start and until it is seen', () => {
    const two = world({ orders: [job('a')], visits: [visit('t', 'a', FRI), visit('v', 'a', SAT, { time: '09:00' })] })
    const next = run(two, max, FRI, { do: 'planVisit', id: 'v', visit: { job: 'a', day: MON, time: '07:00', people: ['ben'], plan: '' } })
    const mine = todayOf(viewFor(next, ben), FRI)
    expect([mine.visits.map((v) => v.id), mine.next, mine.changed.map((v) => v.id)]).toEqual([['t'], null, ['v']])
    expect(wordsFor({ lang: 'en', view: viewFor(next, ben), today: FRI }).changed(mine.changed[0])).toBe('Changed. It was Sat, 9:00 AM')
    expect(todayOf(viewFor(run(next, ben, FRI, { do: 'seeVisit', id: 'v' }), ben), FRI).changed).toEqual([])
    expect(todayOf(viewFor(world(), ben), FRI)).toMatchObject({ changed: [], given: [] })
  })
  it('knows two customers with one name by their address', () => {
    const places = [1, 2].map((n, i) => ({ ...world().places[i], name: 'Harbor Dental', address: `${n} Main St` }))
    const next = run({ ...s, places }, max, FRI, { do: 'editOrder', id: 'a', set: { place: 'p2' } })
    expect(next.visits.find((v) => v.id === 'v')!.was).toEqual({ ben: { day: SAT, time: null, place: 'Harbor Dental, 1 Main St' } })
  })
})

describe('a company of one', () => {
  const people = [ana, who('ben', 'crew', false)]
  it('is always the one who goes, also on a visit of somebody who left', () => {
    const s = world({ people, orders: [job('a', { due: TUE })], visits: [visit('v', 'a', SAT)] })
    expect(dates(s, FRI)).toEqual(['Due Jan 12. Nobody is going on Jan 9'])
    const next = run(s, ana, FRI, { do: 'planVisit', id: 'v', visit: { job: 'a', day: SAT, time: null, people: ['ben'], plan: '' } }, { do: 'planVisit', id: 'n', visit: { job: 'a', day: MON, time: null, people: [], plan: '' } })
    expect(next.visits.map((v) => v.people)).toEqual([['ana'], ['ana']])
    expect(dates(next, FRI)).toEqual(['Due Jan 12. Visit Jan 9'])
  })
})

describe('a hold and an estimate', () => {
  const hold = { holdWhy: 'material' as const, hold: 'Tile', holdCheck: MON }
  it('leaves no hold on a job that goes back to wait', () => {
    const s = world({ orders: [job('a', hold)] })
    const next = run(s, ana, FRI, { do: 'holdOrder', id: 'a' })
    expect(get(next, 'a')).toMatchObject({ quote: true, holdWhy: null, hold: '', holdCheck: null })
    expect(problem(next, ana, FRI, { do: 'setHold', id: 'a', hold: { why: 'material', note: '', check: MON } })).toBe('waiting')
    expect(needs(next, MON)).toEqual(['Create the estimate'])
    const estimate: Estimate = { id: 'e', job: 'b', number: 'E2027-001', what: 'x', amount: 1, taxRate: null, sent: FRI, answer: 'approved', answered: FRI, who: '', ...NEW }
    const back = run(world({ orders: [job('b', { ...hold, quote: true, started: FRI })], estimates: [estimate] }), ana, FRI, { do: 'undoAnswer', id: 'e' })
    expect(get(back, 'b')).toMatchObject({ started: null, holdWhy: null, holdCheck: null })
  })
  it('asks for the estimate even when an old hold is still there', () => expect(needs(world({ orders: [job('a', { ...hold, quote: true })] }), MON)).toEqual(['Create the estimate']))
  it('says that a planned visit is of a job on hold, and what stays open before it closes', () => {
    const s = world({ orders: [job('a', hold)], tasks: [task('t', 'a'), task('u', 'a', { done: FRI })], visits: [visit('r', 'a', '2027-01-07', { report: 'x' }), visit('v', 'a', FRI, { time: '18:30' }), visit('w', 'a', SAT)] })
    const left = leftIn(s, 'a', FRI)
    expect([left.tasks, left.visits.map((v) => v.id)]).toEqual([1, ['v', 'w']])
    expect(wordsFor({ lang: 'en', view: viewFor(s, ana), today: FRI }).visitDays(left.visits)).toBe('today, 6:30 PM and Sat, Jan 9')
    expect(leftIn(world({ orders: [job('a')] }), 'a', FRI)).toEqual({ tasks: 0, visits: [] })
    // Closed, its visits are of nobody, and they come back with it.
    const done = run(s, ana, FRI, { do: 'moveOrder', id: 'a', to: 'done', day: FRI })
    expect(scheduleOf(viewFor(done, ana), FRI).map((v) => v.id)).toEqual(['r'])
    expect(scheduleOf(viewFor(run(done, ana, FRI, { do: 'moveOrder', id: 'a', to: 'working', day: FRI }), ana), FRI).map((v) => v.id)).toEqual(['r', 'v', 'w'])
  })
  it('says why a late job is late, in the days of the company', () => {
    const note = (day: Day, data: object, time = '17:00') => ({ id: day, job: 'a', by: 'max', at: `${day}T${time}:00.000Z`, kind: 'event' as const, text: '', data: data as never, private: false, unseen: false })
    const notes = [note('2026-12-05', { code: 'hold', hold: 'We need the tile', why: 'material', check: null }), note('2026-12-17', { code: 'hold', hold: '' }, '03:00')]
    const says = (zone: Zone, more: Partial<Order> = {}, all = notes) => { const s = world({ orders: [job('a', { due: '2027-01-02', ...more })], notes: all }, zone), view = viewFor(s, ana); return wordsFor({ lang: 'en', view, today: FRI }).wasHeld(view.orders[0]) }
    expect(says('America/New_York')).toBe('On hold Dec 5 to Dec 16: material. We need the tile')
    expect(says('America/Puerto_Rico')).toBe('On hold Dec 5 to Dec 16: material. We need the tile')
    expect(says('America/New_York', { due: TUE })).toBeNull()
    expect(says('America/New_York', { due: null })).toBeNull()
    expect(says('America/New_York', {}, [])).toBeNull()
  })
})

describe('two people at once', () => {
  const s = world({ orders: [job('a', { due: TUE })], notes: [], tasks: [task('t', null, { who: 'ana', due: MON })] })
  it('refuses a date over one that this person never saw, and takes the same one again', () => {
    const set = (due: Day, ...from: (Day | null)[]): Action => ({ do: 'setDue', id: 'a', due, why: 'weather', from })
    const mine = run(s, max, FRI, set('2027-01-20', TUE))
    expect(problem(mine, ana, FRI, set(SAT, TUE))).toBe('changed')
    expect(problem(mine, max, FRI, set('2027-01-20', TUE))).toBeNull()
    expect(problem(mine, ana, FRI, set(MON, '2027-01-20'))).toBeNull()
    expect(problem(s, ana, FRI, set(SAT, null))).toBe('changed')
  })
  it('does the same for a to-do', () => {
    const old = { what: 'Task t', who: 'ana', due: MON }, next = { ...old, due: SAT }
    const save = (todo: typeof old, ...from: (typeof old)[]): Action => ({ do: 'saveTodo', id: 't', todo, from })
    const moved = run(s, ana, FRI, save(next, old))
    expect(problem(moved, ana, FRI, save({ ...old, what: 'Other' }, old))).toBe('changed')
    expect(problem(moved, ana, FRI, save(next, old))).toBeNull()
    expect(problem(moved, ana, FRI, save(old, next))).toBeNull()
  })
  it('saves a second try with something else when only the answer to the first one was lost', () => {
    const set = (due: Day, ...from: Day[]): Action => ({ do: 'setDue', id: 'a', due, why: 'weather', from })
    const lost = run(s, ana, FRI, set('2027-01-20', TUE, '2027-01-20'))
    expect(get(run(lost, ana, FRI, set('2027-01-25', TUE, '2027-01-20', '2027-01-25')), 'a').due).toBe('2027-01-25')
    expect(problem(run(lost, max, FRI, set('2027-01-22', '2027-01-20')), ana, FRI, set('2027-01-25', TUE, '2027-01-20', '2027-01-25'))).toBe('changed')
    const old = { what: 'Task t', who: 'ana', due: MON }, one = { ...old, what: 'One' }, two = { ...old, what: 'Two' }
    const save = (todo: typeof old, ...from: (typeof old)[]): Action => ({ do: 'saveTodo', id: 't', todo, from })
    expect(run(s, ana, FRI, save(one, old, one), save(two, old, one, two)).tasks[0].what).toBe('Two')
  })
  it('does not move a visit back when somebody else moved it while this form was open', () => {
    const open = { day: SAT, time: '09:00', plan: '' }, with_ = world({ orders: [job('a')], visits: [visit('v', 'a', SAT, { time: '09:00' })] })
    const plan = (next: Partial<typeof open>, ...from: (typeof open)[]): Action => ({ do: 'planVisit', id: 'v', visit: { ...open, ...next, job: 'a', people: null }, from })
    const moved = run(with_, max, FRI, plan({ day: TUE }, open))
    expect(problem(moved, ana, FRI, plan({ plan: 'Bring the ladder' }, open))).toBe('changed')
    expect(problem(moved, ana, FRI, plan({ time: '10:00', day: TUE }, { ...open, day: TUE }))).toBeNull()
    // The same again after a lost answer, another one after it, and its undo.
    expect(run(moved, max, FRI, plan({ day: TUE }, open)).visits).toEqual(moved.visits)
    expect(run(moved, max, FRI, plan({ day: MON }, open, { ...open, day: TUE })).visits[0].day).toBe(MON)
    expect(run(moved, max, FRI, plan({}, { ...open, day: TUE })).visits[0].day).toBe(SAT)
    // A change of people alone says nothing about the day.
    expect(run(run(with_, max, FRI, { ...plan({}, open), visit: { ...open, job: 'a', people: ['ben', 'eva'] } } as Action), ana, FRI, plan({ plan: 'x' }, open)).visits[0]).toMatchObject({ plan: 'x', people: ['ben', 'eva'] })
  })
  it('keeps the date of the job when an approval says nothing about it', () => {
    const e: Estimate = { id: 'e', job: 'a', number: 'E2027-001', what: 'x', amount: 1, taxRate: null, sent: FRI, answer: null, answered: null, who: '', ...NEW }
    const waits = world({ orders: [job('a', { quote: true, due: '2027-01-20' })], estimates: [e] })
    const yes = (more: object) => get(run(waits, ana, FRI, { do: 'answerEstimate', id: 'e', answer: 'approved', day: FRI, who: '', ...more }), 'a')
    expect(yes({})).toMatchObject({ due: '2027-01-20', first: '2027-01-20', started: FRI })
    expect(yes({ due: MON })).toMatchObject({ due: MON, first: MON })
    expect(yes({ due: null })).toMatchObject({ due: null, first: null })
  })
  it('takes the last words of a new job that is sent again, until somebody works on it', () => {
    const add = (more = {}, tasks = [{ id: 'x', what: 'One' }]): Action => ({ do: 'addOrder', id: 'n', order: { number: '7', place: 'p1', title: 'New', about: '', issued: FRI, due: MON, crew: ['ben'], urgent: false, limit: null, note: '', quote: false, ...more }, tasks })
    const once = run(world(), ana, FRI, add()), again = run(once, ana, FRI, add({ due: TUE, quote: true }, [{ id: 'x', what: 'One' }, { id: 'y', what: 'Two' }]))
    expect(get(again, 'n')).toMatchObject({ due: TUE, first: TUE, quote: true })
    expect([again.tasks.map((t) => t.what), again.orders.length, again.notes.length]).toEqual([['One', 'Two'], 1, 1])
    const worked = run(once, ben, FRI, { do: 'setTask', id: 'x', done: true })
    expect(run(worked, ana, FRI, add({ due: TUE }))).toEqual(worked)
  })
})

describe('the reason to move a date', () => {
  const s = (zone: Zone = 'America/New_York') => world({ orders: [job('a', { due: '2027-01-20' })], notes: [{ id: 'n', job: 'a', by: 'ana', at: '2027-01-02T17:00:00.000Z', kind: 'event', text: '', data: { code: 'created' }, private: false, unseen: false }] }, zone)
  const set = (due: Day | null, why: 'weather' | null = null): Action => ({ do: 'setDue', id: 'a', due, why })
  it('cannot be skipped with one day earlier first, also on a weekend', () => {
    for (const day of [FRI, SAT]) {
      const earlier = run(s(), max, day, set('2027-01-19'))
      expect(problem(earlier, ana, day, set('2027-01-25'))).toBe('reason')
      expect(problem(earlier, ana, day, set(null))).toBe('reason')
      // Back to where the day began is no news for the customer.
      expect(problem(earlier, ana, day, set('2027-01-20'))).toBeNull()
      expect(problem(run(s(), max, day, set('2027-01-25', 'weather')), max, day, set('2027-01-26'))).toBeNull()
    }
  })
  it('counts the day of the company: the same instant is two days in two zones', () => {
    const first = Date.parse('2027-01-09T05:30:00Z'), then = Date.parse('2027-01-09T06:30:00Z')
    const says = (zone: Zone) => {
      const one = act(s(zone), max, set('2027-01-19'), nowFor(s(zone), first))
      if (!one.ok) throw new Error(one.problem)
      const two = act(one.state, max, set('2027-01-20'), nowFor(s(zone), then))
      return two.ok ? null : two.problem
    }
    // In Chicago the day changed in between, so the promise was already the 19th. Max himself may still take his own change back on the same day.
    expect([says('America/New_York'), says('America/Chicago')]).toEqual([null, 'reason'])
  })
})

describe('clashes and lists', () => {
  const two = (more: Partial<Order> = {}) => world({ orders: [job('a'), job('b', { place: 'p2', ...more })], visits: [visit('v', 'a', SAT, { time: '10:00' }), visit('w', 'b', SAT, { time: '10:00' })] })
  it('counts only jobs that are open, and names the other one on each visit', () => {
    for (const stage of ['done', 'cancelled'] as const) expect(clashes(two({ stage, closed: FRI }), FRI)).toEqual([])
    expect(clashes(two({ stage: 'review' }), FRI)).toHaveLength(1)
    const view = viewFor(two(), max), [c] = clashesOf(view, 'a', FRI), w = wordsFor({ lang: 'en', view, today: FRI })
    expect([w.clashAt(c, 'v'), w.clashAt(c, 'w')]).toEqual(['Ben also has Job b at that time', 'Ben also has Job a at that time'])
    expect(clashesOf(viewFor(two(), ben), 'a', FRI)).toEqual([])
    const step = (id: string) => nextStep(view, view.orders.find((o) => o.id === id)!, FRI)!.step
    expect([step('a'), step('b')]).toEqual([{ do: 'plan', visit: 'v' }, { do: 'plan', visit: 'w' }])
  })
  it('asks if a small job without tasks is ready after its visit', () => {
    const s = world({ orders: [job('a', { due: FRI, begun: FRI })], visits: [visit('v', 'a', FRI, { report: 'Fixed', by: 'ben' })] })
    expect(both(s, FRI)).toEqual(['Due today. Visit done. Is the job finished?', 'Para hoy. Visita hecha. ¿Damos el trabajo por terminado?'])
    expect(nextStep(viewFor(s, ana), viewFor(s, ana).orders[0], FRI)!.step.do).toBe('done')
    // Over the weekend it still does. After three days somebody has to plan again.
    expect([dates(s, MON)[0], dates(s, TUE)[0]]).toEqual(['*3 days late. Visit done. Is the job finished?', '*4 days late. No visit planned'])
  })
  it('keeps the date of finished work in sight', () => {
    const s = (due: Day | null) => needs(world({ orders: [job('a', { stage: 'review', due })] }), FRI)
    expect([s(SAT), s('2027-01-05'), s(null)]).toEqual([['Check the finished work. Due tomorrow'], ['Check the finished work. Was due Jan 5'], ['Check the finished work']])
  })
  it('puts the jobs that wait for an estimate last in the list of a person', () => {
    const s = world({ orders: [job('wait', { quote: true, due: FRI }), job('late', { due: '2027-01-02' }), job('none')] })
    expect(todayOf(viewFor(s, ben), FRI).jobs.map((o) => o.id)).toEqual(['late', 'none', 'wait'])
  })
  it('never hides one line behind a button', () => expect([0, 6, 7, 8, 20].map(shownOf)).toEqual([0, 6, 7, 6, 6]))
  it('says in a list if a visit comes', () => {
    const says = (o: Partial<Order>, visits: Visit[] = []) => { const view = viewFor(world({ orders: [job('a', o)], visits }), ana); return wordsFor({ lang: 'en', view, today: FRI }).planned(view.orders[0]) }
    expect([says({}), says({}, [visit('v', 'a', SAT)]), says({}, [visit('v', 'a', FRI)]), says({ quote: true }), says({ holdWhy: 'other' }), says({ stage: 'review' })]).toEqual(['No visit planned', 'Visit Sat, Jan 9', 'Visit today', null, null, null])
  })
  it('gives back to its maker each to-do of somebody else, and for a week after it is done', () => {
    const tasks = [task('later', null, { who: 'ben', due: '2027-02-20' }), task('none', null, { who: 'ben' }), task('own', null, { who: 'ana' }), task('done', null, { who: 'eva', done: '2027-01-03' }), task('old', null, { who: 'eva', done: '2026-12-20' }), task('his', null, { who: 'ben', by: 'max' })]
    const given = (me: Person) => todayOf(viewFor(world({ tasks, orders: [job('a')] }), me), FRI).given.map((t) => t.id)
    expect([given(ana), given(max), given(ben)]).toEqual([['later', 'none', 'done'], ['his'], []])
  })
  it('shows to the owners the to-do of an owner who left', () => {
    const zoe = who('zoe', 'owner'), tasks = [task('t', null, { who: 'zoe', by: 'zoe' })]
    const sees = (active: boolean, me: Person) => viewFor(world({ people: [ana, max, { ...zoe, active }], tasks }), me).tasks.length
    expect([sees(true, ana), sees(false, ana), sees(false, max)]).toEqual([0, 1, 0])
  })
})

describe('the lines about prices, by link and by hand', () => {
  const e = (more: Partial<Estimate>): Estimate => ({ id: 'e', job: 'a', number: 'E2027-001', what: '', amount: 100, taxRate: null, sent: FRI, answer: null, answered: null, who: '', ...NEW, ...more })
  const s = (more: Partial<Estimate>, o: Partial<Order> = { quote: true }) => world({ orders: [job('a', o)], estimates: [e(more)] })
  const says = (x: State, lang: 'en' | 'es' = 'en', day = FRI) => { const v = viewFor(x, ana), w = wordsFor({ lang, view: v, today: day }), n = nextStep(v, v.orders[0], day); return [needsOf(v, day).map((l) => w.sentence(w.needLine(l)))[0], w.notesOf(v.orders[0]).status, n && w.step(n.step)] }
  it('says each one once: in the list, under Status and in the main button', () => {
    expect(says(s({ answer: 'changes', answered: FRI, said: 'Two coats' }))).toEqual(['Make the new price for E2027-001', 'They asked for a change in E2027-001', 'Make a new price'])
    expect(says(s({ answer: 'changes', answered: FRI, said: 'Two coats' }), 'es')).toEqual(['Haz el precio nuevo de E2027-001', 'Pidieron un cambio en E2027-001', 'Hacer precio nuevo'])
    expect(says(s({ answer: 'declined', answered: FRI }))).toEqual(['They declined the estimate', 'They declined the estimate', 'Make a new price'])
    expect(says(s({ until: '2027-01-07' }))).toEqual(['Estimate E2027-001 expired', 'Estimate E2027-001 expired', 'Make a new price'])
    expect(says(s({ until: '2027-01-07' }), 'es')).toEqual(['Venció el estimado E2027-001', 'Venció el estimado E2027-001', 'Hacer precio nuevo'])
    // The deposit is about money, so it has its own line beside the one about the work.
    const asks = s({ answer: 'approved', answered: FRI, deposit: 40 }, { quote: true, started: FRI })
    expect([needs(asks, FRI), says(asks)[2]]).toEqual([['Plan the first visit', 'Ask for the $40.00 deposit'], 'Ask for the deposit'])
    expect(needs(asks, FRI, 'en', max)).toEqual(['Plan the first visit'])
  })
  it('puts the news of a customer first, and only until an owner opens it', () => {
    const news = s({ answer: 'changes', answered: FRI, said: 'Two\ncoats', linkAt: '2027-01-08T10:00:00.000Z', unseen: true })
    expect(needsOf(viewFor(news, ana), FRI).map((n) => n.why)).toEqual(['reply'])
    expect(says(news)[0]).toBe('They want a change in E2027-001: “Two coats”')
    expect(says(s({ answer: 'approved', answered: FRI, who: 'Rose', unseen: true }, { quote: true, started: FRI }))[0]).toBe('Rose approved E2027-001 for $100.00')
    // Once the job is done, the bill comes first.
    expect(says(s({ answer: 'approved', answered: FRI, who: 'Rose', unseen: true }, { quote: true, started: FRI, stage: 'done', closed: FRI })).join()).not.toMatch(/Rose approved/)
    expect(needsOf(viewFor(news, max), FRI)).toEqual([])
    expect(needsOf(viewFor(run(news, ana, FRI, { do: 'seeAnswer', id: 'e' }), ana), FRI).map((n) => n.why)).toEqual(['changes'])
  })
  it('tells who runs the work what the crew wrote, until one of them reads it', () => {
    const start = world({ orders: [job('a', { due: TUE, crew: ['ben'] })], visits: [visit('v', 'a', TUE)] })
    const says = (state: State, id: string, text: string) => run(state, ben, FRI, { do: 'comment', id, job: 'a', text, private: false })
    const asked = says(says(start, 'c1', 'I am here'), 'c2', 'What color\nis the grout?')
    for (const me of [ana, max]) expect(needs(asked, FRI, 'en', me)[0]).toBe('Ben wrote: “What color is the grout?”')
    expect(needs(asked, FRI, 'es')[0]).toBe('Ben escribió: “What color is the grout?”')
    const need = needsOf(viewFor(asked, ana), FRI)[0]
    expect(wordsFor({ lang: 'en', view: viewFor(asked, ana), today: FRI }).needLine(need).to).toBe('job-a-note-c2')
    // The crew does not learn who has read it, and cannot say that it was read.
    expect(viewFor(asked, ben).notes.some((n) => n.unseen)).toBe(false)
    expect(problem(asked, ben, FRI, { do: 'seeComments', id: 'a' })).toBe('notAllowed')
    for (const me of [ana, max]) expect(needs(run(asked, me, FRI, { do: 'seeComments', id: 'a' }), FRI)).toEqual(needs(start, FRI))
    // What an owner or a manager writes is not news for them, and a comment that is gone is not either.
    expect(needs(run(start, max, FRI, { do: 'comment', id: 'c', job: 'a', text: 'Go at 9', private: false }), FRI)).toEqual(needs(start, FRI))
    expect(needs(run(asked, ben, FRI, { do: 'removeComment', id: 'c2' }), FRI)[0]).toBe('Ben wrote: “I am here”')
  })
  it('counts as read only the comments that were on the screen, and only of that job', () => {
    const say = (id: string, of = 'a'): Action => ({ do: 'comment', id, job: of, text: `Words ${id}`, private: false })
    const s = run(run(world({ orders: [job('a', { crew: ['ben'] }), job('b', { crew: ['ben'] })] }), ben, FRI, say('c1'), say('c2'), say('c3'), say('d1', 'b')), ana, FRI, { do: 'comment', id: 'own', job: 'a', text: 'Only owners', private: true })
    const unread = (state: State) => state.notes.filter((n) => n.unseen).map((n) => n.id), read = (...notes: string[]): Action => ({ do: 'seeComments', id: 'a', notes })
    for (const me of [ana, max]) {
      expect(unread(run(s, me, FRI, read('c3')))).toEqual(['c1', 'c2', 'd1'])
      // Today goes on with the last one that nobody read.
      expect(needsOf(viewFor(run(s, me, FRI, read('c3')), me), FRI).flatMap((n) => (n.why === 'comment' ? [n.note] : []))).toEqual(expect.arrayContaining(['c2', 'd1']))
      expect(unread(run(s, me, FRI, read('c1', 'c3'), read('c1')))).toEqual(['c2', 'd1'])
      // One of another job, one that is gone, and none.
      for (const a of [read('d1'), read('gone'), read('own'), read()]) expect(run(s, me, FRI, a).notes).toEqual(s.notes)
      // A page from before this does not say which ones.
      expect(unread(run(s, me, FRI, { do: 'seeComments', id: 'a' }))).toEqual(['d1'])
    }
    expect(problem(s, ben, FRI, read('c1'))).toBe('notAllowed')
    expect(viewFor(run(s, max, FRI, read('c3')), ben).notes.some((n) => n.unseen)).toBe(false)
  })
  it('says when the customer got a reminder of a late invoice', () => {
    const says = (shared: string | null) => needs(world({ orders: [job('a', { stage: 'done', closed: '2026-12-01' })], invoices: [{ id: 'i', job: 'a', number: '2027-001', what: '', amount: 50, taxRate: null, sent: '2026-12-01', due: '2027-01-04', void: false, ...BILL }], links: [{ id: 'l', key: 'k', estimate: null, invoice: 'i', shared, opened: null, off: false }] }), FRI)
    expect(says(null)).toEqual(['*Collect $50.00. It was due Jan 4'])
    expect(says('2026-12-01T15:00:00.000Z')).toEqual(['*Collect $50.00. It was due Jan 4'])
    expect(says('2027-01-07T15:00:00.000Z')).toEqual(['*Collect $50.00. It was due Jan 4. Reminder shared Jan 7'])
  })
  it('says which visit the main button changes', () => {
    const w = (day: Day, lang: 'en' | 'es' = 'en') => wordsFor({ lang, view: viewFor(world({ orders: [job('a')], visits: [visit('v', 'a', day)] }), ana), today: FRI }).step({ do: 'plan', visit: 'v' })
    expect([w(FRI), w(MON), w(FRI, 'es'), w(MON, 'es')]).toEqual(['Change today’s visit', 'Change Jan 11 visit', 'Cambiar visita de hoy', 'Cambiar visita del 11 ene'])
  })
  it('says how long a visit is, and what is left to bill', () => {
    const w = wordsFor({ lang: 'en', view: viewFor(world(), ana), today: FRI }), es = wordsFor({ lang: 'es', view: viewFor(world(), ana), today: FRI })
    expect([w.hours({ time: '09:00', minutes: 120 }), w.hours({ time: '10:00', minutes: 120 }), w.hours({ time: '09:00', minutes: null })].map((x) => x.replace(/\s/g, ' '))).toEqual(['9:00 to 11:00 AM', '10:00 AM to 12:00 PM', '9:00 AM'])
    expect(es.hours({ time: '09:00', minutes: 120 })).toMatch(/^9:00 a 11:00\sa\.\s?m\.$/)
    const done = world({ orders: [job('a', { stage: 'done', closed: FRI })], estimates: [e({ answer: 'approved', answered: FRI })], invoices: [{ id: 'd', job: 'a', number: '2027-001', what: '', amount: 40, taxRate: null, sent: FRI, due: MON, void: false, ...BILL, kind: 'deposit' }] })
    expect(needs({ ...done, payments: [{ id: 'p', invoice: 'd', day: FRI, amount: 40, how: '' }] }, FRI)).toEqual(['Bill the remaining $60.00'])
  })
})

describe('the page of a job', () => {
  const note = (o: Partial<Order>, more: Partial<State> = {}, me = ana, day = FRI) => { const v = viewFor(world({ orders: [job('a', o)], ...more }), me); return wordsFor({ lang: 'en', view: v, today: day }).notesOf(v.orders[0]) }
  it('says each fact in one row, and not what the row of the status or of the crew already says', () => {
    expect(note({ due: TUE, crew: [] })).toEqual({ status: null, date: null })
    expect(note({ due: FRI, crew: [] }, {}, ana, MON)).toEqual({ status: null, date: { text: '3 days late', bad: true } })
    expect(note({ due: TUE, holdWhy: 'material', holdCheck: FRI })).toEqual({ status: 'Check today', date: null })
    expect(note({ due: FRI, holdWhy: 'material', holdCheck: SAT }, {}, ana, MON)).toEqual({ status: 'Check was due Jan 9', date: { text: '3 days late', bad: true } })
    expect(note({ due: '2027-03-01', holdWhy: 'material', holdCheck: FRI })).toEqual({ status: 'Check today', date: null })
    expect(note({ due: TUE, stage: 'review' })).toEqual({ status: null, date: null })
    expect(note({ quote: true }).status).toBe('Create the estimate')
    expect(note({ due: TUE }).date?.text).toBe('No visit planned')
    expect(note({ due: FRI }, { visits: [visit('v', 'a', FRI, { time: '18:30' })] })).toEqual({ status: null, date: { text: 'Visit today, 6:30 PM', bad: false } })
    expect(note({ due: FRI }, {}, ben, MON)).toEqual({ status: null, date: null })
  })
})
