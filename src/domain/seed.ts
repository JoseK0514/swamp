import { freeze } from './freeze.ts'
import { addDays, dayOf } from './time.ts'
import type { Day, Estimate, Event, File, Folder, Invoice, Link, Note, Order, State, Task, Zone } from './types.ts'

// Made-up people, places, jobs and amounts for the example preview. Nothing here comes from a real business.

const ENGLISH = { email: null, lang: 'en' as const }
const HERE: Zone = 'America/Chicago', THERE: Zone = 'America/Phoenix'
/** The two companies of the example, each one on its own day. */
export const examples = (at: number): Record<'main' | 'other', State> => ({ main: seed(dayOf(at, HERE)), other: seedOther(dayOf(at, THERE)) })

export function seed(today: Day): State {
  const d = (n: number) => addDays(today, n)
  const year = d(-60).slice(0, 4)
  const order = (id: string, number: string, place: string, title: string, issued: number, due: number | null, crew: string[], more: Partial<Order> = {}): Order =>
    ({ id, number, place, title, about: '', issued: d(issued), due: due === null ? null : d(due), first: due === null ? null : d(due), crew, quote: false, started: null, begun: null, stage: 'open', closed: null, hold: '', holdWhy: null, holdCheck: null, urgent: false, limit: null, note: '', settled: null, ...more })
  const task = (job: string, position: number, what: string, done?: number, doneBy = 'marta'): Task => ({ id: `${job}-t${position}`, job, position, what, done: done === undefined ? null : d(done), doneBy: done === undefined ? null : doneBy, who: null, due: null, by: null })
  const next = (job: string, position: number, what: string, who: string | null, due: number): Task => ({ ...task(job, position, what), who, due: d(due) })
  const todo = (id: string, by: string, who: string, what: string, due: number | null): Task => ({ id, job: null, position: 0, what, done: null, doneBy: null, who, due: due === null ? null : d(due), by })
  /** Central time in winter. In summer it reads one hour later, still on the same day. */
  const at = (day: number, time: string) => new Date(`${d(day)}T${time}:00-06:00`).toISOString()
  let n = 0
  const comment = (job: string, by: string, day: number, time: string, text: string, secret = false): Note => ({ id: `n${++n}`, job, by, at: at(day, time), kind: 'comment', text, data: null, private: secret, unseen: false })
  const event = (job: string, by: string, day: number, time: string, data: Event, secret = false): Note => ({ id: `n${++n}`, job, by, at: at(day, time), kind: 'event', text: '', data, private: secret, unseen: false })
  const file = (id: string, job: string | null, folder: Folder, name: string, type: string, size: number, by: string, day: number, secret = false): File => ({ id, job, folder, name, type, size, by, at: at(day, '15:20'), private: secret, ready: true })
  const invoice = (id: string, job: string, n: number | null, what: string, amount: number, sent: number | null, more: Partial<Invoice> = {}): Invoice =>
    ({ id, job, kind: 'work', number: n ? `${year}-${String(n).padStart(3, '0')}` : null, what, amount, taxRate: 7, sent: sent === null ? null : d(sent), due: sent === null ? null : d(sent + 30), void: false, closed: null, paper: null, ...more })
  const estimate = (id: string, job: string, n: number, what: string, amount: number, sent: number, answer: Estimate['answer'], answered: number | null, who = ''): Estimate =>
    ({ id, job, number: `E${year}-${String(n).padStart(3, '0')}`, what, amount, taxRate: 7, sent: d(sent), answer, answered: answered === null ? null : d(answered), who, until: d(sent + 30), deposit: null, replaces: [], said: '', linkAt: null, unseen: false, paper: null })
  /** A made-up key that everybody can read here. A real one is 32 random letters. */
  const link = (n: number, paper: Pick<Link, 'estimate'> | Pick<Link, 'invoice'>, shared: number): Link => ({ id: `l${n}`, key: String(n).padStart(32, '0'), estimate: null, invoice: null, ...paper, shared: at(shared, '10:45'), opened: null, off: false })
  const s: State = {
    settings: [{ id: 'main', company: 'Example Repair Co.', contact: '1 Example St, Kansas City, MO 64105', zone: HERE, state: 'MO', taxName: 'Sales tax', taxRate: 7, payDays: 30, phone: '816-555-0100', legal: '', howToPay: 'Zelle to 816-555-0100, or a check to Example Repair Co.' }],
    people: [
      { id: 'elena', name: 'Elena Rosado', email: 'elena@example.com', role: 'owner', active: true },
      { id: 'marta', name: 'Marta Kowalski', email: 'marta@example.com', role: 'crew', active: true },
      { id: 'ivan', name: 'Iván Soto', email: 'ivan@example.com', role: 'crew', active: true },
      { id: 'noel', name: 'Noel Bennett', email: null, role: 'crew', active: true },
      { id: 'dana', name: 'Dana Whitfield', email: 'dana@example.com', role: 'manager', active: true },
    ],
    places: [
      { id: 'faro', name: 'Sample Bakery', town: 'Kansas City', state: 'MO', zip: '64108', address: '14 Example St', contact: 'Rose, manager', phone: '816-555-0114', active: true, ...ENGLISH },
      { id: 'norte', name: 'Example Pharmacy', town: 'Overland Park', state: 'KS', zip: '66210', address: '220 Sample Ave', contact: 'Luis', phone: '913-555-0126', active: true, ...ENGLISH },
      { id: 'brisa', name: 'Test Kitchen Café', town: 'Independence', state: 'MO', zip: '64050', address: '8 Test Rd', contact: 'Anna, morning shift', phone: '816-555-0139', active: true, email: 'anna@example.com', lang: 'es' },
      { id: 'colmena', name: 'Model Office Park', town: 'Olathe', state: 'KS', zip: '66061', address: '300 Model Pkwy, Floor 3', contact: 'Front desk', phone: '913-555-0141', active: true, ...ENGLISH },
    ],
    orders: [
      order('o1', 'A-1042', 'faro', 'Replace broken kitchen tiles', -37, -7, ['marta', 'ivan'], { about: 'Six tiles next to the oven, and the grout at the entrance. Work after 6 p.m.', begun: d(-20), urgent: true, limit: 1800 }),
      order('o2', 'A-1047', 'norte', 'Repair front glass door', -16, 14, ['ivan'], { about: 'The door drags on the floor and doesn’t close by itself.', begun: d(-3), hold: 'Door closer', holdWhy: 'material', holdCheck: d(0), limit: 650 }),
      order('o3', 'A-1051', 'brisa', 'Paint front wall and sign', -9, 25, ['marta', 'noel'], { about: 'The customer approved the outside color. Bring the 12 ft ladder.', quote: true, started: d(-5), first: d(20), limit: 3200, note: 'The customer asked about a second sign.' }),
      order('o4', 'A-1053', 'colmena', 'Install hallway lights', -4, 11, ['ivan', 'noel'], { about: 'Eight lights. The material is already at the office.' }),
      order('o5', 'A-1054', 'faro', 'Clear kitchen sink drain', -1, 6, [], { urgent: true }),
      order('o11', 'A-1055', 'colmena', 'Divide the meeting room', -8, 16, ['marta'], { quote: true, about: 'Drywall partition with a door. The customer wants to approve it first.' }),
      order('o12', '', 'brisa', 'Repair patio roof', -2, null, [], { quote: true }),
      order('o6', 'A-1038', 'norte', 'Replace water-stained ceiling tiles', -28, 2, ['marta'], { begun: d(-8), stage: 'review', limit: 900 }),
      order('o7', 'A-1031', 'colmena', 'New locks for two offices', -41, -11, ['ivan'], { stage: 'done', begun: d(-12), closed: d(-12), limit: 480 }),
      order('o8', 'A-1026', 'brisa', 'Seal dining room windows', -58, -28, ['marta'], { stage: 'done', begun: d(-40), closed: d(-40), limit: 1100 }),
      order('o9', 'A-1029', 'faro', 'Fix entrance ramp', -52, -22, ['noel', 'ivan'], { stage: 'done', begun: d(-27), closed: d(-25), limit: 2400 }),
      order('o10', 'A-1019', 'norte', 'Replace bathroom faucet', -75, -45, ['ivan'], { stage: 'done', begun: d(-59), closed: d(-59), limit: 300 }),
    ],
    tasks: [
      task('o1', 0, 'Remove the six broken tiles', -20), task('o1', 1, 'Level the floor', -20, 'ivan'), task('o1', 2, 'Install new tiles', -6), next('o1', 3, 'Grout at the entrance', 'marta', 0),
      task('o2', 0, 'Adjust hinges', -3, 'ivan'), next('o2', 1, 'Replace the door closer', 'ivan', 4),
      next('o3', 0, 'Wash and scrape the front wall', 'marta', 2), next('o3', 1, 'Two coats of paint', 'noel', 5), task('o3', 2, 'Paint the sign frame'),
      next('o4', 0, 'Take down old lights', 'ivan', 0), task('o4', 1, 'Install eight lights'), next('o4', 2, 'Test the switches', null, 6),
      task('o11', 0, 'Build the wall'), task('o11', 1, 'Hang the door'), task('o11', 2, 'Paint'),
      task('o6', 0, 'Remove damaged ceiling tiles', -8), task('o6', 1, 'Install new ceiling tiles', -2),
      task('o7', 0, 'Replace two locks', -12, 'ivan'), task('o7', 1, 'Hand over the keys', -12, 'ivan'),
      task('o8', 0, 'Seal four windows', -40), task('o9', 0, 'Break up and pour concrete', -27, 'noel'), task('o9', 1, 'Paint the lines', -25, 'ivan'), task('o10', 0, 'Replace the faucet', -59, 'ivan'),
      todo('d1', 'elena', 'elena', 'Renew the liability insurance', 5), todo('d2', 'dana', 'ivan', 'Take the van for service', 9),
    ],
    visits: [
      { id: 'v1', job: 'o1', day: d(-20), time: '18:30', people: ['marta', 'ivan'], plan: '', report: 'Took out the broken tiles and leveled the floor. We still need to buy the tile.', by: 'marta', was: {}, minutes: null, coming: [] },
      { id: 'v2', job: 'o1', day: d(-6), time: '18:30', people: ['marta'], plan: '', report: 'Tiles are in. They need to dry before the grout.', by: 'marta', was: {}, minutes: null, coming: [] },
      { id: 'v3', job: 'o1', day: d(0), time: '18:30', people: ['marta', 'ivan'], plan: 'Finish the grout at the entrance', report: null, by: null, was: {}, minutes: null, coming: [] },
      { id: 'v4', job: 'o2', day: d(-3), time: '09:00', people: ['ivan'], plan: '', report: 'Hinges adjusted. The door closer is broken and has to be ordered.', by: 'ivan', was: {}, minutes: null, coming: [] },
      { id: 'v5', job: 'o3', day: d(2), time: '07:00', people: ['marta', 'noel'], plan: 'Wash and scrape. Paint if it doesn’t rain.', report: null, by: null, was: { marta: { day: d(1), time: '09:00', place: null } }, minutes: null, coming: [] },
      { id: 'v9', job: 'o11', day: d(-7), time: '15:00', people: ['marta'], plan: '', report: 'Measured the room: 14 ft of wall. The door goes on the left.', by: 'marta', was: {}, minutes: null, coming: [] },
      { id: 'v6', job: 'o4', day: d(0), time: '10:00', people: ['ivan'], plan: 'Take down the old ones and install the first four', report: null, by: null, was: {}, minutes: null, coming: [] },
      { id: 'v10', job: 'o4', day: d(2), time: '07:00', people: ['ivan', 'noel'], plan: 'Install the last four', report: null, by: null, was: {}, minutes: null, coming: [] },
      { id: 'v7', job: 'o6', day: d(-2), time: '08:00', people: ['marta'], plan: '', report: 'New ceiling tiles are up. The area is clean.', by: 'marta', was: {}, minutes: null, coming: [] },
      { id: 'v8', job: 'o7', day: d(-12), time: '13:00', people: ['ivan'], plan: '', report: 'Two locks replaced. Keys left at the front desk.', by: 'ivan', was: {}, minutes: null, coming: [] },
    ],
    photos: [],
    estimates: [
      estimate('e1', 'o3', 1, 'Front wall painting, 280 sq ft', 3150, -8, 'approved', -5, 'Anna, by phone'),
      estimate('e2', 'o11', 2, '14 ft drywall partition with door and paint', 2480, -6, null, null),
    ],
    invoices: [
      invoice('i1', 'o10', 11, 'Faucet replacement', 285, -57),
      invoice('i2', 'o8', 12, 'Sealing of four windows', 1150, -38),
      invoice('i3', 'o9', 13, 'Ramp repair', 2360, -22),
      invoice('i4', 'o6', null, 'Ceiling tile replacement', 840, null),
    ],
    payments: [
      { id: 'p1', invoice: 'i1', day: d(-30), amount: 304.95, how: 'Check 1180' },
      { id: 'p2', invoice: 'i3', day: d(-5), amount: 1200, how: 'Bank transfer' },
    ],
    refunds: [],
    links: [link(1, { estimate: 'e1' }, -8), link(2, { estimate: 'e2' }, -6), link(3, { invoice: 'i1' }, -57), link(4, { invoice: 'i2' }, -38), link(5, { invoice: 'i3' }, -22)],
    notes: [
      ...([['o1', -37], ['o2', -16], ['o3', -9], ['o4', -4], ['o5', -1], ['o11', -8], ['o12', -2], ['o6', -28], ['o7', -41], ['o8', -58], ['o9', -52], ['o10', -75]] as const).map(([job, day]) => event(job, 'elena', day, '09:10', { code: 'created' })),
      event('o1', 'elena', -21, '10:02', { code: 'crew', added: ['ivan'], removed: [] }),
      event('o1', 'marta', -20, '20:40', { code: 'visit', visit: 'v1', day: d(-20), tasks: ['Remove the six broken tiles', 'Level the floor'] }),
      event('o1', 'marta', -20, '20:40', { code: 'moved', from: 'todo', to: 'working' }),
      event('o1', 'marta', -19, '08:15', { code: 'hold', hold: 'We still need to buy the tile' }),
      comment('o1', 'marta', -19, '08:20', 'The old tile is 12 x 12. Who buys the new one?'),
      comment('o1', 'elena', -19, '11:05', 'I’ll buy it tomorrow and leave it at the bakery.'),
      event('o1', 'elena', -8, '12:30', { code: 'hold', hold: '' }),
      event('o1', 'marta', -6, '20:55', { code: 'visit', visit: 'v2', day: d(-6), tasks: ['Install new tiles'] }),
      comment('o1', 'elena', -3, '09:45', 'Rose asked to finish this week. Bill the grout separately.', true),
      comment('o1', 'ivan', -1, '16:10', 'I’ll bring the gray grout tomorrow at 6.'),
      event('o2', 'ivan', -3, '11:30', { code: 'visit', visit: 'v4', day: d(-3), tasks: ['Adjust hinges'] }),
      event('o2', 'ivan', -3, '11:30', { code: 'moved', from: 'todo', to: 'working' }),
      event('o2', 'ivan', -3, '11:35', { code: 'hold', hold: 'Door closer', why: 'material', check: d(0) }),
      comment('o2', 'ivan', -3, '11:36', 'I left the door locked with the bottom latch.'),
      event('o3', 'elena', -8, '10:00', { code: 'estimate', number: `E${year}-001`, total: 3370.5 }, true),
      event('o3', 'elena', -5, '14:12', { code: 'answer', number: `E${year}-001`, answer: 'approved' }, true),
      event('o3', 'elena', -5, '14:12', { code: 'moved', from: 'quote', to: 'todo' }),
      event('o11', 'elena', -6, '10:40', { code: 'estimate', number: `E${year}-002`, total: 2653.6 }, true),
      event('o3', 'dana', -1, '15:30', { code: 'due', from: d(20), to: d(25), why: 'weather' }),
      event('o6', 'marta', -2, '12:05', { code: 'moved', from: 'working', to: 'review' }),
      comment('o6', 'marta', -2, '12:06', 'I left two spare ceiling tiles in the pharmacy’s storage room.'),
    ],
    files: [
      file('f1', 'o1', 'plans', 'Kitchen measurements.pdf', 'application/pdf', 184_320, 'marta', -20),
      file('f2', 'o1', 'receipts', 'Tile receipt.pdf', 'application/pdf', 96_200, 'elena', -8, true),
      file('f3', 'o3', 'contracts', 'Approved estimate.pdf', 'application/pdf', 142_800, 'elena', -5, true),
      file('f4', 'o3', 'other', 'Front wall colors.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 58_300, 'elena', -5),
      file('f5', 'o11', 'plans', 'Meeting room plan.dwg', 'image/vnd.dwg', 1_310_720, 'marta', -7),
      file('f6', 'o11', 'permits', 'Building permit.pdf', 'application/pdf', 210_400, 'elena', -7),
      file('f7', null, 'permits', 'Business license.pdf', 'application/pdf', 320_500, 'elena', -40, true),
      file('f8', null, 'other', 'Blank visit sheet.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 21_900, 'elena', -40, true),
    ],
  }
  // Each finished paper keeps the copy of its day. All of them were the first of their job.
  const first = { ...s, estimates: [], invoices: [] }
  const finish = <T extends Estimate | Invoice>(d: T): T => (d.sent ? { ...d, paper: freeze(first, d) } : d)
  return { ...s, estimates: s.estimates.map(finish), invoices: s.invoices.map(finish) }
}

/** A second made-up company of the same owner. It repeats ids, a number and an email on purpose: nothing of one reaches the other. */
export function seedOther(today: Day): State {
  const s = seed(today)
  const [o1, o2] = s.orders
  return {
    ...s,
    settings: [{ id: 'main', company: 'Sample Painting Co.', contact: '2 Sample Ave, Mesa, AZ 85201\n480-555-0190', zone: THERE, state: 'AZ', taxName: 'Sales tax', taxRate: 6, payDays: 15, phone: '', legal: '', howToPay: '' }],
    people: [
      { id: 'elena', name: 'Elena Rosado', email: 'elena@example.com', role: 'owner', active: true },
      { id: 'marta', name: 'Pablo Ríos', email: 'pablo@example.com', role: 'crew', active: true },
    ],
    places: [{ id: 'faro', name: 'Example School', town: 'Mesa', state: 'AZ', zip: '85201', address: '30 Sample Ave', contact: 'Office', phone: '480-555-0177', active: true, ...ENGLISH }],
    orders: [
      { ...o1, place: 'faro', title: 'Paint the library', about: 'Two walls and the ceiling.', crew: ['marta'], begun: null, urgent: false },
      { ...o2, place: 'faro', title: 'Paint the gates', about: '', crew: [], begun: null, hold: '', holdWhy: null, holdCheck: null },
    ],
    tasks: [{ id: 'o1-t0', job: 'o1', position: 0, what: 'Cover the bookcases', done: null, doneBy: null, who: 'marta', due: today, by: null }],
    visits: [], estimates: [], invoices: [], payments: [], refunds: [], links: [], files: [],
    notes: [{ ...s.notes[0], id: 'n1' }],
  }
}
