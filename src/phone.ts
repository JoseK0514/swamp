/** A phone number of the United States always reads the same: 816-555-0177. An extension, another country or words stay as they were typed. */
export function phoneOf(typed: string): string {
  const text = typed.trim(), digits = text.replace(/\D/g, '')
  const ten = digits.length === 11 && digits[0] === '1' ? digits.slice(1) : digits
  return ten.length === 10 && /^[\d\s().+-]+$/.test(text) && !/^\+(?!1)/.test(text) ? `${ten.slice(0, 3)}-${ten.slice(3, 6)}-${ten.slice(6)}` : text
}
