import { useState } from 'react'
import { useLang } from '../lang'
import { paperWords } from '../paperWords'
import { useStore } from '../store'
import { Button } from '../ui/form'
import { CustomerPage } from './CustomerPage'

/** The example only: every paper that an owner shared, to open one as its customer. */
export function Papers() {
  const { papers } = useStore()
  const { tx } = useLang()
  const [open, setOpen] = useState<string | null>(null)
  const all = papers!.list()
  if (open) return <div className="grow bg-white"><div className="mx-auto max-w-[44rem] px-4 pt-4"><Button look="quiet" icon="back" className="-ml-3" onClick={() => setOpen(null)}>{tx('Todos los papeles', 'All papers')}</Button></div><CustomerPage key={open} store={papers!} paperKey={open} /></div>
  return (
    <main className="mx-auto w-full max-w-[44rem] grow bg-white px-4 py-6">
      <h1>{tx('Papeles que recibieron los clientes', 'Papers the customers received')}</h1>
      {all.length ? <ul className="mt-4 divide-y divide-line">{all.map(({ key, customer, paper }) => (
        <li key={key}><button type="button" className="w-full py-3 text-left text-sm" onClick={() => setOpen(key)}><span className="block font-medium">{customer}, {paper.number}</span><span className="block text-soft">{paperWords(paper.lang).sentence(paper)}</span></button></li>
      ))}</ul> : <p className="mt-4 text-soft">{tx('Nadie ha compartido un papel. Entra como Elena y comparte un estimado.', 'Nobody has shared a paper yet. View as Elena and share an estimate.')}</p>}
    </main>
  )
}
