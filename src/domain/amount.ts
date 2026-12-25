/** Reads an amount as people type it: "1200", "1,200.50", "$85" and, in Spanish, "85,50". Gives plain digits, an empty text for nothing, or null when it is not clear. */
export function readAmount(typed: string, max = Infinity): string | null {
  const text = typed.replace(/[$%\s]/g, '')
  if (/^-?(\d+\.?\d*|\.\d+)$/.test(text)) return text.replace(/\.$/, '')
  if (text === '') return ''
  // "4,225" is a thousand dollars, or a percent with three decimals. The largest value that fits says which.
  if (max < 1000 ? /^-?\d+,\d+$/.test(text) : /^-?\d+,\d{1,2}$/.test(text)) return text.replace(',', '.')
  return /^-?\d{1,3}(,\d{3})+(\.\d*)?$/.test(text) ? text.replace(/,/g, '').replace(/\.$/, '') : null
}
export const placesOf = (amount: string): number => amount.split('.')[1]?.length ?? 0
