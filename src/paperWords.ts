import type { PaperStatus, PaperView } from './domain/paper.ts'
import type { Day, Lang } from './domain/types.ts'

// Every fixed word of a finished paper, of the customer's page and of the text that an owner shares. Spanish first, English second. Without React and without the store.
// The customer is "usted". Never an amount or a name in a text to share, never "in full", and never "sent", "signed" or "verified".

export const usd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n)
type Answer = 'approved' | 'changes' | 'declined'

export function paperWords(lang: Lang) {
  const tx = (es: string, en: string) => (lang === 'es' ? es : en)
  /** "Jan 23, 2027". A paper is read months later, so its year is always there. */
  const day = (d: Day) => new Intl.DateTimeFormat(lang === 'es' ? 'es-US' : 'en-US', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(Date.parse(d))
  const joined = (numbers: string[]) => new Intl.ListFormat(lang === 'es' ? 'es-US' : 'en-US').format(numbers)
  const covered = (credits: { number: string; paid?: boolean }[]) => { const number = joined(credits.map((c) => c.number)); return credits.some((c) => c.paid) ? tx(`Lo ya pagado en ${number} cubre esta factura.`, `What was already paid on ${number} covers this invoice.`) : tx(`El depósito ${number} cubre esta factura.`, `Deposit ${number} covers this invoice.`) }
  /** What the company gave back, after the sentence of a paper that asks for nothing more. */
  const returned = (rows: { day: Day; amount: number }[]) => { const all = usd(rows.reduce((n, r) => n + Math.round(r.amount * 100), 0) / 100); return !rows.length ? '' : rows.length === 1 ? ` ${tx(`La compañía le devolvió ${all} el ${day(rows[0].day)}.`, `The company returned ${all} on ${day(rows[0].day)}.`)}` : ` ${tx(`La compañía le devolvió ${all}.`, `The company returned ${all}.`)}` }

  /** The heading of the customer's page: where the paper stands and what to do. `now`: they just answered. */
  const sentence = ({ state, kind, body }: Pick<PaperView, 'state' | 'kind' | 'body'>, now = false): string => {
    const done = now ? `${tx('Listo.', 'Done.')} ` : '', on = body?.answer ? day(body.answer.day) : '', left = usd(body?.left ?? 0), due = body?.due ? day(body.due) : ''
    const says: Record<PaperStatus, () => string> = {
      pending: () => `${tx(`${usd(body!.total)} por este trabajo.`, `${usd(body!.total)} for this work.`)}${body!.until ? ` ${tx(`Válido hasta el ${day(body!.until)}.`, `Valid until ${day(body!.until)}.`)}` : ''}`,
      approved: () => done + (body!.answer?.who ? tx(`Aprobado por ${body!.answer.who} el ${on}.`, `Approved by ${body!.answer.who} on ${on}.`) : tx(`Aprobado el ${on}.`, `Approved on ${on}.`)),
      changes: () => done + tx(`Usted pidió un cambio el ${on}. La compañía le enviará un precio nuevo.`, `You asked for a change on ${on}. The company will send you a new price.`),
      declined: () => done + tx('Este estimado no se aprobó.', 'This estimate was declined.'),
      replaced: () => tx('Hay un precio más nuevo. Busque el último mensaje de la compañía o llame.', 'There is a newer price. Look for the company’s latest message, or call.'),
      expired: () => tx(`Este estimado era válido hasta el ${day(body!.until!)}. Llame para pedir uno nuevo.`, `This estimate was valid until ${day(body!.until!)}. Call to ask for a new one.`),
      withdrawn: () => tx('La compañía retiró este estimado.', 'The company withdrew this estimate.'),
      void: () => tx('La compañía anuló esta factura. No la pague.', 'The company voided this invoice. Don’t pay it.'),
      sent: () => (kind === 'deposit' ? `${tx(`Por favor, pague el depósito de ${left} a más tardar el ${due}.`, `Please pay the ${left} deposit by ${due}.`)} ${tx('Se resta de la factura del trabajo.', 'It is subtracted from the invoice for the work.')}` : tx(`Por favor, pague ${left} a más tardar el ${due}.`, `Please pay ${left} by ${due}.`)),
      partial: () => says.sent(),
      late: () => tx(`Quedan ${left} por pagar. Venció el ${due}.`, `${left} is left to pay. It was due ${due}.`),
      covered: () => covered(body!.credits),
      paid: () => tx(`Pagada el ${day(body!.paidOn!)}. Gracias.`, `Paid ${day(body!.paidOn!)}. Thank you.`) + returned(body!.returned),
      closed: () => `${tx(`Usted pagó ${usd(body!.toPay - body!.dropped)}.`, `You paid ${usd(body!.toPay - body!.dropped)}.`)} ${tx('Ya no tiene que pagar nada más de esta factura.', 'Nothing more is due on this invoice.')}${returned(body!.returned)}`,
    }
    return says[state]()
  }

  // The name of a company can end with a period of its own.
  /** The three answers. `words` is under the title, and `send` is the button that finishes. */
  const steps = (p: Pick<PaperView, 'number' | 'company'>, total: number, deposit: number | null) => ({
    approved: { open: tx('Aprobar', 'Approve'), title: tx('Aprobar el estimado', 'Approve the estimate'), words: tx(`Falta su nombre para terminar. Usted acepta el estimado ${p.number} por ${usd(total)} de ${p.company.replace(/\.$/, '')}.`, `Your name is needed to finish. You accept estimate ${p.number} for ${usd(total)} from ${p.company.replace(/\.$/, '')}.`), deposit: deposit ? depositComes(deposit) : null, field: tx('Su nombre completo', 'Your full name'), missing: tx('Escriba su nombre.', 'Enter your name.'), send: tx(`Aprobar ${usd(total)}`, `Approve ${usd(total)}`) },
    changes: { open: tx('Pedir un cambio', 'Ask for a change'), title: tx('Pedir un cambio', 'Ask for a change'), words: tx('La compañía le hará un precio nuevo.', 'The company will make you a new price.'), deposit: null, field: tx('¿Qué desea cambiar?', 'What should change?'), missing: tx('Escriba qué desea cambiar.', 'Write what should change.'), send: tx('Enviar', 'Send') },
    // Without `missing` the words are optional.
    declined: { open: tx('No aprobar', 'Decline'), title: tx('No aprobar', 'Decline'), words: tx('Avisaremos a la compañía.', 'We’ll let the company know.'), deposit: null, field: tx('¿Por qué?', 'Why?'), missing: null, send: tx('No aprobar', 'Decline') },
  }) satisfies Record<Answer, { open: string; title: string; words: string; deposit: string | null; field: string; missing: string | null; send: string }>
  const depositComes = (amount: number) => tx(`La compañía le enviará la factura del depósito de ${usd(amount)}.`, `The company will send you the invoice for the ${usd(amount)} deposit.`)

  return {
    usd, day, sentence, steps, depositComes, covered,
    kind: { estimate: tx('Estimado', 'Estimate'), deposit: tx('Factura de depósito', 'Deposit invoice'), invoice: tx('Factura', 'Invoice') } satisfies Record<PaperView['kind'], string>,
    page: {
      /** The button that changes to the other language, in that language. */
      other: tx('English', 'Español'),
      opening: tx('Abriendo', 'Opening'), howToPay: tx('Cómo pagar', 'How to pay'), callToPay: tx('Llame a la compañía para pagar.', 'Call the company to pay.'),
      call: (phone: string) => tx(`Llamar al ${phone}`, `Call ${phone}`), print: tx('Imprimir o guardar PDF', 'Print or save PDF'),
      back: tx('Volver', 'Go back'), optional: tx('opcional', 'optional'), mistake: tx('¿Fue un error? Llame a la compañía.', 'Was it a mistake? Call the company.'),
      badLink: tx('Este enlace no funciona. Pida uno nuevo a la compañía.', 'This link doesn’t work. Ask the company for a new one.'),
      notOpened: tx('No se pudo abrir. Revise la conexión.', 'It didn’t open. Check your connection.'), again: tx('Intentar otra vez', 'Try again'),
      unknown: tx('No sabemos si llegó. Intente otra vez: no cuenta doble.', 'We don’t know if it arrived. Try again. It won’t count twice.'),
      closed: tx('Ya había una respuesta.', 'There was already an answer.'), changed: tx('El total cambió. Mírelo otra vez.', 'The total changed. Look at it again.'), slow: tx('Espere un minuto e intente otra vez.', 'Wait a minute and try again.'),
    },
    paper: {
      date: tx('Fecha', 'Date'), customer: tx('Cliente', 'Customer'), job: tx('Trabajo', 'Job'), due: tx('Vence', 'Due'), until: tx('Válido hasta', 'Valid until'), approved: tx('Aprobado', 'Approved'),
      description: tx('Descripción', 'Description'), price: tx('Precio', 'Price'), total: 'Total', deposit: tx('Depósito para empezar', 'Deposit to start'), toPay: tx('Por pagar', 'To pay'), balance: 'Balance', howToPay: tx('Cómo pagar', 'How to pay'),
      /** The line that an invoice subtracts. It never says that the deposit was paid. */
      credit: ({ number, paid }: { number: string; paid?: boolean }) => (paid ? tx(`Ya pagado, factura ${number}`, `Already paid, invoice ${number}`) : tx(`Depósito, factura ${number}`, `Deposit, invoice ${number}`)),
      payment: (d: Day) => `${tx('Pago recibido', 'Payment received')}, ${day(d)}`,
      dropped: tx('Ya no se debe', 'No longer due'),
      returned: (d: Day) => `${tx('Devuelto', 'Returned')}, ${day(d)}`,
      before: ({ replaces, numbers }: { replaces: boolean; numbers: string[] }) => (replaces ? tx(`Reemplaza a ${joined(numbers)}.`, `Replaces ${joined(numbers)}.`) : tx(`Trabajo extra. Se suma a ${joined(numbers)}.`, `Extra work, added to ${joined(numbers)}.`)),
      signName: tx('Aprobado por (nombre y firma)', 'Approved by (name and signature)'), signDate: tx('Fecha de aprobación', 'Date of approval'),
      byLink: (who: string, d: Day) => tx(`Aprobado por ${who} el ${day(d)}, por el enlace.`, `Approved by ${who} on ${day(d)}, by link.`),
    },
    /** What travels with the link. `renewed`: this price took the place of another one. `again`: an invoice that was shared before. */
    share: ({ company, number, kind }: Pick<PaperView, 'company' | 'number' | 'kind'>, { renewed = false, again = false } = {}): string => `${company}: ${kind !== 'estimate' ? (again ? tx(`le recordamos la factura ${number}`, `a reminder about invoice ${number}`) : tx(`su factura ${number}`, `your invoice ${number}`))
      : renewed ? tx(`su precio nuevo, estimado ${number}`, `your new price, estimate ${number}`) : tx(`su estimado ${number}`, `your estimate ${number}`)}.`,
    /** The first words of a deposit's description. The owner can change them. */
    depositFor: (number: string) => tx(`Depósito del estimado ${number}`, `Deposit for estimate ${number}`),
  }
}
export type PaperWords = ReturnType<typeof paperWords>
