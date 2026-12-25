import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { asksWhy } from '../../domain/due'
import type { Cause, CrewOrder, Day } from '../../domain/types'
import { useLabels } from '../../labels'
import { useLang } from '../../lang'
import { useStore } from '../../store'
import { useSay } from '../../ui/bits'
import { Grow } from '../../ui/flow'
import { Button, Choices, Field, Sheet, useSave, useSeen } from '../../ui/kit'

/** What stops a new due date, or false. Said by the form and not with `min`: Chrome starts a date over when its `min` changes while somebody types. A date that nobody touches may be a past one. */
export function useDueLimit(job: Pick<CrewOrder, 'due' | 'issued'>) {
  const { today } = useStore()
  const { problem } = useLabels()
  return (day: string) => !!day && day !== job.due && (day < today ? problem.past : day < job.issued && problem.beforeOrder)
}

/** The only place that changes the date of a job. It asks why only when a promise moves later or goes away. */
export function DateSheet({ job, onClose }: { job: CrewOrder; onClose: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { words, problem } = useLabels()
  const { save, busy, trouble } = useSave()
  const say = useSay()
  const limit = useDueLimit(job)
  // The date that this person saw. With another one there now, the change is refused.
  const [old] = useState(job.due)
  const seen = useSeen(old)
  const [due, setDue] = useState(old ?? '')
  const [why, setWhy] = useState<Cause | ''>('')
  // Half a date is a date too: 1/31 on the way to 12/31. The question waits until the typing stops.
  const [settled, setSettled] = useState<Day | null>(old)
  const typing = useRef(false), wait = useRef(0), body = useRef<HTMLDivElement>(null)
  useEffect(() => () => clearTimeout(wait.current), [])
  const needs = (day: Day | null) => day !== old && !limit(day ?? '') && asksWhy(view, view.zone, job, day, today)
  const change = (value: string, unread = false) => {
    setDue(value)
    clearTimeout(wait.current)
    if (unread) return
    if (typing.current) wait.current = window.setTimeout(() => setSettled(value || null), 900)
    else setSettled(value || null)
  }
  const day = due || null, asks = needs(settled)
  const submit = async () => {
    clearTimeout(wait.current)
    flushSync(() => setSettled(day))
    if (needs(day) && !why) return void body.current?.closest('form')?.reportValidity()
    const from = seen(day)
    // Nothing was changed or sent.
    if (from.length === 1) return onClose()
    if (!await save({ do: 'setDue', id: job.id, due: day, why: (needs(day) && why) || null, from })) return
    onClose()
    say(!day ? tx('Fecha quitada', 'Date removed') : old ? tx('Fecha cambiada', 'Date changed') : tx('Fecha guardada', 'Date saved'), { do: 'setDue', id: job.id, due: old, why: null, from: [day] })
  }
  return (
    <Sheet title={old ? tx('Cambiar la fecha', 'Change the date') : tx('Poner la fecha', 'Set the date')} onClose={onClose} written={due !== (old ?? '')} onSubmit={submit} footer={<>{due && old && <Button look="quiet" className="mr-auto" onClick={() => { typing.current = false; change('') }}>{tx('Quitar fecha', 'Remove date')}</Button>}<Button look="main" type="submit" busy={busy}>{tx('Guardar fecha', 'Save date')}</Button></>}>
      <div ref={body}><Field label={tx('Fecha límite', 'Due date')} type="date" optional={!!old} required={!old} wrong={limit(due)} value={due} onKeyDown={() => { typing.current = true }} onPointerDown={() => { typing.current = false }} onChange={(e) => change(e.target.value, e.target.validity.badInput)} /></div>
      <Grow>{asks && <Choices label={tx('¿Por qué cambia?', 'Why does it change?')} missing={problem.reason} items={words.causeList.map((c) => (c.id === 'customer' ? { ...c, name: tx('El cliente lo pidió', 'The customer asked') } : c))} value={why} onChange={setWhy} />}</Grow>
      {trouble}
    </Sheet>
  )
}
