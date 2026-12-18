"use client"

import { useEffect, useRef, useState } from "react"
import { Field, Select } from "@/components/ui/field"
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
  const [loading, setLoading] = useState(true)
  const onChangeRef = useRef(onChange)
  const valueRef = useRef(value)

  onChangeRef.current = onChange
  valueRef.current = value

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setHint(null)
    setVersions([])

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
        const current = valueRef.current.trim()
        if (
          list.length > 0 &&
          (!current || current.toUpperCase() === "LATEST")
        ) {
          onChangeRef.current(list[0]!)
        }
      } catch (err) {
        if (cancelled) {
          return
        }
        setVersions([])
        setHint(
          err instanceof ApiError ? err.message : t("versionSelect.loadError")
        )
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [software, t])

  const options =
    value && !versions.includes(value) ? [value, ...versions] : versions
  const selectValue = options.includes(value) ? value : ""

  return (
    <Field
      label={t("versionSelect.label")}
      htmlFor={id}
      hint={hint ?? t("versionSelect.hintDefault")}
    >
      <Select
        id={id}
        disabled={disabled || loading || options.length === 0}
        value={selectValue}
        onChange={(event) => onChange(event.target.value)}
      >
        {selectValue ? null : (
          <option value="" disabled>
            {loading
              ? t("versionSelect.loading")
              : t("versionSelect.placeholder")}
          </option>
        )}
        {options.map((version) => (
          <option key={version} value={version}>
            {version}
          </option>
        ))}
      </Select>
    </Field>
  )
}
