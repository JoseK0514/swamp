import { addDays } from './time.ts'
import type { Day, Estimate, Invoice, Order, State } from './types.ts'

// Made-up people, places, jobs and amounts for the example preview. Nothing here comes from a real business.

export function seed(today: Day): State {
  const d = (n: number) => addDays(today, n)
  const year = d(-60).slice(0, 4)
  const order = (id: string, number: string, place: string, title: string, issued: number, crew: string[], more: Partial<Order> = {}): Order =>
    ({ id, number, place, title, about: '', issued: d(issued), days: 30, crew, quote: false, started: null, stage: 'open', closed: null, limit: null, note: '', ...more })
  const task = (job: string, position: number, what: string, done?: number, doneBy = 'marta') => ({ id: `${job}-t${position}`, job, position, what, done: done === undefined ? null : d(done), doneBy: done === undefined ? null : doneBy })
  const invoice = (id: string, job: string, n: number | null, what: string, amount: number, sent: number | null, more: Partial<Invoice> = {}): Invoice =>
    ({ id, job, number: n ? `${year}-${String(n).padStart(3, '0')}` : null, what, amount, taxRate: 11.5, sent: sent === null ? null : d(sent), due: sent === null ? null : d(sent + 30), void: false, ...more })
  const estimate = (id: string, job: string, n: number, what: string, amount: number, sent: number, answer: Estimate['answer'], answered: number | null, who = ''): Estimate =>
    ({ id, job, number: `E${year}-${String(n).padStart(3, '0')}`, what, amount, taxRate: 11.5, sent: d(sent), answer, answered: answered === null ? null : d(answered), who })
  return {
    settings: [{ id: 'main', company: 'Taller Ejemplo', contact: 'Calle Ejemplo 1, Arecibo\n787-555-0100', taxRate: 11.5, payDays: 30 }],
    people: [
      { id: 'elena', name: 'Elena Rosado', email: 'elena@example.com', role: 'owner', active: true },
      { id: 'marta', name: 'Marta Cruz', email: 'marta@example.com', role: 'crew', active: true },
      { id: 'ivan', name: 'Iván Soto', email: 'ivan@example.com', role: 'crew', active: true },
      { id: 'noel', name: 'Noel Vega', email: null, role: 'crew', active: true },
    ],
    places: [
      { id: 'faro', name: 'Panadería El Faro', town: 'Arecibo', address: 'Calle Ejemplo 14', contact: 'Rosa, gerente', phone: '787-555-0114', active: true },
      { id: 'norte', name: 'Farmacia Norte', town: 'Manatí', address: 'Ave. Muestra 220', contact: 'Luis', phone: '787-555-0126', active: true },
      { id: 'brisa', name: 'Café La Brisa', town: 'Dorado', address: 'Calle Prueba 8', contact: 'Ana, turno de mañana', phone: '787-555-0139', active: true },
      { id: 'colmena', name: 'Oficinas Colmena', town: 'Bayamón', address: 'Edificio Modelo, piso 3', contact: 'Recepción', phone: '787-555-0141', active: true },
    ],
    orders: [
      order('o1', 'A-1042', 'faro', 'Cambiar losas rotas en la cocina', -37, ['marta', 'ivan'], { about: 'Seis losas junto al horno y la lechada de la entrada. Trabajar después de las 6 p. m.', limit: 1800 }),
      order('o2', 'A-1047', 'norte', 'Reparar puerta de cristal del frente', -16, ['ivan'], { about: 'La puerta roza el piso y no cierra sola.', limit: 650 }),
      order('o3', 'A-1051', 'brisa', 'Pintar fachada y letrero', -9, ['marta', 'noel'], { about: 'Color exterior aprobado por el cliente. Llevar escalera de 12 pies.', quote: true, started: d(-5), limit: 3200, note: 'El cliente preguntó por un segundo letrero.' }),
      order('o4', 'A-1053', 'colmena', 'Instalar lámparas del pasillo', -4, ['ivan'], { days: 15, about: 'Ocho lámparas. El material ya está en la oficina.' }),
      order('o5', 'A-1054', 'faro', 'Destapar drenaje del fregadero', -1, [], { days: 7 }),
      order('o11', 'A-1055', 'colmena', 'Dividir la sala de reuniones', -8, ['marta'], { days: 20, quote: true, about: 'Pared en yeso con una puerta. El cliente tiene que aprobarlo primero.' }),
      order('o12', 'A-1056', 'brisa', 'Reparar techo de la terraza', -2, [], { quote: true }),
      order('o6', 'A-1038', 'norte', 'Reemplazar plafones con humedad', -28, ['marta'], { stage: 'review', limit: 900 }),
      order('o7', 'A-1031', 'colmena', 'Cerraduras de dos oficinas', -41, ['ivan'], { stage: 'done', closed: d(-12), limit: 480 }),
      order('o8', 'A-1026', 'brisa', 'Sellar ventanas del comedor', -58, ['marta'], { stage: 'done', closed: d(-40), limit: 1100 }),
      order('o9', 'A-1029', 'faro', 'Arreglar rampa de entrada', -52, ['noel', 'ivan'], { stage: 'done', closed: d(-25), limit: 2400 }),
      order('o10', 'A-1019', 'norte', 'Cambiar grifo del baño', -75, ['ivan'], { stage: 'done', closed: d(-59), limit: 300 }),
    ],
    tasks: [
      task('o1', 0, 'Quitar las seis losas rotas', -20), task('o1', 1, 'Nivelar el piso', -20, 'ivan'), task('o1', 2, 'Instalar losas nuevas', -6), task('o1', 3, 'Lechada de la entrada'),
      task('o2', 0, 'Ajustar bisagras', -3, 'ivan'), task('o2', 1, 'Cambiar el brazo de cierre'),
      task('o3', 0, 'Lavar y raspar la fachada'), task('o3', 1, 'Dos manos de pintura'), task('o3', 2, 'Pintar el marco del letrero'),
      task('o4', 0, 'Desmontar lámparas viejas'), task('o4', 1, 'Instalar ocho lámparas'), task('o4', 2, 'Probar interruptores'),
      task('o11', 0, 'Levantar la pared'), task('o11', 1, 'Instalar la puerta'), task('o11', 2, 'Pintar'),
      task('o6', 0, 'Quitar plafones dañados', -8), task('o6', 1, 'Instalar plafones nuevos', -2),
      task('o7', 0, 'Cambiar dos cerraduras', -12, 'ivan'), task('o7', 1, 'Entregar llaves', -12, 'ivan'),
      task('o8', 0, 'Sellar cuatro ventanas', -40), task('o9', 0, 'Romper y vaciar cemento', -27, 'noel'), task('o9', 1, 'Pintar líneas', -25, 'ivan'), task('o10', 0, 'Cambiar grifo', -59, 'ivan'),
    ],
    visits: [
      { id: 'v1', job: 'o1', day: d(-20), time: '18:30', people: ['marta', 'ivan'], plan: '', report: 'Se quitaron las losas rotas y se niveló el piso. Falta comprar la losa.', by: 'marta' },
      { id: 'v2', job: 'o1', day: d(-6), time: '18:30', people: ['marta'], plan: '', report: 'Losas instaladas. Hay que dejar secar antes de la lechada.', by: 'marta' },
      { id: 'v3', job: 'o1', day: d(0), time: '18:30', people: ['marta', 'ivan'], plan: 'Terminar la lechada de la entrada', report: null, by: null },
      { id: 'v4', job: 'o2', day: d(-3), time: '09:00', people: ['ivan'], plan: '', report: 'Bisagras ajustadas. El brazo de cierre está dañado y hay que pedirlo.', by: 'ivan' },
      { id: 'v5', job: 'o3', day: d(2), time: '07:00', people: ['marta', 'noel'], plan: 'Lavar y raspar. Pintar si no llueve.', report: null, by: null },
      { id: 'v9', job: 'o11', day: d(-7), time: '15:00', people: ['marta'], plan: '', report: 'Se midió la sala: 14 pies de pared. La puerta va a la izquierda.', by: 'marta' },
      { id: 'v6', job: 'o4', day: d(0), time: '10:00', people: ['ivan'], plan: 'Desmontar e instalar las primeras cuatro', report: null, by: null },
      { id: 'v7', job: 'o6', day: d(-2), time: '08:00', people: ['marta'], plan: '', report: 'Plafones nuevos puestos. El área quedó limpia.', by: 'marta' },
      { id: 'v8', job: 'o7', day: d(-12), time: '13:00', people: ['ivan'], plan: '', report: 'Dos cerraduras cambiadas. Llaves entregadas en recepción.', by: 'ivan' },
    ],
    photos: [],
    estimates: [
      estimate('e1', 'o3', 1, 'Pintura de fachada, 280 pies cuadrados', 3150, -8, 'approved', -5, 'Ana, por teléfono'),
      estimate('e2', 'o11', 2, 'Pared en yeso de 14 pies con puerta y pintura', 2480, -6, null, null),
    ],
    invoices: [
      invoice('i1', 'o10', 11, 'Cambio de grifo', 285, -57),
      invoice('i2', 'o8', 12, 'Sellado de cuatro ventanas', 1150, -38),
      invoice('i3', 'o9', 13, 'Reparación de rampa', 2360, -22),
      invoice('i4', 'o6', null, 'Reemplazo de plafones', 840, null),
    ],
    payments: [
      { id: 'p1', invoice: 'i1', day: d(-30), amount: 317.78, how: 'Cheque 1180' },
      { id: 'p2', invoice: 'i3', day: d(-5), amount: 1200, how: 'Transferencia' },
    ],
  }
}
