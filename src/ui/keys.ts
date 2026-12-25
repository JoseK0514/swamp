/** A Mac, or an iPad with a keyboard. */
export const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/** ⌘K or Ctrl K. In a field of a Mac, Ctrl K deletes until the end of the line, so there it stays with the field. */
export function asksToFind(e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'target'>, mac = MAC): boolean {
  if (e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey)) return false
  const at = e.target as HTMLElement | null
  return e.metaKey || !mac || !(at && (/^(INPUT|TEXTAREA)$/.test(at.tagName) || at.isContentEditable))
}
