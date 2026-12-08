"use client"

import { useEffect, useState } from "react"
import { Field, Input, Select } from "@/components/ui/field"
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
  const [versions, setVersions] = useState<string[]>(["LATEST"])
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
        setVersions(data.versions.length > 0 ? data.versions : ["LATEST"])
        setHint(
          data.stale
            ? `Catálogo en caché (stale · ${data.source})`
            : `Catálogo ${data.source}`
        )
        if (!data.versions.includes(value) && value !== "LATEST") {
          setCustom(true)
        }
      } catch (err) {
        if (cancelled) {
          return
        }
        setVersions(["LATEST"])
        setHint(
          err instanceof ApiError
            ? err.message
            : "No se pudo cargar el catálogo; usa LATEST o escribe a mano"
        )
        setCustom(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [software])

  const inList = versions.includes(value)

  return (
    <div className="space-y-2">
      <Field
        label="Versión"
        htmlFor={id}
        hint={hint ?? "LATEST o elige del catálogo"}
      >
        {custom || !inList ? (
          <Input
            id={id}
            disabled={disabled}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="LATEST o 1.21.4"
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
            <option value="__custom__">Otra…</option>
          </Select>
        )}
      </Field>
      {custom || !inList ? (
        <button
          type="button"
          className="text-xs font-medium text-emerald-800 hover:underline"
          onClick={() => {
            setCustom(false)
            if (!versions.includes(value)) {
              onChange("LATEST")
            }
          }}
        >
          Volver al catálogo
        </button>
      ) : null}
    </div>
  )
}
