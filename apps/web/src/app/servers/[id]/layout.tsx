"use client"

import { useParams } from "next/navigation"
import { InstanceProvider } from "@/components/instance-provider"
import { InstanceShell } from "@/components/instance-shell"

export default function InstanceLayout({
  children
}: {
  children: React.ReactNode
}) {
  const params = useParams<{ id: string }>()
  const instanceId = params.id

  return (
    <InstanceProvider instanceId={instanceId}>
      <InstanceShell>{children}</InstanceShell>
    </InstanceProvider>
  )
}
