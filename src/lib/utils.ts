import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// The type sizes are ours, so the merge has to know that text-title is a size and not a color.
const merge = extendTailwindMerge({ extend: { classGroups: { 'font-size': [{ text: ['title'] }] } } })
export const cn = (...inputs: ClassValue[]) => merge(clsx(inputs))
