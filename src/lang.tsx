import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Lang } from './domain/types'

interface Value { lang: Lang; setLang: (lang: Lang) => void; tx: (es: string, en: string) => string }
const Context = createContext<Value>(null!)
/** Spanish first, English second. Keeping both side by side makes copy easy to change. */
export const useLang = () => useContext(Context)

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => { try { return localStorage.getItem('lang') === 'en' ? 'en' : 'es' } catch { return 'es' } })
  useEffect(() => {
    document.documentElement.lang = lang
    try { localStorage.setItem('lang', lang) } catch { /* private mode */ }
  }, [lang])
  return <Context value={{ lang, setLang, tx: (es, en) => (lang === 'es' ? es : en) }}>{children}</Context>
}
