"use client"

import { useI18n } from "@/i18n/locale-provider"
import { cn } from "@/lib/utils"
import type { InstanceStatus } from "@/lib/types"

const STATUS_STYLES: Record<InstanceStatus, string> = {
  running: "bg-success-soft text-success-fg ring-success-fg/25",
  stopped: "bg-surface-muted text-muted ring-border",
  starting: "bg-warning-soft text-warning-fg ring-warning-fg/25",
  stopping: "bg-warning-soft text-warning-fg ring-warning-fg/25",
  error: "bg-danger-soft text-danger-fg ring-danger-fg/25",
  unknown: "bg-surface-muted text-muted ring-border"
}

interface StatusBadgeProps {
  status: InstanceStatus
  className?: string
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const { t } = useI18n()

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
        STATUS_STYLES[status],
        className
      )}
    >
      {t(`status.${status}`)}
    </span>
  )
}
