"use client"

import { useCallback, useEffect, useState } from "react"
import { Input } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { apiFetch } from "@/lib/api"
import { GAMERULE_CATEGORIES } from "@/lib/gamerule-categories"

interface GameruleItem {
  name: string
  value: string
  kind?: "boolean" | "number"
}

interface GamerulesResponse {
  rules: GameruleItem[]
  offline?: boolean
}

interface InstanceGamerulesPanelProps {
  instanceId: string
  canEdit: boolean
  onError: (message: string | null) => void
}

function isBooleanRule(rule: GameruleItem): boolean {
  if (rule.kind === "boolean") {
    return true
  }
  if (rule.kind === "number") {
    return false
  }
  const value = rule.value.trim().toLowerCase()
  return value === "true" || value === "false" || value === ""
}

export function InstanceGamerulesPanel({
  instanceId,
  canEdit,
  onError
}: InstanceGamerulesPanelProps) {
  const { t } = useI18n()
  const [rules, setRules] = useState<GameruleItem[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [offline, setOffline] = useState(false)
  const [busyName, setBusyName] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    onError(null)
    try {
      const data = await apiFetch<GamerulesResponse>(
        `/api/instances/${instanceId}/gamerules`
      )
      const nextRules = data.rules ?? []
      setRules(nextRules)
      setDrafts(
        Object.fromEntries(nextRules.map((rule) => [rule.name, rule.value]))
      )
      setOffline(Boolean(data.offline))
    } catch (err) {
      onError(err instanceof Error ? err.message : t("gamerules.loadError"))
    } finally {
      setLoading(false)
    }
  }, [instanceId, onError, t])

  useEffect(() => {
    void load()
  }, [load])

  const saveRule = async (name: string, value: string) => {
    if (!canEdit) {
      return
    }
    setBusyName(name)
    onError(null)
    setRules((current) =>
      current.map((rule) => (rule.name === name ? { ...rule, value } : rule))
    )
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
    } catch (err) {
      onError(err instanceof Error ? err.message : t("gamerules.saveError"))
      await load()
    } finally {
      setBusyName(null)
    }
  }

  const ruleLabel = (name: string) => {
    const key = `gamerules.${name}`
    const label = t(key)
    return label === key ? name : label
  }

  if (loading) {
    return (
      <p className="rounded-xl bg-surface/70 px-4 py-6 text-muted ring-1 ring-border">
        {t("gamerules.loading")}
      </p>
    )
  }

  const byName = new Map(rules.map((rule) => [rule.name, rule]))

  return (
    <section className="space-y-5" aria-label={t("gamerules.aria")}>
      <p className="text-sm text-muted">
        {offline ? t("gamerules.offline") : t("gamerules.help")}
      </p>

      {GAMERULE_CATEGORIES.map((category) => (
        <article key={category.id} className="glass-card overflow-hidden rounded-2xl">
          <header className="border-b border-border bg-surface-muted/40 px-5 py-3">
            <h2 className={`text-sm font-bold tracking-wide uppercase ${category.accentClass}`}>
              {t(category.titleKey)}
            </h2>
          </header>
          <div className="grid gap-2 p-4 sm:grid-cols-2">
            {category.rules.map((name) => {
              const rule = byName.get(name)
              if (!rule) {
                return null
              }
              const booleanRule = isBooleanRule(rule)
              const normalized = rule.value.trim().toLowerCase()
              const on = normalized === "true" || normalized === "1"
              return (
                <div
                  key={rule.name}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/30 px-3 py-2.5"
                >
                  <span className="min-w-0 text-sm font-medium text-foreground">
                    {ruleLabel(rule.name)}
                  </span>
                  {booleanRule ? (
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-[var(--accent)]"
                      checked={on}
                      disabled={!canEdit || busyName === rule.name}
                      aria-label={ruleLabel(rule.name)}
                      onChange={(event) =>
                        void saveRule(
                          rule.name,
                          event.target.checked ? "true" : "false"
                        )
                      }
                    />
                  ) : (
                    <Input
                      type="number"
                      className="w-24"
                      value={drafts[rule.name] ?? rule.value}
                      disabled={!canEdit || busyName === rule.name}
                      aria-label={t("gamerules.valueAria", { name: rule.name })}
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [rule.name]: event.target.value
                        }))
                      }
                      onBlur={() => {
                        const next = (drafts[rule.name] ?? rule.value).trim()
                        if (next && next !== rule.value) {
                          void saveRule(rule.name, next)
                        }
                      }}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter") {
                          return
                        }
                        event.currentTarget.blur()
                      }}
                    />
                  )}
                </div>
              )
            })}
          </div>
        </article>
      ))}
    </section>
  )
}
