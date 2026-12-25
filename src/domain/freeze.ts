import { approvedNow, creditsFor, taxOf, totalOf } from './money.ts'
import { DEFAULTS, type Estimate, type Invoice, type Paper, type Place, type State } from './types.ts'

/** The address on a paper, in one or two rows. */
const addressOf = (p: Pick<Place, 'address' | 'town' | 'state' | 'zip'>) =>
  [p.address, [p.town, [p.state, p.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join('\n')

type Draft = Pick<Estimate, 'job' | 'what' | 'amount' | 'taxRate' | 'replaces'> | Pick<Invoice, 'job' | 'what' | 'amount' | 'taxRate' | 'kind'>
/** The copy that a finished paper keeps. Whatever changes later in the settings, the customer or the job does not change it. */
export function freeze(s: State, draft: Draft): Paper {
  const set = s.settings[0] ?? { ...DEFAULTS, company: '' }, job = s.orders.find((o) => o.id === draft.job)!, place = s.places.find((p) => p.id === job.place)!
  const { what, amount, taxRate } = draft, plain = { amount, taxRate }, approved = 'replaces' in draft ? approvedNow(s, draft.job) : []
  return {
    lang: place.lang,
    company: set.company, contact: set.contact, phone: set.phone, legal: set.legal, howToPay: set.howToPay,
    customer: place.name, address: addressOf(place), job: { number: job.number, title: job.title },
    lines: [{ what, qty: 1, unit: '', price: amount, taxed: !!taxRate, amount }],
    subtotal: amount, tax: taxRate ? { name: set.taxName, rate: taxRate, amount: taxOf(plain) } : null, total: totalOf(plain),
    before: approved.length && 'replaces' in draft ? { replaces: !!draft.replaces?.length, numbers: approved.map((e) => e.number!) } : null,
    credits: 'kind' in draft ? creditsFor(s, draft) : [],
  }
}
