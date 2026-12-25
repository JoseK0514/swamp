import { expect, it } from 'vitest'
import { placesOf, readAmount } from './amount.ts'

it('reads an amount as people type it, in both languages', () => {
  const all = { '': '', ' ': '', '1200': '1200', '1,200': '1200', '1,200.50': '1200.50', '$ 85': '85', '85,50': '85.50', '85,5': '85.5', '12.': '12', '.5': '.5', '1,234,567.89': '1234567.89', '-5': '-5', '0': '0' }
  expect(Object.keys(all).map((x) => readAmount(x))).toEqual(Object.values(all))
})
it('takes a comma in a percent as its decimals, because a thousand percent does not exist', () => expect(['8,25', '4,225', '11.5', '10 %'].map((x) => readAmount(x, true))).toEqual(['8.25', '4.225', '11.5', '10']))
it('never guesses what is not clear', () => expect(['abc', '1.200,50', '1,20,300', '12,3456', '1.2.3', '5e3', '--5', '-'].map((x) => readAmount(x))).toEqual(Array(8).fill(null)))
it('never joins two amounts, or an amount and something else', () => {
  expect(['10 20', '12 34', '1 200', '$100 $200', '$100$200', '10%5', '5 0%', '$1,20 0', '10 %', '%10', '$', '$$5', '5$5', '$5$ 5', '1\u00a0200', '100 USD'].map((x) => readAmount(x))).toEqual(Array(16).fill(null))
  expect(['10 20', '8 .25', '10%5', '5%%', '%8', '$8', '%'].map((x) => readAmount(x, true))).toEqual(Array(7).fill(null))
  expect([' 1,200.50 ', '$ 85', '85 $', '$1,234.5', '\u00a085'].map((x) => readAmount(x))).toEqual(['1200.50', '85', '85', '1234.5', '85'])
})
it('counts decimals', () => expect(['5', '5.1', '5.125'].map(placesOf)).toEqual([0, 1, 3]))
