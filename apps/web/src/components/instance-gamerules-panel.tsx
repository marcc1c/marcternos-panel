"use client"

import { useCallback, useEffect, useState } from "react"
import { useI18n } from "@/i18n/locale-provider"
import { apiFetch } from "@/lib/api"

interface GameruleItem {
  name: string
  value: string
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

const RULE_LABEL: Record<string, "gamerules.keepInventory" | "gamerules.doImmediateRespawn" | "gamerules.mobGriefing" | "gamerules.doMobSpawning" | "gamerules.doDaylightCycle" | "gamerules.doWeatherCycle" | "gamerules.doFireTick" | "gamerules.naturalRegeneration" | "gamerules.showDeathMessages" | "gamerules.announceAdvancements"> = {
  keepInventory: "gamerules.keepInventory",
  doImmediateRespawn: "gamerules.doImmediateRespawn",
  mobGriefing: "gamerules.mobGriefing",
  doMobSpawning: "gamerules.doMobSpawning",
  doDaylightCycle: "gamerules.doDaylightCycle",
  doWeatherCycle: "gamerules.doWeatherCycle",
  doFireTick: "gamerules.doFireTick",
  naturalRegeneration: "gamerules.naturalRegeneration",
  showDeathMessages: "gamerules.showDeathMessages",
  announceAdvancements: "gamerules.announceAdvancements"
}

export function InstanceGamerulesPanel({
  instanceId,
  canEdit,
  onError
}: InstanceGamerulesPanelProps) {
  const { t } = useI18n()
  const [rules, setRules] = useState<GameruleItem[]>([])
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
      setRules(data.rules ?? [])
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

  const handleToggle = async (name: string, enabled: boolean) => {
    if (!canEdit || offline) {
      return
    }
    setBusyName(name)
    onError(null)
    const next = enabled ? "true" : "false"
    setRules((current) =>
      current.map((rule) => (rule.name === name ? { ...rule, value: next } : rule))
    )
    try {
      const result = await apiFetch<{ name: string; value: string }>(
        `/api/instances/${instanceId}/gamerules/${encodeURIComponent(name)}`,
        { method: "PUT", body: { value: next } }
      )
      setRules((current) =>
        current.map((rule) =>
          rule.name === name ? { ...rule, value: result.value } : rule
        )
      )
    } catch (err) {
      onError(err instanceof Error ? err.message : t("gamerules.saveError"))
      await load()
    } finally {
      setBusyName(null)
    }
  }

  if (loading) {
    return (
      <p className="rounded-xl bg-surface/70 px-4 py-6 text-muted ring-1 ring-border">
        {t("gamerules.loading")}
      </p>
    )
  }

  return (
    <section className="space-y-3" aria-label={t("gamerules.aria")}>
      <p className="text-sm text-muted">
        {offline ? t("gamerules.offline") : t("gamerules.help")}
      </p>
      <div className="grid gap-2">
        {rules.map((rule) => {
          const labelKey = RULE_LABEL[rule.name]
          const on = rule.value.toLowerCase() === "true"
          return (
            <label
              key={rule.name}
              className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-border bg-surface-muted/30 px-4 py-3"
            >
              <span className="text-sm font-medium text-foreground">
                {labelKey ? t(labelKey) : rule.name}
              </span>
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-[var(--accent)]"
                checked={on}
                disabled={!canEdit || offline || busyName === rule.name}
                onChange={(event) => void handleToggle(rule.name, event.target.checked)}
              />
            </label>
          )
        })}
      </div>
    </section>
  )
}
