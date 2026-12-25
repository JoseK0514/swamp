import { WarningCircleIcon } from '@phosphor-icons/react'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Toaster as Sonner, useSonner } from 'sonner'
import 'sonner/dist/styles.css'
import { Done, Grow } from '@/ui/flow'

/** What is at the bottom of the screen now, the last one on top. */
const floors: (() => number)[] = []
const measure = () => document.documentElement.style.setProperty('--floor', `${floors.at(-1)?.() ?? 0}px`)
addEventListener('resize', measure)
/** The messages stay above this: the bar of a phone or the buttons of a sheet, the last one that opened. */
export function useFloor(at: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = at.current!, sheet = el.closest<HTMLElement>('[role=dialog]')
    // From its size and not from where it is now, because the sheet can still be on its way.
    const height = () => el.offsetHeight + (sheet && matchMedia('(width >= 40rem)').matches ? (innerHeight - sheet.offsetHeight) / 2 : 0)
    const seen = new ResizeObserver(measure)
    seen.observe(el)
    if (sheet) seen.observe(sheet)
    floors.push(height)
    measure()
    return () => { seen.disconnect(); floors.splice(floors.indexOf(height), 1); measure() }
  }, [at])
}

/** In a sheet, over its buttons: a message gets its own room there, so it covers nothing that somebody may want to press. */
export function ToastRoom() {
  const { toasts } = useSonner(), count = toasts.length
  const [room, setRoom] = useState(0), at = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // The sheet on top is the one that has them.
    if (!count || [...document.querySelectorAll('[role=dialog]')].at(-1) !== at.current!.closest('[role=dialog]')) return setRoom(0)
    let frame = 0, tries = 0
    const look = () => {
      const first = document.querySelector<HTMLElement>('[data-sonner-toast][data-front=true]:not([data-removed=true])')
      // The ones behind it show their edge.
      if (first?.offsetHeight) setRoom(first.offsetHeight + (count - 1) * 14)
      else if (tries++ < 30) frame = requestAnimationFrame(look)
    }
    frame = requestAnimationFrame(look)
    return () => cancelAnimationFrame(frame)
  }, [toasts, count])
  return <div ref={at} aria-hidden="true" className="shrink-0"><Grow>{room > 0 && <div className="box-content py-3" style={{ height: room }} />}</Grow></div>
}

// Large text can make the buttons of a sheet very tall. Then a message goes over their first line and not over the title and the X.
const bottom = 'calc(min(var(--floor, 0px), 40dvh) + 0.75rem)'
// It works over an open sheet too, where the page behind ignores every click. With large text the button goes under the words.
export const Toaster = ({ label }: { label: string }) => (
  <Sonner containerAriaLabel={label} position="bottom-center" offset={{ bottom }} mobileOffset={{ bottom }} icons={{ success: <Done />, error: <WarningCircleIcon weight="fill" className="size-5 text-bad" /> }}
    toastOptions={{ classNames: { toast: 'rounded-lg! border-transparent! shadow-lift! font-sans! text-sm! pointer-events-auto! max-[19rem]:flex-wrap!', icon: 'size-5!', content: 'min-w-0! max-[19rem]:basis-3/5!', actionButton: 'h-9! pointer-coarse:h-11! max-[19rem]:h-auto! max-[19rem]:max-w-full! max-[19rem]:shrink! max-[19rem]:py-2! max-[19rem]:text-left! max-[19rem]:whitespace-normal! rounded-md! bg-transparent! px-3! text-sm! font-semibold! text-brand! hover:bg-muted!' } }} />
)
