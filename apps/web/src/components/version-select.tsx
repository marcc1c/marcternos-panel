"use client"

import { useEffect, useState } from "react"
import { Field, Input, Select } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { ApiError, apiFetch } from "@/lib/api"
import type { InstanceSoftware } from "@/lib/types"

interface VersionCatalogResponse {
  software: string
  versions: string[]
  cachedAt: string
  stale: boolean
  source: string
}

interface VersionSelectProps {
  software: InstanceSoftware
  value: string
  onChange: (version: string) => void
  id?: string
  disabled?: boolean
}

export function VersionSelect({
  software,
  value,
  onChange,
  id = "instance-version",
  disabled
}: VersionSelectProps) {
  const { t } = useI18n()
  const [versions, setVersions] = useState<string[]>([])
  const [hint, setHint] = useState<string | null>(null)
  const [custom, setCustom] = useState(false)

  useEffect(() => {
    let cancelled = false
    setHint(null)
    void (async () => {
      try {
        const data = await apiFetch<VersionCatalogResponse>(
          `/api/catalog/versions?software=${encodeURIComponent(software)}`
        )
        if (cancelled) {
          return
        }
        const list = data.versions.filter(
          (version) => version.toUpperCase() !== "LATEST"
        )
        setVersions(list)
        setHint(
          data.stale
            ? t("versionSelect.catalogCached", { source: data.source })
            : t("versionSelect.catalogSource", { source: data.source })
        )
        if (list.length > 0 && (!value || value.toUpperCase() === "LATEST" || !list.includes(value))) {
          onChange(list[0]!)
        }
      } catch (err) {
        if (cancelled) {
          return
        }
        setVersions([])
        setHint(
          err instanceof ApiError
            ? err.message
            : t("versionSelect.loadError")
        )
        setCustom(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [software, t])

  const inList = versions.includes(value)

  return (
    <div className="space-y-2">
      <Field
        label={t("versionSelect.label")}
        htmlFor={id}
        hint={hint ?? t("versionSelect.hintDefault")}
      >
        {custom || !inList ? (
          <Input
            id={id}
            disabled={disabled}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder={t("versionSelect.placeholder")}
          />
        ) : (
          <Select
            id={id}
            disabled={disabled}
            value={value}
            onChange={(event) => {
              if (event.target.value === "__custom__") {
                setCustom(true)
                return
              }
              onChange(event.target.value)
            }}
          >
            {versions.map((version) => (
              <option key={version} value={version}>
                {version}
              </option>
            ))}
            <option value="__custom__">{t("versionSelect.other")}</option>
          </Select>
        )}
      </Field>
      {custom || !inList ? (
        <button
          type="button"
          className="text-xs font-medium text-accent-fg hover:underline"
          onClick={() => {
            setCustom(false)
            if (!versions.includes(value) && versions[0]) {
              onChange(versions[0])
            }
          }}
        >
          {t("versionSelect.backToCatalog")}
        </button>
      ) : null}
    </div>
  )
}
