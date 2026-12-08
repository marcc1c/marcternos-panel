"use client"

import { InstanceGamerulesPanel } from "@/components/instance-gamerules-panel"
import { useInstance } from "@/components/instance-provider"

export default function InstanceGamerulesPage() {
  const { instanceId, canEditProps, setError } = useInstance()

  return (
    <InstanceGamerulesPanel
      instanceId={instanceId}
      canEdit={canEditProps}
      onError={setError}
    />
  )
}
