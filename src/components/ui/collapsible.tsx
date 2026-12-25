import type { ComponentProps } from 'react'
import { Collapsible as Primitive } from 'radix-ui'
import { Grow } from '@/ui/flow'

export const Collapsible = Primitive.Root
export const CollapsibleTrigger = Primitive.Trigger

/** Radix says if it is open and Grow moves it. With `forceMount` the fields of a closed one stay in the form. */
const Inside = ({ hidden: _, style: __, ref: ___, 'data-state': state, ...props }: ComponentProps<typeof Grow> & { ref?: unknown; 'data-state'?: string }) => <Grow open={state === 'open'} {...props} />
/** `show` brings it into view once it is open. */
export const CollapsibleContent = ({ forceMount, children, ...props }: ComponentProps<typeof Primitive.Content> & { show?: boolean }) => (
  <Primitive.Content asChild forceMount><Inside keep={forceMount} {...(props as object)}>{children}</Inside></Primitive.Content>
)
