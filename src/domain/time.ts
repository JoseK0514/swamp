import { DEFAULTS, type Day, type Now, type State, type Zone } from './types.ts'

/** The day it is in that zone, wherever the server or the phone is. */
export const dayOf = (at: number, zone: Zone): Day => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)

export const zoneOf = (s: Pick<State, 'settings'>): Zone => s.settings[0]?.zone ?? DEFAULTS.zone
/** Now, for one company. This is the only place that says what day it is. */
export const nowFor = (s: Pick<State, 'settings'>, at: number): Now => ({ today: dayOf(at, zoneOf(s)), at: new Date(at).toISOString() })

const DAY = 86400_000
export const addDays = (day: Day, n: number): Day => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10)
export const daysBetween = (from: Day, to: Day) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)
