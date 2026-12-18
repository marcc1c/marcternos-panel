"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useInstance } from "@/components/instance-provider"

export default function InstanceAddonsPage() {
  const router = useRouter()
  const { instanceId } = useInstance()

  useEffect(() => {
    router.replace(`/servers/${instanceId}/files`)
  }, [instanceId, router])

  return null
}
