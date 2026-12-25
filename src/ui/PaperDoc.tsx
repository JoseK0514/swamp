import type { PaperView } from '../domain/paper'
import { useLang } from '../lang'
import { paperWords } from '../paperWords'

/** A finished paper, for the print and for the screen. It draws only what a PaperView has, so nothing private can get in. Its words follow the language around it: put it inside `Speak`. */
export function PaperDoc({ paper }: { paper: PaperView }) {
  const { lang } = useLang()
  const w = paperWords(lang), { usd, day } = w, b = paper.body, words = w.paper
  if (!b) return null
  const estimate = paper.kind === 'estimate', approved = b.answer?.is === 'approved' ? b.answer : null
  // The phone is there once.
  const contact = [b.contact, b.phone && !b.contact.includes(b.phone) && b.phone].filter(Boolean).join('\n')
  return (
    <article className="paper" lang={lang}>
      <header>
        <div><h1>{paper.company}</h1>{contact && <p className="lines">{contact}</p>}</div>
        <p className="number">{w.kind[paper.kind]}<strong>{paper.number}</strong></p>
      </header>
      <dl className="grid">
        <div><dt>{words.customer}</dt><dd>{b.customer}</dd><dd className="lines">{b.address}</dd></div>
        <div><dt>{words.job} {b.job.number}</dt><dd>{b.job.title}</dd></div>
        <div><dt>{words.date}</dt><dd>{day(b.date)}</dd></div>
        {b.due && <div><dt>{words.due}</dt><dd>{day(b.due)}</dd></div>}
        {approved ? <div><dt>{words.approved}</dt><dd>{day(approved.day)}</dd></div> : b.until && <div><dt>{words.until}</dt><dd>{day(b.until)}</dd></div>}
      </dl>
      <h2>{words.description}</h2>
      {b.before && <p>{words.before(b.before)}</p>}
      {b.lines.map((l, i) => <p key={i} className="lines">{l.what}</p>)}
      <table>
        <tbody>
          <tr><th scope="row">{words.price}</th><td>{usd(b.subtotal)}</td></tr>
          {b.tax && <tr><th scope="row">{b.tax.name} {b.tax.rate}%</th><td>{usd(b.tax.amount)}</td></tr>}
          <tr className="strong"><th scope="row">{words.total}</th><td>{usd(b.total)}</td></tr>
          {estimate && b.deposit !== null && <tr><th scope="row">{words.deposit}</th><td>{usd(b.deposit)}</td></tr>}
          {b.credits.map((c) => <tr key={c.number}><th scope="row">{words.credit(c.number)}</th><td>-{usd(c.amount)}</td></tr>)}
          {b.payments.map((p, i) => <tr key={i}><th scope="row">{words.payment(p.day)}</th><td>-{usd(p.amount)}</td></tr>)}
          {!estimate && <tr className="strong"><th scope="row">{words.toPay}</th><td>{usd(b.left)}</td></tr>}
        </tbody>
      </table>
      {!estimate && b.howToPay && <><h2>{words.howToPay}</h2><p className="lines">{b.howToPay}</p></>}
      {b.legal && <p className="lines">{b.legal}</p>}
      {estimate && (approved?.at ? <p>{words.byLink(approved.who, approved.day)}</p> : <div className="sign"><p>{words.signName}</p><p>{words.signDate}</p></div>)}
    </article>
  )
}
