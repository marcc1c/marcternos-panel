"use client"

import { FormEvent, useEffect, useMemo, useState } from "react"
import { Code2, Globe2, Info, Mountain, Save, Swords } from "lucide-react"
import { useInstance } from "@/components/instance-provider"
import { Button } from "@/components/ui/button"
import { Input, Select } from "@/components/ui/field"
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

const SECTION_ICONS: Record<string, typeof Swords> = {
  gameplay: Swords,
  world: Mountain,
  network: Globe2
}

const MOTD_COLORS: Record<string, string> = {
  "0": "#000000",
  "1": "#0000aa",
  "2": "#00aa00",
  "3": "#00aaaa",
  "4": "#aa0000",
  "5": "#aa00aa",
  "6": "#ffaa00",
  "7": "#aaaaaa",
  "8": "#555555",
  "9": "#5555ff",
  a: "#55ff55",
  b: "#55ffff",
  c: "#ff5555",
  d: "#ff55ff",
  e: "#ffff55",
  f: "#ffffff"
}

interface MotdSpan {
  text: string
  color: string
  bold: boolean
  italic: boolean
  underline: boolean
  strike: boolean
}

function parseMotdPreview(raw: string): MotdSpan[][] {
  const lines: MotdSpan[][] = [[]]
  let color = "#ffffff"
  let bold = false
  let italic = false
  let underline = false
  let strike = false
  let buffer = ""

  const flush = () => {
    if (!buffer) {
      return
    }
    lines[lines.length - 1]?.push({
      text: buffer,
      color,
      bold,
      italic,
      underline,
      strike
    })
    buffer = ""
  }

  const source = raw.replace(/\\n/g, "\n")
  for (let index = 0; index < source.length; index += 1) {
    const current = source[index]
    if (current === "\n") {
      flush()
      lines.push([])
      continue
    }
    if (current === "§" && source[index + 1]) {
      flush()
      const code = source[index + 1].toLowerCase()
      index += 1
      if (MOTD_COLORS[code]) {
        color = MOTD_COLORS[code]
        bold = false
        italic = false
        underline = false
        strike = false
        continue
      }
      if (code === "l") {
        bold = true
        continue
      }
      if (code === "o") {
        italic = true
        continue
      }
      if (code === "n") {
        underline = true
        continue
      }
      if (code === "m") {
        strike = true
        continue
      }
      if (code === "r") {
        color = "#ffffff"
        bold = false
        italic = false
        underline = false
        strike = false
      }
      continue
    }
    buffer += current
  }
  flush()
  return lines
}

