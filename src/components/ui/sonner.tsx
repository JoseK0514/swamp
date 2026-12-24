import { CheckCircleIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { Toaster as Sonner } from 'sonner'
import 'sonner/dist/styles.css'

// It works over an open sheet too, where the page behind ignores every click. With large text the button goes under the words.
export const Toaster = ({ label }: { label: string }) => (
  <Sonner containerAriaLabel={label} position="bottom-center" mobileOffset={{ bottom: 'calc(5.5rem + env(safe-area-inset-bottom))' }} icons={{ success: <CheckCircleIcon weight="fill" className="size-5 text-brand" />, error: <WarningCircleIcon weight="fill" className="size-5 text-bad" /> }}
    toastOptions={{ classNames: { toast: 'rounded-lg! border-transparent! shadow-lift! font-sans! text-sm! pointer-events-auto! max-[19rem]:flex-wrap!', icon: 'size-5!', content: 'min-w-0! max-[19rem]:basis-3/5!', actionButton: 'h-9! rounded-md! bg-transparent! px-3! text-sm! font-semibold! text-brand! hover:bg-muted!' } }} />
)
