"use client"

import { InstanceBackupsPanel } from "@/components/instance-backups-panel"
import { useInstance } from "@/components/instance-provider"
import { useI18n } from "@/i18n/locale-provider"

export default function InstanceBackupsPage() {
  const { t } = useI18n()
  const {
    instanceId,
    canSeeBackups,
    canEditBackups,
    busy,
    setBusy,
    setError,
    loadInstance
  } = useInstance()

  if (!canSeeBackups) {
    return (
      <p className="glass-card rounded-2xl px-4 py-6 text-muted">
        {t("instance.noEditPermission")}
      </p>
    )
  }

  return (
    <InstanceBackupsPanel
      instanceId={instanceId}
      canEdit={canEditBackups}
      busy={busy}
      setBusy={setBusy}
      onError={setError}
      onInstanceChanged={loadInstance}
    />
  )
}
