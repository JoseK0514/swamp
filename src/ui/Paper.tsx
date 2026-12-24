import { useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { balanceOf, taxOf, totalOf } from '../domain/money'
import type { Estimate, Invoice } from '../domain/types'
import { useLabels, usd } from '../labels'
import { useLang } from '../lang'
import { useStore } from '../store'
import { Button } from './kit'

type Of = { kind: 'estimate' | 'invoice'; id: string }

/** A paper that still counts. A draft, a voided one or a refused one is never printed. */
export const printable = (doc: Estimate | Invoice) => !!doc.sent && ('void' in doc ? !doc.void : doc.answer !== 'declined' && doc.answer !== 'withdrawn')

/** Prints the client's copy. One that no longer counts is not offered, so no paper can ask for its money. */
export function PrintButton({ kind, id, look }: Of & { look?: 'main' | 'plain' }) {
  const { view } = useStore()
  const { tx } = useLang()
  const [times, setTimes] = useState(0)
  const owner = view.owner
  const estimate = kind === 'estimate' ? owner?.estimates.find((e) => e.id === id) : undefined
  const invoice = kind === 'invoice' ? owner?.invoices.find((i) => i.id === id) : undefined
  const doc = estimate ?? invoice
  if (!doc || !printable(doc)) return null
  const name = estimate ? tx('Estimado', 'Estimate') : tx('Factura', 'Invoice')
  const print = () => {
    flushSync(() => setTimes(times + 1))
    // The browser offers the page's title as the name of the PDF.
    const title = document.title
    addEventListener('afterprint', () => { document.title = title }, { once: true })
    document.title = [view.company, name, doc.number].filter(Boolean).join(' ')
    window.print()
  }
  return (
    <>
      <Button look={look} onClick={print}>{tx('Imprimir o guardar PDF', 'Print or save PDF')}</Button>
      {/* A phone draws the page after print() returns, so the paper stays. A new key puts the last one asked for at the end of the body. */}
      {times > 0 && createPortal(<Paper key={times} name={name} estimate={estimate} invoice={invoice} />, document.body, String(times))}
    </>
  )
}

/** Only what the client may read. Never add the suggested price, the private note, how a payment was noted or who recorded an answer. */
function Paper({ name, estimate, invoice }: { name: string; estimate?: Estimate; invoice?: Invoice }) {
  const { view } = useStore()
  const { tx } = useLang()
  const { withYear } = useLabels()
  const owner = view.owner!
  const doc = (estimate ?? invoice)!
  const order = owner.orders.find((o) => o.id === doc.job)!
  const place = owner.places.find((p) => p.id === order.place)
  const payments = owner.payments.filter((p) => p.invoice === invoice?.id).sort((a, b) => a.day.localeCompare(b.day))
  const contact = owner.settings[0]?.contact
  return (
    <article className="paper">
      <header>
        <div><h1>{view.company}</h1>{contact && <p className="lines">{contact}</p>}</div>
        <p className="number">{name}<strong>{doc.number}</strong></p>
      </header>
      <dl className="grid">
        <div><dt>{tx('Cliente', 'Customer')}</dt><dd>{place?.name}</dd><dd className="lines">{place && [place.address, [place.town, [place.state, place.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join('\n')}</dd></div>
        <div><dt>{tx('Trabajo', 'Job')} {order.number}</dt><dd>{order.title}</dd></div>
        <div><dt>{tx('Fecha', 'Date')}</dt><dd>{withYear(doc.sent!)}</dd></div>
        {invoice && <div><dt>{tx('Vence', 'Due')}</dt><dd>{invoice.due && withYear(invoice.due)}</dd></div>}
        {estimate?.answered && <div><dt>{tx('Aprobado', 'Approved')}</dt><dd>{withYear(estimate.answered)}</dd></div>}
      </dl>
      <h2>{tx('Descripción', 'Description')}</h2>
      <p className="lines">{doc.what}</p>
      <table>
        <tbody>
          <tr><th scope="row">{tx('Precio', 'Price')}</th><td>{usd(doc.amount)}</td></tr>
          {!!doc.taxRate && <tr><th scope="row">{owner.settings[0]?.taxName} {doc.taxRate}%</th><td>{usd(taxOf(doc))}</td></tr>}
          <tr className="strong"><th scope="row">Total</th><td>{usd(totalOf(doc))}</td></tr>
          {payments.map((p) => <tr key={p.id}><th scope="row">{tx('Pago recibido', 'Payment received')}, {withYear(p.day)}</th><td>-{usd(p.amount)}</td></tr>)}
          {invoice && <tr className="strong"><th scope="row">Balance</th><td>{usd(balanceOf(owner.payments, invoice))}</td></tr>}
        </tbody>
      </table>
      {estimate && <div className="sign"><p>{tx('Aprobado por (nombre y firma)', 'Approved by (name and signature)')}</p><p>{tx('Fecha de aprobación', 'Date of approval')}</p></div>}
    </article>
  )
}
