"use client"

import { FormEvent, useEffect, useState } from "react"
import { useInstance } from "@/components/instance-provider"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/i18n/locale-provider"
import { apiFetch } from "@/lib/api"
import type { PropertiesResponse } from "@/lib/types"

export default function InstancePropertiesPage() {
  const { t } = useI18n()
  const { instanceId, busy, setBusy, setError, canEditProps } = useInstance()
  const [properties, setProperties] = useState<Record<string, string>>({})
  const [propertiesText, setPropertiesText] = useState("")

  useEffect(() => {
    const loadProperties = async () => {
      try {
        const data = await apiFetch<PropertiesResponse>(
          `/api/instances/${instanceId}/properties`
        )
        setProperties(data.properties ?? {})
        setPropertiesText(
          Object.entries(data.properties ?? {})
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, value]) => `${key}=${value}`)
            .join("\n")
        )
      } catch (err) {
        setError(
          err instanceof Error ? err.message : t("instance.propertiesError")
        )
      }
    }
    void loadProperties()
  }, [instanceId, setError, t])

  const handleSaveProperties = async (event: FormEvent) => {
    event.preventDefault()
    if (!canEditProps) {
      return
    }
    setBusy(true)
    setError(null)
    try {
      const next: Record<string, string> = {}
      for (const line of propertiesText.split(/\r?\n/)) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith("#")) {
          continue
        }
        const eq = trimmed.indexOf("=")
        if (eq === -1) {
          continue
        }
        next[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1)
      }
      const saved = await apiFetch<PropertiesResponse>(
        `/api/instances/${instanceId}/properties`,
        { method: "PUT", body: { properties: next } }
      )
      setProperties(saved.properties)
      setPropertiesText(
        Object.entries(saved.properties)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, value]) => `${key}=${value}`)
          .join("\n")
      )
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("instance.savePropertiesError")
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-4" aria-label={t("instance.tabProperties")}>
      <p className="text-sm text-muted">{t("instance.propertiesHelp")}</p>
      <form
        onSubmit={(event) => void handleSaveProperties(event)}
        className="space-y-3"
      >
        <textarea
          aria-label="server.properties"
          className="glass-console min-h-72 w-full rounded-2xl p-4 text-xs leading-5 outline-none focus:ring-2 focus:ring-accent/40"
          value={propertiesText}
          onChange={(event) => setPropertiesText(event.target.value)}
          readOnly={!canEditProps}
        />
        {canEditProps ? (
          <Button type="submit" disabled={busy}>
            {t("instance.saveProperties")}
          </Button>
        ) : (
          <p className="text-sm text-muted">{t("instance.noEditPermission")}</p>
        )}
      </form>
      {Object.keys(properties).length === 0 ? (
        <p className="text-sm text-muted">{t("instance.noPropertiesYet")}</p>
      ) : null}
    </section>
  )
}
