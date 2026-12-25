import type { CSSProperties, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'

// The outlines of what is on its way, with the sizes of the real thing, so nothing moves when it arrives. `.wait` in styles.css hides each one for a moment: a fast answer never shows it.
// They use no hooks and nothing of the app, because vite.config.ts also writes two of them into the HTML, for before the program itself arrives.

const Bone = ({ className }: { className: string }) => <span className={cn('block max-w-full rounded-sm bg-ink/8', className)} />
/** A line of text: the bar is thinner than its line, which keeps the height of the words. */
const Words = ({ line = 'h-5', className }: { line?: string; className: string }) => <span className={cn('flex items-center', line)}><Bone className={cn('h-2.5', className)} /></span>

/** `says` is for a screen reader. */
const Waits = ({ says, className, children }: { says?: string; className?: string; children: ReactNode }) => (
  <div role={says ? 'status' : undefined} className={cn('wait', className)}>{says && <span className="sr-only">{says}</span>}<div aria-hidden="true" className="contents">{children}</div></div>
)

const WIDTHS = ['w-3/5', 'w-2/5', 'w-1/2', 'w-1/3']
/** Rows of a list, in their white card. `lines` is how many lines each one has. */
const Rows = ({ count, lines = 2 }: { count: number; lines?: number }) => (
  <div className="rows overflow-clip rounded-lg border border-transparent bg-white shadow-card">
    {Array.from({ length: count }, (_, i) => <div key={i} className="grow-box"><div className="px-4 py-3">{Array.from({ length: lines }, (_, at) => <Words key={at} className={WIDTHS[(i + at * 2) % 4]} />)}</div></div>)}
  </div>
)
const Title = () => <div className="mb-2 flex min-h-9 items-center"><Words className="w-28" /></div>
/** The bar at the top of a page, with its line. */
const Bar = ({ children }: { children: ReactNode }) => <div className="border-b border-line"><div className="flex min-h-14 items-center justify-between gap-3 px-4 py-1.5 md:px-6">{children}</div></div>
const Press = () => <Bone className="h-9 w-32 rounded-md pointer-coarse:h-11" />

export const WaitRows = ({ says, count = 5, lines }: { says?: string; count?: number; lines?: number }) => <Waits says={says}><Rows count={count} lines={lines} /></Waits>

/** The columns of the board. */
export const WaitBoard = ({ says }: { says?: string }) => (
  <Waits says={says} className="flex min-h-0 grow items-stretch gap-3 overflow-x-clip px-4 pt-4 pb-4 md:px-6">
    {[2, 3, 2, 1, 2].map((cards, at) => <div key={at} className="flex min-w-44 flex-1 flex-col rounded-lg bg-canvas p-2"><div className="flex h-8 items-center px-1.5"><Bone className="h-2.5 w-24" /></div><div className="mt-1 space-y-2">{Array.from({ length: cards }, (_, i) => <div key={i} className="space-y-2 rounded-md bg-white p-3 shadow-card"><Words className="w-1/2" /><Words className="w-4/5" /><Words line="h-6" className="w-3/5" /></div>)}</div></div>)}
  </Waits>
)

/** The page of a job: its bar, its name, the details at the side and the lists. */
export const WaitJob = ({ says }: { says?: string }) => (
  <Waits says={says}>
    <Bar><Words className="w-20" /><Press /></Bar>
    <div className="grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 px-4 py-6 md:px-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="lg:col-span-2"><Words line="mb-1 h-5" className="w-20" /><span className="flex h-8 items-center"><Bone className="h-5 w-80" /></span></div>
      <div className="space-y-6 lg:order-last lg:space-y-8"><div><div className="max-lg:hidden"><Title /></div><Rows count={4} lines={1} /></div><div><Title /><Rows count={3} lines={1} /></div></div>
      <div className="space-y-8"><div><Title /><Rows count={4} lines={1} /></div><div><Title /><Rows count={2} /></div></div>
    </div>
  </Waits>
)
/** Any other page: its bar with its name, and lists. */
export const WaitPage = ({ says, board }: { says?: string; /** On a wide screen it opens the board. */ board?: boolean }) => (
  <Waits says={says} className={board ? 'flex min-h-full flex-col' : undefined}>
    <Bar><span className="flex h-8 items-center"><Bone className="h-5 w-32" /></span><Press /></Bar>
    {board && <div className="flex grow flex-col max-lg:hidden"><div className="px-6 pt-4"><Bone className="h-9 w-72 rounded-md" /></div><WaitBoard /></div>}
    <div className={cn('max-w-3xl space-y-8 px-4 py-6 md:px-6', board && 'lg:hidden')}><div><Title /><Rows count={4} /></div><div><Title /><Rows count={3} /></div></div>
  </Waits>
)

/** A finished paper, for the customer's page and for a sheet. */
export const WaitPaper = ({ says }: { says?: string }) => (
  <Waits says={says}><div className="paper">
    <div className="flex justify-between gap-4"><div className="grow"><Words line="h-7" className="h-4 w-44" /><Words className="w-32" /><Words className="w-28" /></div><div><Words className="w-16" /><Words line="h-7" className="h-4 w-24" /></div></div>
    <div className="grid grid-cols-2 gap-x-8 gap-y-5 border-t-2 border-line pt-5">{['w-28', 'w-36', 'w-20', 'w-24'].map((w) => <div key={w}><Words className="w-14" /><Words className={w} /></div>)}</div>
    <div>{['w-3/5', 'w-2/5', 'w-1/3'].map((w) => <div key={w} className="flex justify-between gap-4 border-b border-line py-2.5"><span className="grow"><Words className={w} /></span><Words className="w-16" /></div>)}</div>
  </div></Waits>
)
/** The customer's page before its paper: the sentence that says where it stands, and the paper. */
export const WaitCustomer = ({ says }: { says?: string }) => <><Waits says={says}><span className="flex h-8 items-center"><Bone className="h-5 w-72" /></span></Waits><WaitPaper /></>

/** The classes of the frame of the app (App.tsx), so its outline is the same one. */
export const FRAME = {
  page: 'flex min-h-dvh flex-col md:h-dvh md:overflow-hidden',
  grid: 'flex min-h-0 grow flex-col md:grid md:grid-cols-[14.5rem_minmax(0,1fr)]',
  top: 'flex h-13 shrink-0 items-center justify-between gap-2 bg-white px-2 md:hidden',
  side: 'hidden min-h-0 flex-col gap-1 overflow-y-auto p-3 md:flex',
  main: 'relative min-w-0 grow bg-white pb-20 md:my-2 md:mr-2 md:overflow-y-auto md:rounded-xl md:border md:border-transparent md:pb-0 md:shadow-card',
  bar: 'fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden',
  place: 'grid min-h-15 flex-1 place-content-center justify-items-center gap-0.5 text-[min(0.75rem,5vw)] font-medium',
}
/** The frame while the first answer comes. Nobody knows yet who is looking, so it has no names. */
export const WaitFrame = ({ children, style }: { children?: ReactNode; style?: CSSProperties }) => (
  <div className={FRAME.page} style={style}>
    <div className={FRAME.grid}>
      <div className={FRAME.top}><Waits className="flex grow items-center justify-between px-2"><Words className="w-36" /><Bone className="size-7 rounded-full" /></Waits></div>
      <div className={FRAME.side}><Waits><div className="flex min-h-11 items-center gap-2.5 px-2"><Bone className="size-7 rounded-md" /><Bone className="h-2.5 w-28" /></div><div className="mt-3 mb-4 h-9 rounded-md bg-white shadow-card" />{['w-14', 'w-10', 'w-20', 'w-24', 'w-14'].map((w, i) => <div key={i} className="mb-0.5 flex h-9 items-center gap-2.5 px-2.5"><Bone className="size-[1.125rem]" /><Bone className={cn('h-2.5', w)} /></div>)}</Waits></div>
      <main id="main" className={FRAME.main}>{children}</main>
    </div>
    <div className={FRAME.bar}>{[0, 1, 2, 3, 4].map((i) => <Waits key={i} className={FRAME.place}><Bone className="size-6 rounded-md" /><Words line="h-[1.375rem]" className="w-8" /></Waits>)}</div>
  </div>
)
/** The customer's page before its program arrives (CustomerPage.tsx). */
export const WaitCustomerPage = () => (
  <div className="flex min-h-dvh flex-col">
    <div className="border-b border-line bg-white"><div className="min-h-16" /></div>
    <main className="mx-auto w-full max-w-[44rem] grow space-y-6 px-4 pt-6 pb-8 sm:px-6 sm:pt-8"><WaitCustomer /></main>
  </div>
)
