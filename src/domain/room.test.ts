import { describe, expect, it } from 'vitest'
import { wordsFor } from '../words.ts'
import { MAX_COMPANY, MAX_STORE, roomState, startFile } from './files.ts'
import { seed } from './seed.ts'
import { nowFor } from './time.ts'
import { viewFor } from './view.ts'

const s = seed('2026-06-15'), [elena] = s.people
const words = (lang: 'es' | 'en') => wordsFor({ lang, view: viewFor(s, elena), today: '2026-06-15' })
const MB = 1e6, of = (used: number, limit = 600 * MB) => ({ used, limit })

describe('the space for photos and files', () => {
  it('leaves room for the daily copies in the free 1 GB', () => expect([MAX_COMPANY <= MAX_STORE, MAX_STORE <= 900 * MB]).toEqual([true, true]))
  it('says it from 80%, asks in Today from 95%, and is full when a photo does not fit', () => {
    expect([479, 480, 569, 570, 598.9, 599.1, 600].map((n) => roomState(of(n * MB)))).toEqual(['fine', 'low', 'low', 'last', 'last', 'full', 'full'])
    // Others filled the storage: this company has little, and cannot add more.
    expect(roomState(of(20 * MB, 20 * MB))).toBe('full')
  })
  it('says how much, what happens and what to do, in both languages', () => {
    expect(words('en').roomWords(of(120 * MB))).toEqual({ used: 'They use 120 MB of 600 MB.', what: null })
    expect(words('en').roomWords(of(500 * MB)).what).toBe('Once it’s full, nobody can add photos or files. Delete files you no longer need from their jobs, or ask whoever set up the app for you for more space.')
    expect(words('es').roomWords(of(600 * MB))).toEqual({ used: 'Usan 600 MB de 600 MB.', what: 'Ya no caben fotos ni archivos nuevos. Borra archivos que ya no necesites en sus trabajos, o pide más espacio a quien te instaló el programa.' })
  })
  it('is in Today only when somebody has to do something', () => {
    expect([120, 500].map((n) => words('en').roomLine(of(n * MB)))).toEqual([null, null])
    expect(words('en').roomLine(of(580 * MB))).toMatchObject({ fact: 'Little space left for photos and files', about: '580 MB of 600 MB. See what to do', bad: false, to: 'settings' })
    expect(words('es').roomLine(of(600 * MB))).toMatchObject({ fact: 'No caben más fotos ni archivos' })
  })
  it('counts what the server says, and not only the files that it sees', () => {
    const file = { id: 'new', job: 'o1', folder: 'plans' as const, name: 'a.pdf', size: 5, private: false }, now = nowFor(s, Date.parse('2026-06-15T16:00:00Z'))
    const add = (used: number) => { const r = startFile(s, elena, file, now, of(used)); return r.ok ? null : r.problem }
    expect([add(600 * MB - 5), add(600 * MB - 4)]).toEqual([null, 'full'])
  })
})