function MotdPreview({ value, label }: { value: string; label: string }) {
  const lines = parseMotdPreview(value)
  return (
    <div className="mt-2 rounded-lg bg-black/50 px-3 py-2">
      <p className="mb-1 text-[11px] font-medium tracking-wide text-muted uppercase">
        {label}
      </p>
      <div
        className="font-[family-name:var(--font-sans)] text-sm leading-5"
        aria-hidden
      >
        {lines.map((line, lineIndex) => (
          <p key={`motd-line-${lineIndex}`} className="min-h-5">
            {line.map((span, spanIndex) => (
              <span
                key={`motd-span-${lineIndex}-${spanIndex}`}
                className={[
                  span.bold ? "font-bold" : "font-normal",
                  span.italic ? "italic" : "",
                  span.underline ? "underline" : "",
                  span.strike ? "line-through" : ""
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={{ color: span.color }}
              >
                {span.text}
              </span>
            ))}
          </p>
        ))}
      </div>
    </div>
  )
}

function PropertyInfo({ name, text }: { name: string; text: string }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [hovered, setHovered] = useState(false)
  const isVisible = open || hovered

  return (
    <span className="relative inline-flex shrink-0">
      <button
        type="button"
        className="inline-flex size-5 items-center justify-center rounded-full text-muted transition hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        aria-label={t("properties.infoAria", { name })}
        aria-expanded={isVisible}
        tabIndex={0}
        onClick={() => setOpen((value) => !value)}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onBlur={() => setOpen(false)}
      >
        <Info className="size-3.5" aria-hidden />
      </button>
      {isVisible ? (
        <span
          role="tooltip"
          className="absolute top-6 left-0 z-30 w-56 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs leading-4 text-foreground shadow-lg"
        >
          {text}
        </span>
      ) : null}
    </span>
  )
}

function ServerIconControl({
  instanceId,
  canEdit
}: {
  instanceId: string
  canEdit: boolean
}) {
  const { t } = useI18n()
  const [stamp, setStamp] = useState(() => Date.now())
  const [missing, setMissing] = useState(false)
  const [busyIcon, setBusyIcon] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const handleFile = async (file: File | undefined) => {
    if (!file || !canEdit) {
      return
    }
    setBusyIcon(true)
    setNote(null)
    try {
      const bitmap = await createImageBitmap(file)
      const canvas = document.createElement("canvas")
      canvas.width = 64
      canvas.height = 64
      const ctx = canvas.getContext("2d")
      if (!ctx) {
        throw new Error("canvas")
      }
      ctx.drawImage(bitmap, 0, 0, 64, 64)
      bitmap.close()
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (value) => (value ? resolve(value) : reject(new Error("png"))),
          "image/png"
        )
      })
      const body = new FormData()
      body.append("file", blob, "server-icon.png")
      const response = await fetch(`/api/instances/${instanceId}/server-icon`, {
        method: "POST",
        body,
        credentials: "include"
      })
      if (!response.ok) {
        throw new Error(await response.text())
      }
      setMissing(false)
      setStamp(Date.now())
    } catch (err) {
      setNote(err instanceof Error ? err.message : t("properties.serverIcon"))
    } finally {
      setBusyIcon(false)
    }
  }

  return (
    <div className="flex items-center gap-2">
      {missing ? (
        <span className="flex size-12 items-center justify-center rounded-lg bg-surface text-[10px] text-muted ring-1 ring-border">
          64
        </span>
      ) : (
        <img
          src={`/api/instances/${instanceId}/server-icon?t=${stamp}`}
          alt={t("properties.serverIcon")}
          width={48}
          height={48}
          className="size-12 rounded-lg object-cover ring-1 ring-border"
          onError={() => setMissing(true)}
        />
      )}
      {canEdit ? (
        <label className="cursor-pointer text-xs font-medium text-accent-fg hover:underline">
          {busyIcon ? t("common.saving") : t("properties.serverIcon")}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            disabled={busyIcon}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ""
              void handleFile(file)
            }}
          />
        </label>
      ) : null}
      {note ? <span className="text-xs text-danger-fg">{note}</span> : null}
    </div>
  )
}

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
      if (field.key === "allow-flight") {
        return "true"
      }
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
    const id = `prop-${field.key}`
    const info = (
      <PropertyInfo name={field.key} text={t(field.infoKey)} />
    )

    if (field.type === "boolean") {
      return (
        <div
          key={field.key}
          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/30 px-3 py-2.5"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <label htmlFor={id} className="block font-mono text-sm font-semibold text-foreground">
                {field.key}
              </label>
              {info}
            </div>
          </div>
          <input
            id={id}
            type="checkbox"
            className="size-4 shrink-0 accent-[var(--accent)]"
            checked={value === "true"}
            disabled={!canEditProps || busy}
            onChange={(event) =>
              setFieldValue(field.key, event.target.checked ? "true" : "false")
            }
          />
        </div>
      )
    }

    if (field.type === "select" && field.options) {
      const known = field.options.some((option) => option.value === value)
      return (
        <div
          key={field.key}
          className="flex flex-col gap-2 rounded-xl border border-border bg-surface-muted/30 px-3 py-2.5"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <label htmlFor={id} className="block font-mono text-sm font-semibold text-foreground">
                {field.key}
              </label>
              {info}
            </div>
          </div>
          <Select
            id={id}
            value={known ? value : value || field.options[0]?.value || ""}
            disabled={!canEditProps || busy}
            onChange={(event) => setFieldValue(field.key, event.target.value)}
          >
            {!known && value ? <option value={value}>{value}</option> : null}
            {field.options.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.labelKey)}
              </option>
            ))}
          </Select>
        </div>
      )
    }

    return (
      <div
        key={field.key}
        className="flex flex-col gap-2 rounded-xl border border-border bg-surface-muted/30 px-3 py-2.5"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <label htmlFor={id} className="block font-mono text-sm font-semibold text-foreground">
              {field.key}
            </label>
            {info}
          </div>
        </div>
        <Input
          id={id}
          type={field.type === "number" ? "number" : "text"}
          min={field.min}
          max={field.max}
          value={value}
          disabled={!canEditProps || busy}
          onChange={(event) => setFieldValue(field.key, event.target.value)}
        />
      </div>
    )
  }

  return (
    <section className="relative space-y-6 pb-24" aria-label={t("instance.tabProperties")}>
      <p className="text-sm text-muted">{t("properties.help")}</p>

      {savedNote ? (
        <p
          className="rounded-lg bg-accent-soft px-3 py-2 text-sm text-accent-fg ring-1 ring-accent/30"
          role="status"
        >
          {savedNote}
        </p>
      ) : null}

      <article className="glass-card space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-lg text-foreground">
              {t("properties.serverIcon")}
            </h2>
            <p className="mt-1 max-w-xl text-sm text-muted">
              {t("properties.serverIconHint")}
            </p>
          </div>
          <ServerIconControl instanceId={instanceId} canEdit={canEditProps} />
        </div>
        <div className="rounded-xl border border-border bg-surface-muted/30 px-3 py-2.5">
          <div className="mb-2 flex items-center gap-1.5">
            <label htmlFor="prop-motd" className="font-mono text-sm font-semibold text-foreground">
              motd
            </label>
            <PropertyInfo name="motd" text={t("properties.infoMotd")} />
          </div>
          <textarea
            id="prop-motd"
            rows={2}
            spellCheck={false}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 font-[family-name:var(--font-sans)] text-sm text-foreground shadow-sm outline-none transition placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/20"
            value={properties.motd ?? ""}
            disabled={!canEditProps || busy}
            onChange={(event) => setFieldValue("motd", event.target.value)}
          />
          <MotdPreview
            value={properties.motd ?? ""}
            label={t("properties.motdPreview")}
          />
        </div>
      </article>

      <form onSubmit={(event) => void handleSaveTyped(event)} className="space-y-5">
        <div className="grid gap-5 xl:grid-cols-2">
          {PROPERTY_SECTIONS.map((section) => {
            const Icon = SECTION_ICONS[section.id] ?? Globe2
            return (
              <article
                key={section.id}
                className="glass-card overflow-hidden rounded-2xl"
              >
                <header className="flex items-center gap-3 border-b border-border bg-surface-muted/40 px-5 py-3.5">
                  <Icon className="size-4 text-accent" aria-hidden />
                  <h2 className="text-sm font-bold tracking-wide text-foreground uppercase">
                    {t(section.titleKey)}
                  </h2>
                </header>
                <div className="grid gap-2.5 p-4 sm:grid-cols-2">
                  {section.fields
                    .filter((field) => field.key !== "motd")
                    .map((field) => renderField(field))}
                </div>
              </article>
            )
          })}
        </div>

        {unknownKeys.length > 0 ? (
          <p className="text-sm text-muted">
            {t("properties.unknownCount", { count: unknownKeys.length })}
          </p>
        ) : null}

        {!canEditProps ? (
          <p className="text-sm text-muted">{t("instance.noEditPermission")}</p>
        ) : null}

        {canEditProps ? (
          <div className="pointer-events-none fixed inset-x-0 bottom-16 z-30 flex justify-end px-4 sm:px-8">
            <Button
              type="submit"
              disabled={busy}
              className="pointer-events-auto shadow-lg shadow-black/30"
            >
              <Save className="size-4" aria-hidden />
              {t("properties.saveTyped")}
            </Button>
          </div>
        ) : null}
      </form>

      <div className="glass-card space-y-3 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Code2 className="size-4 text-muted" aria-hidden />
            <h2 className="font-[family-name:var(--font-display)] text-lg text-foreground">
              {t("properties.rawTitle")}
            </h2>
          </div>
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
