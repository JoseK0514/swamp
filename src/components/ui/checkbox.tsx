"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Checkbox as CheckboxPrimitive } from "radix-ui"

function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "peer size-[1.125rem] shrink-0 rounded-[4px] border border-input transition-[background-color,border-color] disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground dark:bg-input/30 dark:aria-invalid:ring-destructive/40 dark:data-[state=checked]:bg-primary",
        className
      )}
      {...props}
    >
      {/* Always there, so a tap draws it and a page that opens does not. */}
      <CheckboxPrimitive.Indicator forceMount data-slot="checkbox-indicator" className="group grid place-content-center text-current">
        <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-4"><path d="M3.8 8.4l2.8 2.7 5.6-6" pathLength="1" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1" className="opacity-0 transition-[stroke-dashoffset,opacity] duration-leave [stroke-dashoffset:1] group-data-[state=checked]:opacity-100 group-data-[state=checked]:[stroke-dashoffset:0]" /></svg>
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
