import { CheckCircleIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { Toaster as Sonner } from 'sonner'
import 'sonner/dist/styles.css'

export const Toaster = () => (
  <Sonner position="bottom-center" mobileOffset={{ bottom: 88 }} icons={{ success: <CheckCircleIcon weight="fill" className="size-5 text-brand" />, error: <WarningCircleIcon weight="fill" className="size-5 text-bad" /> }}
    toastOptions={{ classNames: { toast: 'rounded-lg! border-transparent! shadow-lift! font-sans! text-sm!' } }} />
)
