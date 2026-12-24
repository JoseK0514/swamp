import { DotsThreeIcon, FileCsvIcon, FileDocIcon, FileIcon, FileImageIcon, FilePdfIcon, FileXlsIcon, FileZipIcon, LockSimpleIcon, RulerIcon, UploadSimpleIcon, type Icon as Picture } from '@phosphor-icons/react'
import { useId, useState, type DragEvent } from 'react'
import { Button as Base } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ALLOWED, isPicture } from '../../domain/files'
import { FOLDERS, type File as Stored, type Folder } from '../../domain/types'
import { sizeOf, useLabels, type Failure } from '../../labels'
import { useLang } from '../../lang'
import { cn } from '../../lib/utils'
import { newId, useStore } from '../../store'
import { Hint, Part, Rows, useAct } from '../../ui/bits'
import { Ask, Button } from '../../ui/kit'

// What arrives shows above what is stored, and what failed shows first with its reason. After Upload Stack, 21st.dev/@ham7a311/components/upload-stack.

const LOOK: [RegExp, Picture, string][] = [[/pdf/, FilePdfIcon, 'text-bad'], [/dwg|dxf/, RulerIcon, 'text-todo'], [/^image/, FileImageIcon, 'text-review'], [/sheet/, FileXlsIcon, 'text-brand'], [/csv/, FileCsvIcon, 'text-brand'], [/word/, FileDocIcon, 'text-todo'], [/zip/, FileZipIcon, 'text-soft']]
/** The folder that a file most likely belongs in. The person can change it. */
const guess = (name: string): Folder => (/\.(dwg|dxf)$/i.test(name) ? 'plans' : /\.(jpe?g|png|webp|heic)$/i.test(name) ? 'photos' : /receipt|recibo/i.test(name) ? 'receipts' : /permit|permiso/i.test(name) ? 'permits' : /contract|contrato|estimate|estimado/i.test(name) ? 'contracts' : 'other')

