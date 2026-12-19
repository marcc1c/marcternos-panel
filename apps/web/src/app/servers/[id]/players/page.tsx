"use client"

import { useMemo, useState } from "react"
import { RefreshCw } from "lucide-react"
import { useInstance } from "@/components/instance-provider"
import { PlayerCard } from "@/components/player-card"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/i18n/locale-provider"
import {
  filterPlayerSummaries,
  resolvePlayerSummaries,
  type PlayersFilter
} from "@/lib/players"
import { cn } from "@/lib/utils"

export default function InstancePlayersPage() {
  const { t } = useI18n()
  const {
    instanceId,
    instance,
    players,
    busy,
    canSeePlayers,
    loadPlayers
  } = useInstance()
  const [filter, setFilter] = useState<PlayersFilter>("all")

  const summaries = useMemo(
    () => resolvePlayerSummaries(players),
    [players]
  )
  const filtered = useMemo(
    () => filterPlayerSummaries(summaries, filter),
    [summaries, filter]
  )

  if (!canSeePlayers) {
    return (
      <p className="glass-card rounded-2xl px-4 py-6 text-muted">
        {t("instance.noEditPermission")}
      </p>
    )
  }

  const filters: { id: PlayersFilter; label: string; variant: "secondary" | "primary" | "danger" }[] = [
    { id: "all", label: t("instance.filterAll"), variant: "secondary" },
    { id: "whitelist", label: t("instance.filterWhitelist"), variant: "primary" },
    { id: "ban-ip", label: t("instance.filterBanIp"), variant: "danger" },
    { id: "ban-uuid", label: t("instance.filterBanUuid"), variant: "danger" }
  ]

  return (
    <section className="space-y-5" aria-label={t("instance.tabPlayers")}>
      {!players ? (
        <p className="glass-card rounded-2xl px-4 py-6 text-muted">
          {t("instance.loadingPlayers")}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-foreground">
                {t("instance.playersListTitle")}
              </h2>
              <p className="mt-1 text-sm text-muted">
                {t("instance.playersListHint")}
              </p>
              <p className="mt-1 text-xs text-muted">
                {players.onlineSource === "rcon"
                  ? t("instance.onlineViaRcon")
                  : instance?.status === "stopped" ||
                      instance?.status === "stopping"
                    ? t("instance.onlineStopped")
                    : t("instance.onlineRconDown")}
              </p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void loadPlayers()}
              disabled={busy}
            >
              <RefreshCw className="size-3.5" aria-hidden />
              {t("common.refresh")}
            </Button>
          </div>

          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label={t("instance.playersFiltersAria")}
          >
            {filters.map((item) => (
              <Button
                key={item.id}
                size="sm"
                variant={item.variant === "primary" ? "primary" : item.variant === "danger" ? "danger" : "secondary"}
                aria-pressed={filter === item.id}
                className={cn(
                  filter === item.id &&
                    "ring-2 ring-foreground/50 ring-offset-0"
                )}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </Button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="glass-card rounded-2xl px-4 py-8 text-center">
              <h3 className="font-medium text-foreground">
                {t("instance.playersEmpty")}
              </h3>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((player) => (
                <PlayerCard
                  key={player.name}
                  instanceId={instanceId}
                  player={player}
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
