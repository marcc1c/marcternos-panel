"use client"

import { FormEvent, useEffect, useMemo, useState } from "react"
import { useInstance } from "@/components/instance-provider"
import { Button } from "@/components/ui/button"
import { Field, Input, Select } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { apiFetch } from "@/lib/api"
import {
  PROPERTY_SECTIONS,
  TYPED_PROPERTY_KEYS,
  parsePropertiesText,
  serializePropertiesText,
  type PropertyFieldDef
} from "@/lib/server-properties-schema"
import type { PropertiesResponse } from "@/lib/types"

export default function InstancePropertiesPage() {
  const { t } = useI18n()
  const { instanceId, busy, setBusy, setError, canEditProps } = useInstance()
  const [properties, setProperties] = useState<Record<string, string>>({})
  const [propertiesText, setPropertiesText] = useState("")
  const [showRaw, setShowRaw] = useState(false)
  const [savedNote, setSavedNote] = useState<string | null>(null)

  const syncFromRecord = (record: Record<string, string>) => {
    setProperties(record)
    setPropertiesText(serializePropertiesText(record))
  }

  useEffect(() => {
    const loadProperties = async () => {
      try {
        const data = await apiFetch<PropertiesResponse>(
          `/api/instances/${instanceId}/properties`
        )
        syncFromRecord(data.properties ?? {})
      } catch (err) {
        setError(
          err instanceof Error ? err.message : t("instance.propertiesError")
        )
      }
    }
    void loadProperties()
  }, [instanceId, setError, t])

  const unknownKeys = useMemo(
    () =>
      Object.keys(properties)
        .filter((key) => !TYPED_PROPERTY_KEYS.has(key))
        .sort((a, b) => a.localeCompare(b)),
    [properties]
  )

  const setFieldValue = (key: string, value: string) => {
    setProperties((current) => {
      const next = { ...current, [key]: value }
      setPropertiesText(serializePropertiesText(next))
      return next
    })
    setSavedNote(null)
  }

  const getFieldValue = (field: PropertyFieldDef): string => {
    const raw = properties[field.key]
    if (raw !== undefined) {
      return raw
    }
    if (field.type === "boolean") {
      return "false"
    }
    return ""
  }

  const handleSaveTyped = async (event: FormEvent) => {
    event.preventDefault()
    if (!canEditProps) {
      return
    }
    setBusy(true)
    setError(null)
    setSavedNote(null)
    try {
      const payload: Record<string, string> = {}
      for (const key of TYPED_PROPERTY_KEYS) {
        if (properties[key] !== undefined) {
          payload[key] = properties[key]
        }
      }
      const saved = await apiFetch<PropertiesResponse>(
        `/api/instances/${instanceId}/properties`,
        { method: "PUT", body: { properties: payload } }
      )
      syncFromRecord(saved.properties)
      setSavedNote(t("properties.saved"))
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("instance.savePropertiesError")
      )
    } finally {
      setBusy(false)
    }
  }

  const handleSaveRaw = async (event: FormEvent) => {
    event.preventDefault()
    if (!canEditProps) {
      return
    }
    setBusy(true)
    setError(null)
    setSavedNote(null)
    try {
      const parsed = parsePropertiesText(propertiesText)
      // Replace semantics: null-out keys that disappeared from the textarea
      const removals: Record<string, null> = {}
      for (const key of Object.keys(properties)) {
        if (!(key in parsed)) {
          removals[key] = null
        }
      }
      const saved = await apiFetch<PropertiesResponse>(
        `/api/instances/${instanceId}/properties`,
        {
          method: "PUT",
          body: { properties: { ...removals, ...parsed } }
        }
      )
      syncFromRecord(saved.properties)
      setSavedNote(t("properties.savedRaw"))
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("instance.savePropertiesError")
      )
    } finally {
      setBusy(false)
    }
  }

  const renderField = (field: PropertyFieldDef) => {
    const value = getFieldValue(field)
    const label = t(field.labelKey)
    const hint = field.hintKey ? t(field.hintKey) : undefined
    const id = `prop-${field.key}`

    if (field.type === "boolean") {
      return (
        <label
          key={field.key}
          className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-border bg-surface/50 px-4 py-3"
        >
          <span>
            <span className="block text-sm font-medium text-foreground">
              {label}
            </span>
            {hint ? (
              <span className="block text-xs text-muted">{hint}</span>
            ) : null}
          </span>
          <input
            id={id}
            type="checkbox"
            className="size-4 accent-[var(--accent)]"
            checked={value === "true"}
            disabled={!canEditProps || busy}
            onChange={(event) =>
              setFieldValue(field.key, event.target.checked ? "true" : "false")
            }
          />
        </label>
      )
    }

    if (field.type === "select" && field.options) {
      const known = field.options.some((option) => option.value === value)
      return (
        <Field key={field.key} label={label} htmlFor={id} hint={hint}>
          <Select
            id={id}
            value={known ? value : value || field.options[0]?.value || ""}
            disabled={!canEditProps || busy}
            onChange={(event) => setFieldValue(field.key, event.target.value)}
          >
            {!known && value ? (
              <option value={value}>{value}</option>
            ) : null}
            {field.options.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.labelKey)}
              </option>
            ))}
          </Select>
        </Field>
      )
    }

    return (
      <Field key={field.key} label={label} htmlFor={id} hint={hint}>
        <Input
          id={id}
          type={field.type === "number" ? "number" : "text"}
          min={field.min}
          max={field.max}
          value={value}
          disabled={!canEditProps || busy}
          onChange={(event) => setFieldValue(field.key, event.target.value)}
        />
      </Field>
    )
  }

  return (
    <section className="space-y-6" aria-label={t("instance.tabProperties")}>
      <p className="text-sm text-muted">{t("properties.help")}</p>

      {savedNote ? (
        <p
          className="rounded-lg bg-accent-soft px-3 py-2 text-sm text-accent-fg ring-1 ring-accent/30"
          role="status"
        >
          {savedNote}
        </p>
      ) : null}

      <form
        onSubmit={(event) => void handleSaveTyped(event)}
        className="space-y-5"
      >
        {PROPERTY_SECTIONS.map((section) => (
          <div key={section.id} className="glass-card space-y-4 rounded-2xl p-5">
            <h2 className="font-[family-name:var(--font-display)] text-lg text-foreground">
              {t(section.titleKey)}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {section.fields.map((field) => (
                <div
                  key={field.key}
                  className={
                    field.type === "boolean" || field.key === "motd"
                      ? "sm:col-span-2"
                      : undefined
                  }
                >
                  {renderField(field)}
                </div>
              ))}
            </div>
          </div>
        ))}

        {unknownKeys.length > 0 ? (
          <p className="text-sm text-muted">
            {t("properties.unknownCount", { count: unknownKeys.length })}
          </p>
        ) : null}

        {canEditProps ? (
          <Button type="submit" disabled={busy}>
            {t("properties.saveTyped")}
          </Button>
        ) : (
          <p className="text-sm text-muted">{t("instance.noEditPermission")}</p>
        )}
      </form>

      <div className="glass-card space-y-3 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-[family-name:var(--font-display)] text-lg text-foreground">
            {t("properties.rawTitle")}
          </h2>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setShowRaw((value) => !value)}
          >
            {showRaw ? t("properties.hideRaw") : t("properties.showRaw")}
          </Button>
        </div>
        <p className="text-sm text-muted">{t("properties.rawHelp")}</p>
        {showRaw ? (
          <form
            onSubmit={(event) => void handleSaveRaw(event)}
            className="space-y-3"
          >
            <textarea
              aria-label="server.properties"
              className="glass-console min-h-72 w-full rounded-2xl p-4 text-xs leading-5 outline-none focus:ring-2 focus:ring-accent/40"
              value={propertiesText}
              onChange={(event) => {
                setPropertiesText(event.target.value)
                setProperties(parsePropertiesText(event.target.value))
                setSavedNote(null)
              }}
              readOnly={!canEditProps}
            />
            {canEditProps ? (
              <Button type="submit" disabled={busy}>
                {t("properties.saveRaw")}
              </Button>
            ) : null}
          </form>
        ) : null}
      </div>
    </section>
  )
}
