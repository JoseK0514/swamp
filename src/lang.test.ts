import { expect, it } from 'vitest'
import { firstLang } from './lang'

it('begins in the language of the browser, in English for any other, and then in the one the person chose', () => {
  expect(['es', 'es-MX', 'ES-us', 'en-US', 'fr', 'est', '', undefined].map((browser) => firstLang(null, browser))).toEqual(['es', 'es', 'es', 'en', 'en', 'en', 'en', 'en'])
  expect([firstLang('en', 'es-MX'), firstLang('es', 'en-US'), firstLang('fr', 'es')]).toEqual(['en', 'es', 'es'])
})
