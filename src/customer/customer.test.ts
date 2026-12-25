import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { PaperStatus, PaperView } from '../domain/paper'
import type { Lang } from '../domain/types'
import { Speak } from '../lang'
import { paperWords } from '../paperWords'
import { PaperDoc } from '../ui/PaperDoc'
import { printable } from '../ui/Paper'

type Body = NonNullable<PaperView['body']>
const body: Body = {
  date: '2026-12-24', contact: '1 Example St\n(816) 555-0100', phone: '816-555-0100', legal: 'License 0000', howToPay: 'Check', customer: 'Sample Bakery', address: '14 Example St', job: { number: 'A-1', title: 'Repair patio roof' },
  lines: [{ what: 'New panels', qty: 1, unit: '', price: 1350, taxed: false, amount: 1350 }], subtotal: 1350, tax: null, total: 1350,
  before: null, until: '2027-01-23', deposit: 400, answer: null, due: null, credits: [], toPay: 1350, payments: [], dropped: 0, left: 1350, paidOn: null, returned: [],
}
const paper = (state: PaperStatus, more: Partial<Body> | null = {}, kind: PaperView['kind'] = 'estimate'): PaperView =>
  ({ kind, state, number: kind === 'estimate' ? 'E2026-004' : '2026-015', lang: 'en', company: 'Example Repair Co.', zone: 'America/Chicago', phone: '816-555-0199', howToPay: 'Check', body: more && { ...body, ...more } })
const bill: Partial<Body> = { until: null, deposit: null, due: '2027-01-23', credits: [{ number: '2026-014', amount: 400, paid: false }], toPay: 950, left: 950 }
const answer = (is: 'approved' | 'changes' | 'declined', who = '', at: string | null = '2026-12-24T18:00:00Z'): Partial<Body> => ({ answer: { is, day: '2026-12-24', at, who } })

describe('the sentence of each state', () => {
  const all: [string, PaperView, string, string][] = [
    ['waiting', paper('pending'), '$1,350.00 por este trabajo. Válido hasta el 23 ene 2027.', '$1,350.00 for this work. Valid until Jan 23, 2027.'],
    ['approved by link', paper('approved', answer('approved', 'Anna Lee')), 'Aprobado por Anna Lee el 24 dic 2026.', 'Approved by Anna Lee on Dec 24, 2026.'],
    ['approved by hand', paper('approved', answer('approved', '', null)), 'Aprobado el 24 dic 2026.', 'Approved on Dec 24, 2026.'],
    ['a change', paper('changes', answer('changes')), 'Usted pidió un cambio el 24 dic 2026. La compañía le enviará un precio nuevo.', 'You asked for a change on Dec 24, 2026. The company will send you a new price.'],
    ['declined', paper('declined', answer('declined')), 'Este estimado no se aprobó.', 'This estimate was declined.'],
    ['replaced', paper('replaced', null), 'Hay un precio más nuevo. Busque el último mensaje de la compañía o llame.', 'There is a newer price. Look for the company’s latest message, or call.'],
    ['expired', paper('expired'), 'Este estimado era válido hasta el 23 ene 2027. Llame para pedir uno nuevo.', 'This estimate was valid until Jan 23, 2027. Call to ask for a new one.'],
    ['withdrawn', paper('withdrawn', null), 'La compañía retiró este estimado.', 'The company withdrew this estimate.'],
    ['void', paper('void', null, 'invoice'), 'La compañía anuló esta factura. No la pague.', 'The company voided this invoice. Don’t pay it.'],
    ['to pay', paper('sent', bill, 'invoice'), 'Por favor, pague $950.00 a más tardar el 23 ene 2027.', 'Please pay $950.00 by Jan 23, 2027.'],
    ['a part paid', paper('partial', { ...bill, left: 50 }, 'invoice'), 'Por favor, pague $50.00 a más tardar el 23 ene 2027.', 'Please pay $50.00 by Jan 23, 2027.'],
    ['a deposit', paper('sent', { ...bill, credits: [], left: 400, due: '2026-12-31' }, 'deposit'), 'Por favor, pague el depósito de $400.00 a más tardar el 31 dic 2026. Se resta de la factura del trabajo.', 'Please pay the $400.00 deposit by Dec 31, 2026. It is subtracted from the invoice for the work.'],
    ['late', paper('late', bill, 'invoice'), 'Quedan $950.00 por pagar. Venció el 23 ene 2027.', '$950.00 is left to pay. It was due Jan 23, 2027.'],
    ['covered', paper('covered', { ...bill, left: 0 }, 'invoice'), 'El depósito 2026-014 cubre esta factura.', 'Deposit 2026-014 covers this invoice.'],
    ['paid', paper('paid', { ...bill, left: 0, paidOn: '2027-01-05' }, 'invoice'), 'Pagada el 5 ene 2027. Gracias.', 'Paid Jan 5, 2027. Thank you.'],
    ['paid, and a part went back', paper('paid', { ...bill, left: 0, paidOn: '2027-01-05', returned: [{ day: '2027-01-09', amount: 50 }] }, 'invoice'), 'Pagada el 5 ene 2027. Gracias. La compañía le devolvió $50.00 el 9 ene 2027.', 'Paid Jan 5, 2027. Thank you. The company returned $50.00 on Jan 9, 2027.'],
    ['closed with a part paid', paper('closed', { ...bill, dropped: 650, left: 0 }, 'invoice'), 'Usted pagó $300.00. Ya no tiene que pagar nada más de esta factura.', 'You paid $300.00. Nothing more is due on this invoice.'],
    ['closed, and it went back in two parts', paper('closed', { ...bill, dropped: 650, left: 0, returned: [{ day: '2027-01-09', amount: 100.1 }, { day: '2027-01-10', amount: 199.9 }] }, 'invoice'), 'Usted pagó $300.00. Ya no tiene que pagar nada más de esta factura. La compañía le devolvió $300.00.', 'You paid $300.00. Nothing more is due on this invoice. The company returned $300.00.'],
    ['covered by a closed one', paper('covered', { ...bill, credits: [{ number: '2026-014', amount: 950, paid: true }], left: 0 }, 'invoice'), 'Lo ya pagado en 2026-014 cubre esta factura.', 'What was already paid on 2026-014 covers this invoice.'],
  ]
  it.each(all)('%s', (_, p, es, en) => expect([paperWords('es').sentence(p), paperWords('en').sentence(p)]).toEqual([es, en]))
  it('right after the tap says that it is done, for an answer only', () => {
    expect(paperWords('es').sentence(all[1][1], true)).toBe('Listo. Aprobado por Anna Lee el 24 dic 2026.')
    expect(paperWords('en').sentence(all[5][1], true)).toBe(all[5][3])
  })
})

