"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { RefreshCw, ScrollText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { apiFetch } from "@/lib/api"
import {
  GAMERULE_CATEGORIES,
  isBooleanGameruleValue
} from "@/lib/gamerule-categories"

interface GameruleItem {
  name: string
  value: string
  raw: string
}

interface GamerulesResponse {
  rules: GameruleItem[]
  skipped: Array<{ name: string; error: string }>
  source: "rcon"
}

interface InstanceGamerulesPanelProps {
  instanceId: string
  canEdit: boolean
  onError: (message: string | null) => void
}

export function InstanceGamerulesPanel({
  instanceId,
  canEdit,
  onError
}: InstanceGamerulesPanelProps) {
  const { t } = useI18n()
  const [rules, setRules] = useState<GameruleItem[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [busyName, setBusyName] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState("")
  const [note, setNote] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    onError(null)
    try {
      const data = await apiFetch<GamerulesResponse>(
        `/api/instances/${instanceId}/gamerules`
      )
      setRules(data.rules ?? [])
      const next: Record<string, string> = {}
      for (const rule of data.rules ?? []) {
        next[rule.name] = rule.value
      }
      setDrafts(next)
    } catch (err) {
      onError(
        err instanceof Error ? err.message : t("gamerules.loadError")
      )
    } finally {
      setLoading(false)
    }
  }, [instanceId, onError, t])

  useEffect(() => {
    void load()
  }, [load])

  const handleSave = async (name: string, nextValue?: string) => {
    if (!canEdit) {
      return
    }
    const value = (nextValue ?? drafts[name] ?? "").trim()
    if (!value) {
      return
    }
    setBusyName(name)
    onError(null)
    setNote(null)
    try {
      const result = await apiFetch<{ name: string; value: string }>(
        `/api/instances/${instanceId}/gamerules/${encodeURIComponent(name)}`,
        { method: "PUT", body: { value } }
      )
      setRules((current) =>
        current.map((rule) =>
          rule.name === name ? { ...rule, value: result.value } : rule
        )
      )
      setDrafts((current) => ({ ...current, [name]: result.value }))
      setNote(t("gamerules.applied", { name }))
      window.setTimeout(() => setNote(null), 1600)
    } catch (err) {
      onError(err instanceof Error ? err.message : t("gamerules.saveError"))
    } finally {
      setBusyName(null)
    }
  }

  const filtered = useMemo(() => {
    const query = filter.trim().toLowerCase()
    if (!query) {
      return rules
    }
    return rules.filter((rule) => rule.name.toLowerCase().includes(query))
  }, [filter, rules])

  const categorized = useMemo(() => {
    const byName = new Map(filtered.map((rule) => [rule.name, rule]))
    const used = new Set<string>()
    const sections = GAMERULE_CATEGORIES.map((category) => {
      const items = category.rules
        .map((name) => byName.get(name))
        .filter((rule): rule is GameruleItem => Boolean(rule))
      for (const item of items) {
        used.add(item.name)
      }
      return { category, items }
    }).filter((section) => section.items.length > 0)

    const other = filtered.filter((rule) => !used.has(rule.name))
    return { sections, other }
  }, [filtered])

  if (loading) {
    return (
      <p className="rounded-xl bg-surface/70 px-4 py-6 text-muted ring-1 ring-border">
        {t("gamerules.loading")}
      </p>
    )
  }

  const renderRule = (rule: GameruleItem) => {
    const draft = drafts[rule.name] ?? rule.value
    const busy = busyName === rule.name
    const isBoolean = isBooleanGameruleValue(rule.value)

    if (isBoolean) {
      return (
        <div
          key={rule.name}
          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/30 px-3.5 py-3"
        >
          <div className="min-w-0">
            <p className="truncate font-mono text-sm font-bold text-foreground">
              {rule.name}
            </p>
          </div>
          <input
            type="checkbox"
            className="size-4 shrink-0 accent-[var(--accent)]"
            checked={draft.toLowerCase() === "true"}
            disabled={!canEdit || busy}
            aria-label={t("gamerules.valueAria", { name: rule.name })}
            onChange={(event) => {
              const next = event.target.checked ? "true" : "false"
              setDrafts((current) => ({ ...current, [rule.name]: next }))
              void handleSave(rule.name, next)
            }}
          />
        </div>
      )
    }

    const dirty = draft !== rule.value
    return (
      <div
        key={rule.name}
        className="flex flex-col gap-2 rounded-xl border border-border bg-surface-muted/30 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <p className="min-w-0 truncate font-mono text-sm font-bold text-foreground">
          {rule.name}
        </p>
        <div className="flex items-center gap-2">
          <Input
            aria-label={t("gamerules.valueAria", { name: rule.name })}
            className="w-28 text-right"
            value={draft}
            disabled={!canEdit || busy}
            onChange={(event) =>
              setDrafts((current) => ({
                ...current,
                [rule.name]: event.target.value
              }))
            }
          />
          {canEdit ? (
            <Button
              size="sm"
              disabled={busy || !dirty}
              onClick={() => void handleSave(rule.name)}
            >
              {t("gamerules.apply")}
            </Button>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <section className="space-y-4" aria-label={t("gamerules.aria")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm text-muted">{t("gamerules.help")}</p>
          {note ? (
            <p className="mt-1 text-xs text-accent-fg" role="status">
              {note}
            </p>
          ) : null}
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void load()}
          disabled={busyName !== null}
        >
          <RefreshCw className="size-3.5" aria-hidden />
          {t("common.refresh")}
        </Button>
      </div>

      <Input
        aria-label={t("gamerules.filterAria")}
        placeholder={t("gamerules.filterPlaceholder")}
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
      />

      {filtered.length === 0 ? (
        <p className="rounded-xl bg-surface/70 px-4 py-6 text-muted ring-1 ring-border">
          {t("gamerules.empty")}
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {categorized.sections.map(({ category, items }) => (
            <article
              key={category.id}
              className="glass-card overflow-hidden rounded-2xl"
            >
              <header className="flex items-center gap-2 border-b border-border bg-surface-muted/40 px-4 py-3">
                <ScrollText
                  className={`size-4 ${category.accentClass}`}
                  aria-hidden
                />
                <h2 className="text-sm font-bold text-foreground">
                  {t(category.titleKey)}
                </h2>
              </header>
              <div className="space-y-2 p-3">{items.map(renderRule)}</div>
            </article>
          ))}

          {categorized.other.length > 0 ? (
            <article className="glass-card overflow-hidden rounded-2xl lg:col-span-2">
              <header className="flex items-center gap-2 border-b border-border bg-surface-muted/40 px-4 py-3">
                <ScrollText className="size-4 text-muted" aria-hidden />
                <h2 className="text-sm font-bold text-foreground">
                  {t("gamerules.catOther")}
                </h2>
              </header>
              <div className="grid gap-2 p-3 sm:grid-cols-2">
                {categorized.other.map(renderRule)}
              </div>
            </article>
          ) : null}
        </div>
      )}
    </section>
  )
}
