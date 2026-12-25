import { openerOf } from '@/components/ui/dialog'

// What somebody wrote and did not save, in any form of any screen. No screen has to do anything for it.
// While the page lives, the words are in its forms. A phone can take the page away, and a sign-in link can take its place, so then they wait in this tab (sessionStorage) and go back into the same form.
// They belong to one person in one company (`who`). Nobody else ever gets them, and signing out erases them.

type Control = HTMLElement & { value?: string; checked?: boolean }
export interface Word {
  /** The sheet, as it was when it opened, or '' for a form of the page. With anything else in it now, it is another one. */
  form: string
  title: string
  label: string
  /** Which one, of those with the same label. */
  nth: number
  was: string
  now: string
  /** Words that a person can read, and not a box or a choice. */
  text: boolean
}
export interface Kept { who: string; /** The address of its page. */ at: string; /** The button that opened the sheet, and the item when it is a menu. */ opener: { text: string; nth: number; item?: string } | null; photos: number; words: Word[] }

const KEY = 'typed'
/** Who is looking now, or '' while nobody is. */
let who = ''
export const dropKept = () => { try { sessionStorage.removeItem(KEY) } catch { /* Nothing was kept. */ } }
/** The words of somebody else, or of another company, go away as soon as this is known. */
export function belongTo(person: string) {
  who = person
  if (who && !readKept()) dropKept()
}
export function readKept(): Kept | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Kept | null
    return kept && who && kept.who === who ? kept : null
  } catch { return null }
}
export const writeKept = (kept: Omit<Kept, 'who'>) => { try { if (who) sessionStorage.setItem(KEY, JSON.stringify({ ...kept, who })) } catch { /* The words are still in the page. */ } }
/** For the sign-in page, which does not know who is coming. */
export const hasKept = () => { try { return sessionStorage.getItem(KEY) !== null } catch { return false } }

const isBox = (el: Element) => /^(checkbox|switch)$/.test(el.getAttribute('role') ?? '')
const isRadio = (el: Element) => (el as HTMLInputElement).type === 'radio'
const valueOf = (el: Control) => (isBox(el) ? el.getAttribute('aria-checked')! : isRadio(el) ? String(el.checked) : el.value ?? '')
const controls = (form: HTMLElement) => [...form.querySelectorAll<Control>('input:not([type=file], [aria-hidden=true]), textarea, select, [role=checkbox], [role=switch]')]
const labelOf = (el: Control) => (el.getAttribute('aria-label') ?? (el as HTMLInputElement).labels?.[0]?.textContent ?? '').trim()

/** What each control had before this person touched it. */
const before = new WeakMap<Element, string>()
const note = (el: Control) => { if (!before.has(el)) before.set(el, valueOf(el)) }
/** A form that stays on the page after it was saved. What it says now is how it starts, so nothing in it waits any more. */
export const asSaved = (form: HTMLElement) => controls(form).forEach((el) => before.set(el, valueOf(el)))
/** The last item that somebody chose in a menu. */
let item = ''
if (typeof document !== 'undefined') {
  document.addEventListener('focusin', (e) => { const el = e.target as Control; if (el.matches('input, textarea, select') && el.closest('form')) note(el) }, true)
  document.addEventListener('click', (e) => {
    const el = (e.target as Element).closest('[role=menuitem], [role=checkbox], [role=switch]')
    if (!el) return
    // A box still has here what it had before the tap.
    if (isBox(el)) { if (el.closest('form')) note(el as Control) } else item = said(el)
  }, true)
}

const sheets = new WeakMap<Element, { form: string; title: string }>()
/** Tells apart two sheets with the same title, such as the reports of two jobs. A short number, so what the sheet said does not stay on the phone. */
const sum = (text: string) => { let n = 5381; for (let i = 0; i < text.length; i++) n = (n * 33 + text.charCodeAt(i)) | 0; return (n >>> 0).toString(36) }

/** A sheet opened. If somebody was writing in this same one before, their words go back in. */
export function opened(form: HTMLElement) {
  const all = controls(form), title = form.querySelector('[data-slot=dialog-title]')?.textContent ?? ''
  all.forEach(note)
  const name = `${title} ${sum(form.textContent + all.map((el) => `\n${labelOf(el)}=${valueOf(el)}`).join(''))}`
  sheets.set(form, { form: name, title })
  // Once whoever opened it had time to draw it whole.
  const next = requestAnimationFrame(() => void putBack(form, name))
  return () => cancelAnimationFrame(next)
}

