import type { Day } from './types.ts'

const inPuertoRico = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico', year: 'numeric', month: '2-digit', day: '2-digit' })
export const dayOf = (at: number): Day => inPuertoRico.format(at)

const DAY = 86400_000
export const addDays = (day: Day, n: number): Day => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10)
export const daysBetween = (from: Day, to: Day) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)
