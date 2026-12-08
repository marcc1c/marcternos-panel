"use client"

import { InstanceFilesPanel } from "@/components/instance-files-panel"
import { useInstance } from "@/components/instance-provider"
import { useI18n } from "@/i18n/locale-provider"

export default function InstanceFilesPage() {
  const { t } = useI18n()
  const { instanceId, canSeeFiles, canEditFiles, setError } = useInstance()

  if (!canSeeFiles) {
    return (
      <p className="glass-card rounded-2xl px-4 py-6 text-muted">
        {t("instance.noEditPermission")}
      </p>
    )
  }

  return (
    <InstanceFilesPanel
      instanceId={instanceId}
      canManage={canEditFiles}
      onError={setError}
    />
  )
}
