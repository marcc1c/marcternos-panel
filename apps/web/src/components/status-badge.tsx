import { cn } from "@/lib/utils"
import type { InstanceStatus } from "@/lib/types"

const STATUS_LABELS: Record<InstanceStatus, string> = {
  running: "En marcha",
  stopped: "Parado",
  starting: "Arrancando",
  stopping: "Parando",
  error: "Error",
  unknown: "Desconocido"
}

const STATUS_STYLES: Record<InstanceStatus, string> = {
  running: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  stopped: "bg-stone-100 text-stone-700 ring-stone-200",
  starting: "bg-amber-100 text-amber-900 ring-amber-200",
  stopping: "bg-amber-100 text-amber-900 ring-amber-200",
  error: "bg-rose-100 text-rose-800 ring-rose-200",
  unknown: "bg-stone-100 text-stone-500 ring-stone-200"
}

interface StatusBadgeProps {
  status: InstanceStatus
  className?: string
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
        STATUS_STYLES[status],
        className
      )}
    >
      {STATUS_LABELS[status]}
    </span>
  )
}
