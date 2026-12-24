import type { ReactNode } from 'react'

/** One small set, drawn like the marks on a work sheet: a 1.75 px line and square ends. */
const pictures = {
  today: <><path d="M4 5h16v15H4zM8 2.5v4M16 2.5v4" /><path d="M8 13.5l2.7 2.7L16 11" /></>,
  orders: <><path d="M5 3h14v18H5z" /><path d="M8.5 8h7M8.5 12h7M8.5 16h4" /></>,
  visits: <><path d="M12 21.5S5 15 5 9.8a7 7 0 0 1 14 0C19 15 12 21.5 12 21.5z" /><path d="M9.7 9.8h4.6" /></>,
  money: <><path d="M3 6h18v12H3z" /><path d="M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zM6 9v0M18 15v0" /></>,
  settings: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M13 4.5v5h4v-5zM7 14.5v5h4v-5z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  back: <path d="M14.5 5L7.5 12l7 7" />,
  next: <path d="M9.5 5l7 7-7 7" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  camera: <><path d="M3 7h5l1.5-2.5h5L16 7h5v12H3z" /><path d="M12 9.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z" /></>,
  phone: <path d="M4 4h4.5l1.8 4.6-2.4 1.8a12 12 0 0 0 5.7 5.7l1.8-2.4L20 15.5V20h-2C10.300 20 4 13.700 4 6z" />,
  search: <path d="M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.500 15.500L20.500 20.500" />,
} satisfies Record<string, ReactNode>
export type IconName = keyof typeof pictures
export const Icon = ({ name, className = 'size-5' }: { name: IconName; className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.75">{pictures[name]}</svg>
)
