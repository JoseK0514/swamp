import type { PaperView } from '../domain/paper'
import { useLang } from '../lang'
import { paperWords } from '../paperWords'

const digits = (s: string) => s.replace(/\D/g, '')

/** A finished paper, the same one for the print and for the screen. It draws only what a PaperView has, so nothing private can get in. Its words follow the language around it: put it inside `Speak`. How it looks is `.paper` in styles.css. */
export function PaperDoc({ paper }: { paper: PaperView }) {
  const { lang } = useLang()
  const w = paperWords(lang), { usd, day } = w, b = paper.body, words = w.paper
  if (!b) return null
  const estimate = paper.kind === 'estimate', approved = b.answer?.is === 'approved' ? b.answer : null
  // The phone is there once, however each one was written.
  const contact = [b.contact, b.phone && !digits(b.contact).includes(digits(b.phone)) && b.phone].filter(Boolean).join('\n')
  return (
    <article className="paper" lang={lang}>
      <header>
        <div><p className="company">{paper.company}</p>{contact && <p className="lines">{contact}</p>}</div>
        <p className="number">{w.kind[paper.kind]}<strong>{paper.number}</strong></p>
      </header>
      <dl>
        <div className="wide"><dt>{words.customer}</dt><dd><strong>{b.customer}</strong></dd>{b.address && <dd className="lines">{b.address}</dd>}</div>
        <div className="wide"><dt>{words.job} {b.job.number}</dt><dd><strong>{b.job.title}</strong></dd></div>
        <div><dt>{words.date}</dt><dd>{day(b.date)}</dd></div>
        {b.due && <div><dt>{words.due}</dt><dd>{day(b.due)}</dd></div>}
        {approved ? <div><dt>{words.approved}</dt><dd>{day(approved.day)}</dd></div> : b.until && <div><dt>{words.until}</dt><dd>{day(b.until)}</dd></div>}
      </dl>
      <table>
        <thead><tr><th scope="col">{words.description}</th><th scope="col">{words.price}</th></tr></thead>
        <tbody>
          {b.lines.map((l, i) => <tr key={i} className="line"><td className="lines">{l.what}</td><td>{usd(l.amount)}</td></tr>)}
        </tbody>
        <tbody className="sums">
          {b.tax && <tr><th scope="row">{b.tax.name} {b.tax.rate}%</th><td>{usd(b.tax.amount)}</td></tr>}
          <tr className="total"><th scope="row">{words.total}</th><td>{usd(b.total)}</td></tr>
          {estimate && b.deposit !== null && <tr><th scope="row">{words.deposit}</th><td>{usd(b.deposit)}</td></tr>}
          {b.credits.map((c) => <tr key={c.number}><th scope="row">{words.credit(c)}</th><td>-{usd(c.amount)}</td></tr>)}
          {b.payments.map((p, i) => <tr key={i}><th scope="row">{words.payment(p.day)}</th><td>-{usd(p.amount)}</td></tr>)}
          {b.dropped > 0 && <tr><th scope="row">{words.dropped}</th><td>-{usd(b.dropped)}</td></tr>}
          {!estimate && <tr className="total"><th scope="row">{words.toPay}</th><td>{usd(b.left)}</td></tr>}
          {/* It is not part of the sum. */}
          {b.returned.map((p, i) => <tr key={i}><th scope="row">{words.returned(p.day)}</th><td>{usd(p.amount)}</td></tr>)}
        </tbody>
      </table>
      {b.before && <p>{words.before(b.before)}</p>}
      {!estimate && b.left > 0 && b.howToPay && <section><h2>{words.howToPay}</h2><p className="lines">{b.howToPay}</p></section>}
      {b.legal && <p className="lines legal">{b.legal}</p>}
      {approved?.at && <p>{words.byLink(approved.who, approved.day)}</p>}
      {/* To approve on paper. Only the print has it: on the screen there are buttons for that. */}
      {paper.state === 'pending' && <div className="sign"><p>{words.signName}</p><p>{words.signDate}</p></div>}
    </article>
  )
}