function Row({ file }: { file: Stored }) {
  const { view, fileUrl } = useStore()
  const { tx } = useLang()
  const { folder, when } = useLabels()
  const act = useAct()
  const [asking, setAsking] = useState(false)
  const [, Shape, tone] = LOOK.find(([r]) => r.test(file.type)) ?? [null, FileIcon, 'text-soft']
  return (
    <div className="flex items-center gap-3 py-2 pr-2 pl-3">
      {isPicture(file.type) ? <img src={fileUrl(file.id)} alt="" loading="lazy" className="size-9 rounded-sm object-cover outline outline-1 -outline-offset-1 outline-black/10" /> : <Shape aria-hidden="true" weight="duotone" className={cn('mx-0.5 size-7 shrink-0', tone)} />}
      <span className="min-w-0 grow"><a href={fileUrl(file.id)} target="_blank" rel="noreferrer" className="block truncate text-sm font-medium hover:underline">{file.name}</a><span className="block truncate text-xs text-soft">{folder[file.folder]}, {sizeOf(file.size)}, {when(file.at)}</span></span>
      {file.private && <Hint text={tx('El equipo no lo ve', 'Hidden from the crew')}><LockSimpleIcon tabIndex={0} aria-label={tx('El equipo no lo ve', 'Hidden from the crew')} className="size-4 shrink-0 text-soft" /></Hint>}
      {(view.owner || file.by === view.me.id) && <DropdownMenu>
        <DropdownMenuTrigger asChild><Base variant="ghost" size="icon-sm" className="text-soft" aria-label={tx(`Opciones de ${file.name}`, `Options for ${file.name}`)}><DotsThreeIcon weight="bold" /></Base></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          {view.owner && <>
            <DropdownMenuSub><DropdownMenuSubTrigger>{tx('Pasar a otra carpeta', 'Move to folder')}</DropdownMenuSubTrigger><DropdownMenuSubContent><DropdownMenuRadioGroup value={file.folder} onValueChange={(f) => void act({ do: 'editFile', id: file.id, set: { folder: f as Folder } })}>{FOLDERS.map((f) => <DropdownMenuRadioItem key={f} value={f}>{folder[f]}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup></DropdownMenuSubContent></DropdownMenuSub>
            <DropdownMenuCheckboxItem checked={!file.private} onCheckedChange={(on) => void act({ do: 'editFile', id: file.id, set: { private: !on } })}>{tx('El equipo lo ve', 'Crew can see it')}</DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
          </>}
          <DropdownMenuItem variant="destructive" onSelect={() => setAsking(true)}>{tx('Borrar', 'Delete')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>}
      {asking && <Ask title={tx('Borrar el archivo', 'Delete the file')} yes={tx('Borrar archivo', 'Delete file')} action={{ do: 'removeFile', id: file.id }} onClose={() => setAsking(false)}>{tx(`${file.name} se borra para todos. No se puede deshacer.`, `This deletes ${file.name} for everyone. You can’t undo it.`)}</Ask>}
    </div>
  )
}

interface Sending { id: string; file: File; part: number; failure: Failure | null; stop: () => void }
export function Files({ job, fixed }: { job: string; fixed: boolean }) {
  const { view, addFile } = useStore()
  const { tx } = useLang()
  const { problem } = useLabels()
  const id = useId()
  const [sending, setSending] = useState<Sending[]>([])
  const [over, setOver] = useState(false)
  const files = view.files.filter((f) => f.job === job).sort((a, b) => b.at.localeCompare(a.at))
  const may = !!view.owner || !fixed
  const change = (key: string, set: Partial<Sending>) => setSending((all) => all.map((s) => (s.id === key ? { ...s, ...set } : s)))
  const go = (file: File, key: string) => {
    const folder = guess(file.name)
    const { done, stop } = addFile(file, { id: key, job, folder: view.owner || !['contracts', 'receipts'].includes(folder) ? folder : 'other', onProgress: (part) => change(key, { part }) })
    setSending((all) => [...all.filter((s) => s.id !== key), { id: key, file, part: 0, failure: null, stop }])
    void done.then((failure) => (failure && failure !== 'stopped' ? change(key, { failure }) : setSending((all) => all.filter((s) => s.id !== key))))
  }
  const take = (list: FileList | null) => { for (const f of list ?? []) go(f, newId()) }
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); if (may) take(e.dataTransfer.files) }
  const rows = [...sending].sort((a, b) => Number(!!b.failure) - Number(!!a.failure))
  return (
    <div onDragOver={(e) => { if (may && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }} onDrop={drop} className={cn('rounded-lg outline-2 outline-offset-8 outline-transparent', over && 'outline-dashed outline-brand')}>
      <Part title={tx('Archivos', 'Files')} count={files.length || undefined} action={may && files.length > 0 && <Base asChild variant="ghost" size="sm"><label htmlFor={id}><UploadSimpleIcon aria-hidden="true" />{tx('Añadir', 'Add')}</label></Base>}>
        <input id={id} type="file" multiple accept={Object.keys(ALLOWED).map((x) => `.${x}`).join(',')} className="sr-only" onChange={(e) => { take(e.target.files); e.target.value = '' }} />
        {(files.length > 0 || rows.length > 0) ? <Rows>
          {rows.map((s) => (
            <div key={s.id} className="flex items-center gap-3 px-3 py-2.5">
              <span className="min-w-0 grow"><span className="block truncate text-sm font-medium">{s.file.name}</span>{s.failure ? <span role="alert" className="block text-xs text-bad">{problem[s.failure]}</span> : <span role="progressbar" aria-label={s.file.name} aria-valuenow={Math.round(s.part * 100)} aria-valuemin={0} aria-valuemax={100} className="mt-1.5 block h-1 overflow-clip rounded-full bg-line"><span className="block h-full origin-left bg-brand transition-[scale] duration-150" style={{ scale: `${s.part} 1` }} /></span>}</span>
              {s.failure && !['fileType', 'fileSize', 'full', 'notAllowed', 'noStorage'].includes(s.failure) && <Button size="sm" onClick={() => go(s.file, s.id)}>{tx('Reintentar', 'Retry')}</Button>}
              <Button look="quiet" size="sm" onClick={() => { s.stop(); setSending((all) => all.filter((x) => x.id !== s.id)) }}>{s.failure ? tx('Quitar', 'Dismiss') : tx('Detener', 'Cancel')}</Button>
            </div>
          ))}
          {files.map((f) => <Row key={f.id} file={f} />)}
        </Rows> : may ? <label htmlFor={id} className="flex min-h-16 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-input px-4 text-sm text-soft hover:border-brand hover:text-ink"><UploadSimpleIcon aria-hidden="true" className="size-4" />{tx('Suelta aquí planos, permisos o recibos', 'Drop plans, permits or receipts here')}</label> : <p className="text-sm text-soft">{tx('Sin archivos.', 'No files.')}</p>}
      </Part>
    </div>
  )
}
