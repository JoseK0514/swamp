import { ArrowUpIcon, CalendarBlankIcon, CheckIcon, CurrencyDollarIcon, FileIcon, LockSimpleIcon, PauseIcon, PlusIcon, TrashIcon, UsersIcon, VanIcon, type Icon as Picture } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Button as Base } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { MAX } from '../../domain/actions'
import { notesOf } from '../../domain/notes'
import type { Event, Note } from '../../domain/types'
import { useLabels } from '../../labels'
import { useLang } from '../../lang'
import { cn } from '../../lib/utils'
import { newId, useStore } from '../../store'
import { Face, Hint, Part, useAct } from '../../ui/bits'
import { Ask, Tabs } from '../../ui/kit'
import { PhaseMark } from '../../ui/Mark'

// Comments and history in one line of time. The structure is Activity Feed, 21st.dev/@felipemenezes098/components/comment-thread-3.

const LOOK: Record<Exclude<Event['code'], 'moved'>, Picture> = { created: PlusIcon, hold: PauseIcon, due: CalendarBlankIcon, crew: UsersIcon, off: UsersIcon, task: CheckIcon, visit: VanIcon, file: FileIcon, estimate: CurrencyDollarIcon, answer: CurrencyDollarIcon, invoice: CurrencyDollarIcon, payment: CurrencyDollarIcon }

function Line({ note }: { note: Note }) {
  const { view } = useStore()
  const { tx } = useLang()
  const { event, when, byWhom } = useLabels()
  const [asking, setAsking] = useState(false)
  const name = byWhom(note), words = note.kind === 'event' && note.data ? event(note.data, !!name) : ''
  const mine = tx('Solo los dueños lo ven', 'Only owners see this')
  if (note.kind === 'event' && note.data) {
    const Shape = note.data.code === 'moved' ? null : LOOK[note.data.code]
    return (
      <li className="relative flex gap-3 pb-4 text-xs/5 text-soft">
        <span className="z-1 grid h-5 w-7 shrink-0 place-items-center bg-white">{note.data.code === 'moved' ? <PhaseMark phase={note.data.to} className="size-3.5" /> : Shape && <Shape aria-hidden="true" className="size-3.5" />}</span>
        <span className="min-w-0 grow wrap-anywhere">{name ? <><span className="font-medium text-ink">{note.by ? name.split(' ')[0] : name}</span> {words}</> : words.charAt(0).toUpperCase() + words.slice(1)}</span>{note.private && <Hint text={mine}><LockSimpleIcon tabIndex={0} aria-label={mine} className="mt-0.5 size-3.5 shrink-0" /></Hint>}<time className="shrink-0">{when(note.at)}</time>
      </li>
    )
  }
  return (
    <li className="group relative flex gap-3 pb-5">
      <Face id={note.by ?? ''} className="z-1 size-7 ring-4 ring-white" />
      <div className="min-w-0 grow">
        <p className="flex min-h-7 items-center gap-2 text-sm"><span className="font-medium">{name}</span><time className="ml-auto text-xs text-soft">{when(note.at)}</time>{(note.by === view.me.id || view.owner) && <Base variant="ghost" size="icon-sm" className="-my-1 size-7 text-soft opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100" aria-label={tx('Borrar comentario', 'Delete comment')} onClick={() => setAsking(true)}><TrashIcon /></Base>}</p>
        {note.private && <p className="flex items-center gap-1 text-xs text-soft"><LockSimpleIcon aria-hidden="true" className="size-3.5" />{mine}</p>}
        <p className="text-sm whitespace-pre-line">{note.text}</p>
      </div>
      {asking && <Ask title={tx('Borrar el comentario', 'Delete the comment')} yes={tx('Borrar comentario', 'Delete comment')} action={{ do: 'removeComment', id: note.id }} onClose={() => setAsking(false)}><span className="line-clamp-4 whitespace-pre-line">{note.text}</span></Ask>}
    </li>
  )
}

