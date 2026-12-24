import { ArrowLeftIcon, CalendarBlankIcon, CameraIcon, CaretLeftIcon, CaretRightIcon, CheckIcon, CurrencyDollarIcon, GearSixIcon, KanbanIcon, MagnifyingGlassIcon, PhoneIcon, PlusIcon, PrinterIcon, SunHorizonIcon, XIcon, type Icon as Picture } from '@phosphor-icons/react'

/** The icons that a name chooses. Everything comes from Phosphor: regular, and filled for the place you are in. */
const pictures = {
  today: SunHorizonIcon, jobs: KanbanIcon, schedule: CalendarBlankIcon, money: CurrencyDollarIcon, settings: GearSixIcon,
  plus: PlusIcon, close: XIcon, back: ArrowLeftIcon, before: CaretLeftIcon, next: CaretRightIcon, check: CheckIcon, camera: CameraIcon, phone: PhoneIcon, print: PrinterIcon, search: MagnifyingGlassIcon,
} satisfies Record<string, Picture>
export type IconName = keyof typeof pictures
export function Icon({ name, className = 'size-4', full }: { name: IconName; className?: string; full?: boolean }) {
  const Shape = pictures[name]
  return <Shape aria-hidden="true" weight={full ? 'fill' : 'regular'} className={`shrink-0 ${className}`} />
}
