/** Reads an amount as people type it: "1200", "1,200.50", "$85" and, in Spanish, "85,50". Gives plain digits, an empty text for nothing, or null when it is not clear. A space or a sign in the middle is not clear, because "10 20" can be two amounts. `percent` takes its own sign and no dollars. */
export function readAmount(typed: string, percent = false): string | null {
  const text = typed.trim().replace(percent ? /\s*%$/ : /^\$\s*|\s*\$$/, '')
  if (/^-?(\d+\.?\d*|\.\d+)$/.test(text)) return text.replace(/\.$/, '')
  if (typed.trim() === '') return ''
  // "4,225" is a thousand dollars, or a percent with three decimals.
  if (percent ? /^-?\d+,\d+$/.test(text) : /^-?\d+,\d{1,2}$/.test(text)) return text.replace(',', '.')
  return /^-?\d{1,3}(,\d{3})+(\.\d*)?$/.test(text) ? text.replace(/,/g, '').replace(/\.$/, '') : null
}
export const placesOf = (amount: string): number => amount.split('.')[1]?.length ?? 0
