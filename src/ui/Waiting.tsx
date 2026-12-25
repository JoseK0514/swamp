import type { CSSProperties, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'

// The outlines of what is on its way, with the sizes of the real thing, so nothing moves when it arrives. `.wait` in styles.css hides each one for a moment: a fast answer never shows it.
// They use no hooks and nothing of the app, because vite.config.ts also writes three of them into the HTML, for before the program itself arrives.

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

/** A line of a finished paper. */
const Said = ({ className, end }: { className: string; /** At the right, like an amount. */ end?: boolean }) => <Words line={cn('h-[1.375rem]', end && 'justify-end')} className={className} />
const Big = ({ className }: { className: string }) => <span className="flex h-[1.2em] items-center"><Bone className={cn('h-4', className)} /></span>
/** A finished paper, for the customer's page and for a sheet. It has the parts of ui/PaperDoc.tsx, so `.paper` in styles.css gives it the same sizes. */
export const WaitPaper = ({ says }: { says?: string }) => (
  <Waits says={says}><div className="paper [--ink:var(--border)]!">
    <header><div><p className="company"><Big className="w-44" /></p><Said className="w-40" /><div className="sm:hidden"><Said className="w-32" /></div><Said className="w-28" /></div><p className="number sm:*:justify-end"><Said className="w-16" /><strong className="sm:*:justify-end"><Big className="w-24" /></strong></p></header>
    <dl><div className="wide">{['w-14', 'w-36', 'w-24', 'w-44'].map((w) => <Said key={w} className={w} />)}</div><div className="wide"><Said className="w-16" /><Said className="w-32" /></div>{['w-10', 'w-16'].map((w) => <div key={w}><Said className={w} /><Said className="w-24" /></div>)}</dl>
    <table><thead><tr><th><Said className="w-20" /></th><th><Said end className="w-10" /></th></tr></thead><tbody><tr><td><Said className="w-40" /><Said className="w-28" /></td><td><Said end className="w-16" /></td></tr></tbody><tbody className="sums"><tr><th><Said className="w-20" /></th><td><Said end className="w-14" /></td></tr><tr className="total"><th><Said className="w-12" /></th><td><Said end className="w-20" /></td></tr></tbody></table>
  </div></Waits>
)
/** The customer's page before its paper: the sentence that says where it stands, and the paper. */
export const WaitCustomer = ({ says }: { says?: string }) => <><Waits says={says}><span className="flex h-8 items-center"><Bone className="h-5 w-72" /></span><Words line="mt-1 h-6" className="w-44" /></Waits><WaitPaper /></>
/** The company and the number, in the bar over them. */
export const WaitCompany = () => <Waits><Words line="h-[1.375rem]" className="w-32" /><Words className="w-28" /></Waits>

/** The classes of the frame of the app (App.tsx), so its outline is the same one. On a phone, a message has room under the last thing of a page. */
export const FRAME = {
  page: 'flex min-h-dvh flex-col md:h-dvh md:overflow-hidden',
  grid: 'flex min-h-0 grow flex-col md:grid md:grid-cols-[14.5rem_minmax(0,1fr)]',
  top: 'flex min-h-13 shrink-0 items-center justify-between gap-2 bg-white px-2 md:hidden',
  side: 'hidden min-h-0 flex-col gap-1 overflow-y-auto p-3 md:flex',
  main: 'relative min-w-0 grow bg-white pb-36 md:my-2 md:mr-2 md:overflow-y-auto md:rounded-xl md:border md:border-transparent md:pb-0 md:shadow-card',
  bar: 'fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden',
  place: 'grid min-h-15 flex-1 place-content-center justify-items-center gap-0.5 text-[min(0.75rem,5vw)] font-medium',
}
/** The frame while the first answer comes. Nobody knows yet who is looking, so it has no names. `still`: nothing is on its way, and it says so in `children`. */
export const WaitFrame = ({ children, style, still }: { children?: ReactNode; style?: CSSProperties; still?: boolean }) => (
  <div className={FRAME.page} style={style}>
    <div className={FRAME.grid}>
      <div className={FRAME.top}>{!still && <Waits className="flex grow items-center justify-between px-2"><Words className="w-36" /><Bone className="size-7 rounded-full" /></Waits>}</div>
      <div className={FRAME.side}>{!still && <Waits><div className="flex min-h-11 items-center gap-2.5 px-2"><Bone className="size-7 rounded-md" /><Bone className="h-2.5 w-28" /></div><div className="mt-3 mb-4 h-9 rounded-md bg-white shadow-card" />{['w-14', 'w-10', 'w-20', 'w-24', 'w-14'].map((w, i) => <div key={i} className="mb-0.5 flex h-9 items-center gap-2.5 px-2.5"><Bone className="size-[1.125rem]" /><Bone className={cn('h-2.5', w)} /></div>)}</Waits>}</div>
      <main id="main" className={FRAME.main}>{children}</main>
    </div>
    <div className={FRAME.bar}>{[0, 1, 2, 3, 4].map((i) => <Waits key={i} className={cn(FRAME.place, still && 'invisible')}><Bone className="size-6 rounded-md" /><Words line="h-[1.375rem]" className="w-8" /></Waits>)}</div>
  </div>
)
/** The page of somebody who may have to sign in (SignIn.tsx). Its top stays in the same place whatever it says, so nothing goes up or down. */
export const DOOR = {
  page: 'min-h-dvh px-4 pt-[18dvh] pb-4 max-[19rem]:pt-4 [@media(max-height:560px)]:pt-4',
  card: 'mx-auto w-full max-w-sm rounded-xl border border-transparent bg-white p-6 shadow-card sm:p-8',
}
/** `logo` is the address of the signature, a different one in each build. Without children it is the outline of the form. */
export const WaitDoor = ({ logo, says, style, children }: { logo: string; says?: string; style?: CSSProperties; children?: ReactNode }) => (
  <main className={DOOR.page} style={style}><div className={DOOR.card}>
    {/* The file has room around it. This puts the Flag in line with the words below. A phone that does not show this page does not ask for it. */}
    <img src={logo} alt="NEVORA Field" width="1310" height="336" loading="lazy" className="-mt-3 -ml-[2.4%] mb-4 h-auto w-[90%]" />
    {children || <Waits says={says}><span className="mb-5 flex h-8 items-center"><Bone className="h-5 w-56" /></span><Words line="mb-1.5 h-3.5" className="w-20" /><Bone className="h-10 w-full rounded-md md:h-9 pointer-coarse:h-11" /><Bone className="mt-5 h-9 w-full rounded-md pointer-coarse:h-11" /><div className="mt-5 h-9 pointer-coarse:h-11" /></Waits>}
  </div></main>
)
/** The first page of the app, before its program arrives: both outlines. public/inside.js says which one this phone shows (styles.css). */
export const WaitApp = ({ logo }: { logo: string }) => <><div className="when-inside"><WaitFrame /></div><div className="when-outside"><WaitDoor logo={logo} /></div></>
/** The outline of the HTML was already moving. The one of the program goes on from the same moment. */
export const since = () => ({ '--since': `-${Math.round(Number([...document.querySelectorAll('#root .wait')].flatMap((x) => x.getAnimations())[0]?.currentTime ?? 0))}ms` }) as CSSProperties
/** Somebody of a company was here before, so the app is what comes. Anybody else may have to sign in first. */
export const inside = () => { try { return localStorage.getItem('inside') !== null } catch { return false } }

/** The customer's page before its program arrives (CustomerPage.tsx). */
export const WaitCustomerPage = () => (
  <div className="flex min-h-dvh flex-col">
    <div className="border-b border-line bg-white"><div className="mx-auto flex min-h-16 max-w-[44rem] items-center px-4 py-2.5 sm:px-6"><WaitCompany /></div></div>
    <main className="mx-auto w-full max-w-[44rem] grow space-y-6 px-4 pt-6 pb-8 sm:px-6 sm:pt-8"><WaitCustomer /></main>
  </div>
)