describe('the paper', () => {
  const draw = (p: PaperView, lang: Lang = 'en') => renderToStaticMarkup(createElement(Speak, { lang, children: createElement(PaperDoc, { paper: p }) }))
  const says = (p: PaperView, lang?: Lang) => draw(p, lang).replace(/<[^>]+>/g, '|').replace(/\|+/g, '|')
  it('has lines to approve by hand only while it waits', () => {
    expect(says(paper('pending'))).toContain('Approved by (name and signature)')
    for (const p of [paper('expired'), paper('changes', answer('changes')), paper('approved', answer('approved', '', null)), paper('approved', answer('approved', 'Anna Lee')), paper('sent', bill, 'invoice')]) expect(draw(p)).not.toContain('class="sign"')
    expect(says(paper('approved', answer('approved', 'Anna Lee')), 'es')).toContain('Aprobado por Anna Lee el 24 dic 2026, por el enlace.')
    expect(says(paper('approved', answer('approved', '', null)))).not.toContain('by link')
  })
  it('subtracts the deposit without saying that it was paid', () => {
    const p = says(paper('sent', bill, 'invoice'))
    expect(p).toContain('|Total|$1,350.00|Deposit, invoice 2026-014|-$400.00|To pay|$950.00|')
    expect(p).not.toMatch(/received|paid|in full|Nevora/i)
  })
  it('of a closed invoice adds up to nothing left, and shows apart what went back', () => {
    const p = paper('closed', { ...bill, payments: [{ day: '2027-01-05', amount: 300 }], dropped: 650, left: 0, returned: [{ day: '2027-01-09', amount: 100 }] }, 'invoice')
    expect(says(p)).toContain('|Deposit, invoice 2026-014|-$400.00|Payment received, Jan 5, 2027|-$300.00|No longer due|-$650.00|To pay|$0.00|Returned, Jan 9, 2027|$100.00|')
    expect([says(p).includes('How to pay'), printable(p)]).toEqual([false, true])
  })
  it('has the phone once, and asks how to pay only while something is left', () => {
    expect(says(paper('pending')).match(/555.0100/g)).toHaveLength(1)
    expect(says(paper('sent', bill, 'invoice'))).toContain('How to pay|Check')
    expect(says(paper('paid', { ...bill, left: 0 }, 'invoice'))).not.toContain('How to pay')
  })
  it('says what it does with the price before', () => {
    expect(says(paper('pending', { before: { replaces: true, numbers: ['E2026-003'] } }))).toContain('Replaces E2026-003.')
    expect(says(paper('pending', { before: { replaces: false, numbers: ['E2026-003'] } }), 'es')).toContain('Trabajo extra. Se suma a E2026-003.')
  })
  it('without what it says draws nothing, and is never printed', () => {
    expect([draw(paper('replaced', null)), printable(paper('replaced', null)), printable(paper('declined')), printable(paper('pending'))]).toEqual(['', false, false, true])
  })
})