/** The forms that somebody can write in now. Not the one for signing in, and not the picture of a sheet that is leaving. */
const forms = () => [...document.querySelectorAll('form')].filter((f) => !f.closest('[inert], [data-door]') && !f.querySelector('[data-door]'))
function wordsIn(form: HTMLElement): Word[] {
  const seen = new Map<string, number>(), sheet = sheets.get(form) ?? { form: '', title: '' }
  return controls(form).flatMap((el) => {
    const label = labelOf(el), nth = seen.get(label) ?? 0, now = valueOf(el), was = before.get(el) ?? (isRadio(el) ? 'false' : now)
    seen.set(label, nth + 1)
    return now === was ? [] : [{ ...sheet, label, nth, was, now, text: !isBox(el) && !isRadio(el) && el.tagName !== 'SELECT' }]
  })
}
const photosIn = (form: HTMLElement) => form.querySelectorAll('img[src^="blob:"]').length

/** Whether somebody has something open that they did not save. It also keeps it in this tab, for when the page goes away. */
export function keep(at: string): boolean {
  const all = forms(), words = all.flatMap(wordsIn), photos = all.reduce((n, f) => n + photosIn(f), 0)
  if (!words.length && !photos) { dropKept(); return false }
  const sheet = all.map((f) => f.closest('[role=dialog]')).find(Boolean), button = sheet && openerOf(sheet)
  writeKept({ at, photos, words, opener: button ? { text: said(button), nth: alike(said(button)).indexOf(button), ...(isMenu(button) && { item }) } : null })
  return true
}
const isMenu = (el: Element) => el.getAttribute('aria-haspopup') === 'menu'
const said = (el: Element) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim()
const alike = (text: string) => [...document.querySelectorAll<HTMLElement>('#main button')].filter((el) => said(el) === text)

function set(el: Control, to: string) {
  if (isBox(el) || isRadio(el)) return el.click()
  // React hears the event only when the value changes behind its own setter.
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, to)
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
}
const frame = () => new Promise((done) => requestAnimationFrame(done))
/** One after the other, because one can bring the next. A field that says something else now keeps what it says. */
async function putBack(form: HTMLElement, name: string) {
  for (const word of readKept()?.words.filter((w) => w.form === name) ?? []) for (let i = 0; i < 20 && form.isConnected; i++) {
    const el = controls(form).filter((x) => labelOf(x) === word.label)[word.nth]
    if (!el) { await frame(); continue }
    note(el)
    if (valueOf(el) !== word.now && valueOf(el) !== word.was) break
    if (valueOf(el) !== word.now) set(el, word.now)
    const kept = readKept()
    if (kept) writeKept({ ...kept, words: kept.words.filter((w) => w.form !== word.form || w.label !== word.label || w.nth !== word.nth) })
    await frame()
    break
  }
}

/** After the page came back: opens the same sheet and puts the words in their places. The answer has the words that no longer have one. */
export async function goOn(at: string): Promise<{ back: boolean; photos: number; left: Word[] }> {
  const kept = readKept(), ends = Date.now() + 2000
  if (!kept) return { back: false, photos: 0, left: [] }
  const waits = () => readKept()?.words ?? []
  let pressed = !kept.opener
  while (kept.at === at && (waits().length || !pressed) && Date.now() < ends) {
    for (const form of forms()) if (!sheets.has(form)) await putBack(form, '')
    const button = !pressed && alike(kept.opener!.text)[kept.opener!.nth]
    if (button) {
      pressed = true
      button.focus({ preventScroll: true })
      // A menu opens with the keyboard, and not with a click.
      if (isMenu(button)) button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      else button.click()
    }
    if (pressed && kept.opener?.item) [...document.querySelectorAll<HTMLElement>('[role=menu][data-state=open] [role=menuitem]')].find((el) => said(el) === kept.opener!.item)?.click()
    await frame()
  }
  const left = waits().filter((w) => w.text && w.now.trim())
  if (!left.length) dropKept()
  return { back: waits().length < kept.words.length, photos: kept.photos, left }
}
