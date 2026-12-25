import { CaretDownIcon, CheckSquareIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { Button as Base } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { MAX, may } from '../domain/actions'
import type { Task, View } from '../domain/types'
import { alone, isActive } from '../domain/work'
import { useLabels } from '../labels'
import { useLang } from '../lang'
import { newId, useStore } from '../store'
import { useSay } from '../ui/bits'
import { Ask, Button, complete, Field, Over, Select, Sheet, useSave, useSeen } from '../ui/kit'

/** The same rule as in actions.ts: whoever made it, or an owner. The others finish it with its box. */
export const editsTodo = (me: View['me'], t: Task) => may(me, 'saveTodo') && (me.role === 'owner' || t.by === me.id)

/** Something to do that belongs to no job: what, who and, perhaps, a day. */
export function TodoSheet({ todo, onClose }: { todo?: Task; onClose: () => void }) {
  const { view, today } = useStore()
  const { tx } = useLang()
  const { words } = useLabels()
  const { save, busy, trouble } = useSave()
  const say = useSay()
  const [id] = useState(() => todo?.id ?? newId())
  const [what, setWhat] = useState(todo?.what ?? '')
  const [who, setWho] = useState(todo?.who ?? view.me.id)
  const [due, setDue] = useState(todo?.due ?? '')
  const [removing, setRemoving] = useState(false)
  // What this person saw. With other words there now, the change is refused.
  const [old] = useState(() => todo && { what: todo.what, who: todo.who!, due: todo.due })
  const seen = useSeen(old)
  const submit = async () => {
    const next = { what: what.trim(), who, due: due || null }
    if (!await save({ do: 'saveTodo', id, todo: next, from: seen(next) })) return
    onClose()
    say(who === view.me.id ? tx('Pendiente guardado', 'To-do saved') : tx(`Pendiente guardado para ${words.name(who)}`, `To-do saved for ${words.name(who)}`), old ? { do: 'saveTodo', id, todo: old, from: [next] } : { do: 'removeTask', id, from: [next] })
  }
  const finish = async () => {
    const next = { what: what.trim(), who, due: due || null }, wrote = old && (next.what !== old.what || next.who !== old.who || next.due !== old.due)
    // What was written here is saved too.
    if (!await save(...(wrote ? [{ do: 'saveTodo' as const, id, todo: next, from: seen(next) }] : []), { do: 'setTask', id, done: true })) return
    onClose()
    say(tx('Pendiente terminado', 'To-do finished'), { do: 'setTask', id, done: false })
  }
  return (
    <><Sheet title={todo ? tx('Pendiente', 'To-do') : tx('Pendiente nuevo', 'New to-do')} onClose={onClose} onSubmit={submit} footer={<>
      {todo && <><Button look="quiet" className="mr-auto" onClick={() => setRemoving(true)}>{tx('Borrar', 'Delete')}</Button><Button onClick={(e) => complete(e) && finish()}>{tx('Ya está hecho', 'Mark as done')}</Button></>}
      <Button look="main" type="submit" busy={busy}>{tx('Guardar', 'Save')}</Button>
    </>}>
      <Field label={tx('¿Qué hay que hacer?', 'What needs doing?')} required missing={tx('Escribe qué hay que hacer.', 'Write what needs doing.')} maxLength={MAX.task} hint={todo ? undefined : tx('Por ejemplo: llamar al proveedor.', 'For example: call the supplier.')} value={what} onChange={(e) => setWhat(e.target.value)} />
      {alone(view) === null && <Select label={tx('¿Quién?', 'Who?')} value={who} onChange={(e) => setWho(e.target.value)}>
        {view.people.filter((p) => isActive(view, p.id) || p.id === who).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </Select>}
      {/* A late one keeps its day until somebody changes it. */}
      <Field label={tx('Fecha', 'Date')} type="date" optional min={todo?.due && todo.due < today ? todo.due : today} value={due} onChange={(e) => setDue(e.target.value)} />
      {trouble}
    </Sheet>
    {removing && <Over><Ask title={tx('Borrar el pendiente', 'Delete the to-do')} yes={tx('Borrar pendiente', 'Delete to-do')} action={{ do: 'removeTask', id }} onClose={() => setRemoving(false)} onDone={onClose}>{todo!.what}</Ask></Over>}
    </>
  )
}

// Follows Split Button by Geist, 21st.dev/@shugar/components/split-button: the usual thing in one tap, and the other one beside it.
/** Beside the title of "My to-dos". */
export function AddTodo() {
  const { tx } = useLang()
  const [adding, setAdding] = useState(false)
  return <><Button look="quiet" size="sm" icon="plus" aria-label={tx('Añadir pendiente', 'Add to-do')} onClick={() => setAdding(true)}>{tx('Añadir', 'Add')}</Button>{adding && <TodoSheet onClose={() => setAdding(false)} />}</>
}

/** "New job", and in its small menu a to-do. */
export function NewButton({ onJob }: { onJob: () => void }) {
  const { tx } = useLang()
  const [adding, setAdding] = useState(false)
  return (
    <div className="flex max-w-full items-stretch">
      <Button look="main" icon="plus" className="min-w-0 shrink rounded-r-none focus-visible:z-1" onClick={onJob}>{tx('Trabajo nuevo', 'New job')}</Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Base size="icon" aria-label={tx('Crear otra cosa', 'Create something else')} className="h-auto min-h-9 rounded-l-none border-l border-white/30 pointer-coarse:h-auto pointer-coarse:min-h-11 focus-visible:z-1"><CaretDownIcon aria-hidden="true" /></Base></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48"><DropdownMenuItem onSelect={() => setAdding(true)}><CheckSquareIcon />{tx('Pendiente', 'To-do')}</DropdownMenuItem></DropdownMenuContent>
      </DropdownMenu>
      {adding && <TodoSheet onClose={() => setAdding(false)} />}
    </div>
  )
}
