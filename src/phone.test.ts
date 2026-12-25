import { expect, it } from 'vitest'
import { phoneOf } from './phone'

it('writes every number of the United States the same way', () => {
  for (const typed of ['8165550177', '816-555-0177', '(816) 555-0177', '816.555.0177', ' 816 555 0177 ', '+1 816 555 0177', '1-816-555-0177']) expect(phoneOf(typed)).toBe('816-555-0177')
})
it('leaves the rest as it was typed', () => {
  for (const typed of ['', '555-0177', '816-555-0177 ext. 4', '816-555-0177 / 816-555-0178', '+52 55 5555 0177', '+34 655 550 177', 'Ask for Rose']) expect(phoneOf(typed)).toBe(typed)
})
