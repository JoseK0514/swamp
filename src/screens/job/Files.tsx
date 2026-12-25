import { CaretDownIcon, DotsThreeIcon, FileCsvIcon, FileDocIcon, FileIcon, FileImageIcon, FilePdfIcon, FileXlsIcon, FileZipIcon, LockSimpleIcon, RulerIcon, UploadSimpleIcon, type Icon as Picture } from '@phosphor-icons/react'
import { useLayoutEffect, useRef, useState, type DragEvent } from 'react'
import { toast } from 'sonner'
import { Button as Base } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ALLOWED, guessFolder, isPicture, privateByDefault } from '../../domain/files'
import { FOLDERS, runs, type File as Stored, type Folder } from '../../domain/types'
import { sizeOf, useLabels } from '../../labels'
import { useLang } from '../../lang'
import { cn } from '../../lib/utils'
import { newId, useStore } from '../../store'
import { Part, Rows, useAct, useSoon } from '../../ui/bits'
import { Grow, useSettle } from '../../ui/flow'
import { dropUpload, upload, useUploads } from '../../uploads'
import { Ask, Button } from '../../ui/kit'

// What arrives shows above what is stored, and what failed shows first with its reason. After Upload Stack, 21st.dev/@ham7a311/components/upload-stack.

const LOOK: [RegExp, Picture, string][] = [[/pdf/, FilePdfIcon, 'text-bad'], [/dwg|dxf/, RulerIcon, 'text-todo'], [/^image/, FileImageIcon, 'text-review'], [/sheet/, FileXlsIcon, 'text-brand'], [/csv/, FileCsvIcon, 'text-brand'], [/word/, FileDocIcon, 'text-todo'], [/zip/, FileZipIcon, 'text-soft']]
function Row({ file }: { file: Stored }) {
  const { view, fileUrl } = useStore()
  const { tx } = useLang()
  const { folder, when } = useLabels()
  const act = useAct()
  const [asking, setAsking] = useState(false)
  const who = { owners: tx('Solo los dueños lo ven', 'Only owners see this'), crew: tx('El equipo lo ve', 'The crew sees it') }
  const [seen, hiding, see] = useSoon(file.private ? 'owners' : 'crew'), [inside, moving, put] = useSoon(file.folder), at = useSettle<HTMLDivElement>(`${file.private} ${file.folder}`)
  const sees = who[seen as keyof typeof who]
  const [, Shape, tone] = LOOK.find(([r]) => r.test(file.type)) ?? [null, FileIcon, 'text-soft']
  return (
    <div ref={at} className="flex items-center gap-3 py-2 pr-2 pl-3">
      {isPicture(file.type) ? <img src={fileUrl(file.id)} alt="" loading="lazy" className="size-9 shrink-0 rounded-sm bg-ink/8 object-cover text-transparent outline outline-1 -outline-offset-1 outline-black/10" /> : <Shape aria-hidden="true" weight="duotone" className={cn('mx-0.5 size-7 shrink-0 max-[19rem]:hidden', tone)} />}
      <div className="min-w-0 grow">
        <a href={fileUrl(file.id)} target="_blank" rel="noreferrer" title={`${file.name}, ${sizeOf(file.size)}`} className="relative block text-sm font-medium after:absolute after:inset-x-0 after:-top-2 after:-bottom-4 hover:underline"><span className="line-clamp-2 wrap-anywhere max-[19rem]:line-clamp-none">{file.name}</span></a>
        <p aria-busy={moving || undefined} className="text-xs text-soft aria-busy:opacity-70">{folder[inside]}, {when(file.at)}</p>
        {view.owner && <DropdownMenu>
          <DropdownMenuTrigger asChild><button type="button" aria-busy={hiding || undefined} aria-label={`${sees}. ${tx(`Cambiar quién ve ${file.name}`, `Change who sees ${file.name}`)}`} className="flex min-h-6 items-center gap-1 text-xs aria-busy:opacity-70 hover:underline pointer-coarse:min-h-11">{seen === 'owners' && <LockSimpleIcon aria-hidden="true" className="size-3.5 text-soft" />}{sees}<CaretDownIcon aria-hidden="true" className="size-3 text-soft" /></button></DropdownMenuTrigger>
          <DropdownMenuContent align="start"><DropdownMenuRadioGroup value={seen} onValueChange={(to) => void see(to, () => act({ do: 'editFile', id: file.id, set: { private: to === 'owners' } }))}><DropdownMenuRadioItem value="owners">{who.owners}</DropdownMenuRadioItem><DropdownMenuRadioItem value="crew">{who.crew}</DropdownMenuRadioItem></DropdownMenuRadioGroup></DropdownMenuContent>
        </DropdownMenu>}
      </div>
      {(view.owner || file.by === view.me.id) && <DropdownMenu>
        <DropdownMenuTrigger asChild><Base variant="ghost" size="icon-sm" className="text-soft" aria-label={tx(`Opciones de ${file.name}`, `Options for ${file.name}`)}><DotsThreeIcon weight="bold" /></Base></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          {view.owner && <>
            <DropdownMenuSub><DropdownMenuSubTrigger>{tx('Pasar a otra carpeta', 'Move to folder')}</DropdownMenuSubTrigger><DropdownMenuSubContent><DropdownMenuRadioGroup value={inside} onValueChange={(f) => void put(f as Folder, () => act({ do: 'editFile', id: file.id, set: { folder: f as Folder } }))}>{FOLDERS.map((f) => <DropdownMenuRadioItem key={f} value={f}>{folder[f]}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup></DropdownMenuSubContent></DropdownMenuSub>
            <DropdownMenuSeparator />
          </>}
          <DropdownMenuItem variant="destructive" onSelect={() => setAsking(true)}>{tx('Borrar', 'Delete')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>}
      {asking && <Ask title={tx('Borrar el archivo', 'Delete the file')} yes={tx('Borrar archivo', 'Delete file')} action={{ do: 'removeFile', id: file.id }} onClose={() => setAsking(false)}>{tx(`${file.name} se borra para todos. No se puede deshacer.`, `This deletes ${file.name} for everyone. You can’t undo it.`)}</Ask>}
    </div>
  )
}

export function Files({ job, fixed }: { job: string; fixed: boolean }) {
  const { view, addFile } = useStore()
  const { tx } = useLang()
  const { problem, reason } = useLabels()
  const [over, setOver] = useState(false)
  const files = view.files.filter((f) => f.job === job).sort((a, b) => b.at.localeCompare(a.at))
  const may = runs(view.me) || !fixed
  const here = { company: view.companyId, me: view.me.id, job }
  // One that arrived is already in the list, with the same id, so its row stays and only changes.
  const rows = useUploads().filter((u) => !files.some((f) => f.id === u.id) && u.job === job && u.company === here.company && u.me === here.me).sort((a, b) => Number(!!b.failure) - Number(!!a.failure))
  const go = async (file: File, id: string) => {
    const folder = guessFolder(file.name)
    const failure = await upload({ ...here, id, file }, (onProgress) => addFile(file, { id, job, folder: view.owner || !privateByDefault(folder) ? folder : 'other', onProgress }))
    // On its own page the row says it.
    if (failure && location.hash !== `#job-${job}`) toast.error(tx(`${file.name} no se guardó`, `${file.name} wasn’t saved`), { description: reason[failure], duration: Infinity, closeButton: true, action: { label: tx('Ver trabajo', 'Open job'), onClick: () => { location.hash = `job-${job}` } } })
  }
  const take = (list: FileList | null) => { for (const f of list ?? []) void go(f, newId()) }
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); if (may) take(e.dataTransfer.files) }
  // Inside its label, so the label shows the focus and the page stays where it is.
  const input = <input type="file" multiple accept={Object.keys(ALLOWED).map((x) => `.${x}`).join(',')} className="absolute inset-0 size-full cursor-pointer opacity-0 file:cursor-pointer" onChange={(e) => { take(e.target.files); e.target.value = '' }} />
  // The first file takes the place of the big field, and the keyboard goes to the one that stays.
  const add = useRef<HTMLLabelElement>(null), some = files.length + rows.length > 0, had = useRef(some)
  useLayoutEffect(() => { if (some && !had.current && document.activeElement === document.body) add.current?.querySelector('input')?.focus({ preventScroll: true }); had.current = some }, [some])
  const ring = 'relative cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand'
  return (
    <div onDragOver={(e) => { if (may && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }} onDrop={drop} className={cn('rounded-lg outline-2 outline-offset-8 outline-transparent transition-colors', over && 'outline-dashed outline-brand')}>
      <Part title={tx('Archivos', 'Files')} count={files.length || undefined} action={may && some && <Base asChild variant="ghost" size="sm" className={ring}><label ref={add}><UploadSimpleIcon aria-hidden="true" />{tx('Añadir', 'Add')}{input}</label></Base>}>
        <Grow>{some ? <Rows>
          {rows.map((u) => (
            <div key={u.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
              <span className="min-w-32 grow basis-0"><span className="line-clamp-2 text-sm font-medium wrap-anywhere">{u.file.name}</span>{u.failure ? <span role="alert" className="block text-xs text-bad">{problem[u.failure]}</span> : <span role="progressbar" aria-label={u.file.name} aria-valuenow={Math.round(u.part * 100)} aria-valuemin={0} aria-valuemax={100} className="mt-1.5 block h-1 overflow-clip rounded-full bg-line"><span className="block h-full origin-left bg-brand transition-[scale] duration-quick" style={{ scale: `${u.part} 1` }} /></span>}</span>
              <span className="flex">
                {u.failure && !['input', 'fileType', 'fileSize', 'full', 'notAllowed', 'noStorage'].includes(u.failure) && <Button size="sm" onClick={() => void go(u.file, u.id)}>{tx('Intentar otra vez', 'Try again')}</Button>}
                <Button look="quiet" size="sm" onClick={() => { u.stop(); dropUpload(u.id) }}>{u.failure ? tx('Quitar', 'Dismiss') : tx('Cancelar', 'Cancel')}</Button>
              </span>
            </div>
          ))}
          {files.map((f) => <Row key={f.id} file={f} />)}
        </Rows> : may ? <label className={cn('flex min-h-16 items-center justify-center gap-2 rounded-lg border border-dashed border-input px-4 text-sm text-soft hover:border-brand hover:text-ink', ring)}><UploadSimpleIcon aria-hidden="true" className="size-4 shrink-0" />{view.owner ? tx('Añade planos, permisos o recibos', 'Add plans, permits or receipts') : tx('Añade planos o fotos', 'Add plans or photos')}{input}</label> : <p className="text-sm text-soft">{tx('Sin archivos.', 'No files.')}</p>}</Grow>
      </Part>
    </div>
  )
}
