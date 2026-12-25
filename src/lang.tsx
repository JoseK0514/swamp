import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Lang } from './domain/types'

/** What this person chose before. The first time, the language of the browser. English for every other one. */
export const firstLang = (chosen: string | null, browser = ''): Lang => (chosen === 'es' || chosen === 'en' ? chosen : /^es\b/i.test(browser) ? 'es' : 'en')

interface Value { lang: Lang; setLang: (lang: Lang) => void; tx: (es: string, en: string) => string }
const Context = createContext<Value>(null!)
/** Everything inside speaks this language, whatever the person chose, and nothing of it stays on the phone. `choose` is for a page with its own switch. */
export function Speak({ lang, choose = () => {}, children }: { lang: Lang; choose?: (lang: Lang) => void; children: ReactNode }) {
  return <Context value={{ lang, setLang: choose, tx: (es, en) => (lang === 'es' ? es : en) }}>{children}</Context>
}
/** Spanish first, English second. Keeping both side by side makes copy easy to change. */
export const useLang = () => useContext(Context)

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => { try { return firstLang(localStorage.getItem('lang'), navigator.language) } catch { return firstLang(null, navigator.language) } })
  useEffect(() => { document.documentElement.lang = lang }, [lang])
  const choose = (chosen: Lang) => {
    setLang(chosen)
    try { localStorage.setItem('lang', chosen) } catch { /* private mode */ }
  }
  return <Context value={{ lang, setLang: choose, tx: (es, en) => (lang === 'es' ? es : en) }}>{children}</Context>
}