interface Draft { text: string; secret: boolean; id: string; /** It was sent once, and the answer may be lost. */ tried: boolean }
const blank = (secret = false): Draft => ({ text: '', secret, id: newId(), tried: false })
/** A comment that nobody sent yet, for each person and job. It waits here while they look at something else. */
const unsent = new Map<string, Draft>()

export function Activity({ job }: { job: string }) {
  const { view } = useStore()
  const { tx } = useLang()
  const act = useAct()
  const mine = `${view.companyId} ${view.me.id} ${job}`
  const [draft, setDraft] = useState(() => unsent.get(mine) ?? blank())
  const { text, secret, id } = draft
  const write = (change: Partial<Draft>) => { const next = { ...(unsent.get(mine) ?? draft), ...change }; unsent.set(mine, next); setDraft(next) }
  // Words that were sent may already be saved. Other words are another comment, or they would take the place of the first.
  const type = (words: string) => write({ text: words, ...((unsent.get(mine) ?? draft).tried && words.trim() !== text.trim() && { id: newId(), tried: false }) })
  const [busy, setBusy] = useState(false)
  /** That comment is saved, so the box is for the next one. */
  const done = (sent: string) => { const now = unsent.get(mine) ?? draft; if (now.id === sent) write(blank(now.secret)); else setDraft(now) }
  // The answer can come late, or to another visit of this page. Then the list says that it was saved.
  const posted = view.notes.some((n) => n.id === id)
  useEffect(() => { if (posted) done(id) }, [posted, id])
  const [only, setOnly] = useState<'all' | 'comments'>('all')
  const notes = notesOf(view, job).filter((n) => only === 'all' || n.kind === 'comment').reverse()
  const send = async () => {
    if (!text.trim() || busy) return
    setBusy(true)
    write({ tried: true })
    if (await act({ do: 'comment', id, job, text: text.trim(), private: secret })) done(id)
    setBusy(false)
  }
  return (
    <Part title={tx('Actividad', 'Activity')} action={<Tabs label={tx('Mostrar', 'Show')} value={only} onChange={setOnly} items={[{ value: 'all', label: tx('Todo', 'All') }, { value: 'comments', label: tx('Comentarios', 'Comments') }]} />}>
      <form className="mb-6 rounded-lg border border-input bg-white has-[textarea:focus-visible]:border-brand has-[textarea:focus-visible]:outline-1 has-[textarea:focus-visible]:outline-brand" onSubmit={(e) => { e.preventDefault(); void send() }}>
        <Textarea aria-label={tx('Escribe un comentario', 'Write a comment')} placeholder={secret ? tx('Una nota que solo ven los dueños', 'A note only owners see') : tx('Escríbele al equipo', 'Write to the crew')} maxLength={MAX.comment} value={text} onChange={(e) => type(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send() } }} className="min-h-14 resize-none border-0 outline-none" />
        <div className="flex items-center justify-between gap-2 px-2 pb-2">
          {view.owner ? <label className="flex min-h-9 items-center gap-2 px-1 text-xs text-soft pointer-coarse:min-h-11"><Switch checked={secret} onCheckedChange={(on) => write({ secret: on })} />{tx('Solo dueños', 'Owners only')}</label> : <span />}
          <Base type="submit" size="icon-sm" disabled={!text.trim() || busy} aria-label={tx('Comentar', 'Send comment')}><ArrowUpIcon weight="bold" /></Base>
        </div>
      </form>
      <ol className={cn(notes.length > 1 && 'relative before:absolute before:top-3 before:bottom-6 before:left-3.5 before:w-px before:-translate-x-1/2 before:bg-line')}>{notes.map((n) => <Line key={n.id} note={n} />)}</ol>
      {!notes.length && <p className="text-sm text-soft">{tx('Nadie ha comentado.', 'No comments yet.')}</p>}
    </Part>
  )
}
