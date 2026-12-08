"use client"

import { useCallback, useEffect, useState } from "react"
import { RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { apiFetch } from "@/lib/api"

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
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState("")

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

  const handleSave = async (name: string) => {
    if (!canEdit) {
      return
    }
    const value = (drafts[name] ?? "").trim()
    if (!value) {
      return
    }
    setBusy(true)
    onError(null)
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
    } finally {
      setBusy(false)
    }
  }

  const filtered = rules.filter((rule) =>
    rule.name.toLowerCase().includes(filter.trim().toLowerCase())
  )

  if (loading) {
    return (
      <p className="rounded-xl bg-white/70 px-4 py-6 text-stone-600 ring-1 ring-stone-200">
        {t("gamerules.loading")}
      </p>
    )
  }

  return (
    <section className="space-y-4" aria-label={t("gamerules.aria")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-stone-600">{t("gamerules.help")}</p>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void load()}
          disabled={busy}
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

      <ul className="space-y-2">
        {filtered.length === 0 ? (
          <li className="rounded-xl bg-white/70 px-4 py-6 text-stone-600 ring-1 ring-stone-200">
            {t("gamerules.empty")}
          </li>
        ) : null}
        {filtered.map((rule) => {
          const dirty = (drafts[rule.name] ?? "") !== rule.value
          return (
            <li
              key={rule.name}
              className="flex flex-col gap-2 rounded-xl bg-white/85 p-3 ring-1 ring-stone-200 sm:flex-row sm:items-center"
            >
              <code className="min-w-0 flex-1 text-sm text-stone-800">
                {rule.name}
              </code>
              <Input
                aria-label={t("gamerules.valueAria", { name: rule.name })}
                className="sm:max-w-40"
                value={drafts[rule.name] ?? ""}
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
                  {t("common.save")}
                </Button>
              ) : null}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
