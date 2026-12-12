"use client"

import Link from "next/link"
import { useI18n } from "@/i18n/locale-provider"
import {
  formatPlayerCoords,
  formatPlayerDimension,
  playerAvatarUrl
} from "@/lib/players"
import { cn } from "@/lib/utils"
import type { PlayerSummary } from "@/lib/types"

interface PlayerCardProps {
  instanceId: string
  player: PlayerSummary
}

export function PlayerCard({ instanceId, player }: PlayerCardProps) {
  const { t } = useI18n()
  const href = `/servers/${instanceId}/players/${encodeURIComponent(player.name)}`
  const coords = formatPlayerCoords(player.location)
  const dimension = formatPlayerDimension(player.dimension)
  const isBanned = player.bannedUuid || player.bannedIp

  return (
    <Link
      href={href}
      className={cn(
        "glass-card group block rounded-2xl p-3 transition hover:-translate-y-0.5 hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
        !player.online && "opacity-70 saturate-50",
        player.op && "shadow-[0_0_12px_color-mix(in_srgb,var(--warning-fg)_35%,transparent)]",
        isBanned && "ring-1 ring-danger/30"
      )}
      aria-label={t("instance.playerOpenAria", { name: player.name })}
    >
      <div className="flex items-center gap-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={playerAvatarUrl(player.name, 96)}
          alt=""
          width={40}
          height={40}
          className={cn(
            "size-10 shrink-0 rounded-lg border border-border object-cover",
            !player.online && "grayscale"
          )}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5">
            <h3 className="truncate text-sm font-semibold text-foreground">
              {player.name}
            </h3>
            <span
              className={cn(
                "inline-block size-2 shrink-0 rounded-full",
                player.online
                  ? "bg-success-fg shadow-[0_0_6px_color-mix(in_srgb,var(--success-fg)_50%,transparent)]"
                  : "bg-danger shadow-[0_0_6px_color-mix(in_srgb,var(--danger)_50%,transparent)]"
              )}
              aria-hidden
            />
            <span className="sr-only">
              {player.online
                ? t("instance.playerOnline")
                : t("instance.playerOffline")}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {!player.online ? (
              <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-bold text-muted">
                {t("instance.playerOffline")}
              </span>
            ) : null}
            {player.op ? (
              <span className="inline-flex rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-bold text-warning-fg">
                {t("instance.badgeOp")}
              </span>
            ) : null}
            {player.whitelisted ? (
              <span className="inline-flex rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-bold text-success-fg">
                {t("instance.badgeWhitelist")}
              </span>
            ) : null}
            {player.bannedIp ? (
              <span className="inline-flex rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-bold text-danger-fg">
                {t("instance.badgeBanIp")}
              </span>
            ) : null}
            {player.bannedUuid ? (
              <span className="inline-flex rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-bold text-accent-fg">
                {t("instance.badgeBanUuid")}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {coords || dimension ? (
        <div className="mt-3 space-y-1.5">
          {coords ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/40 px-2 py-1.5 text-xs">
              <span className="text-muted">{t("instance.playerCoords")}</span>
              <span className="font-mono text-foreground">{coords}</span>
            </div>
          ) : null}
          {dimension ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/40 px-2 py-1.5 text-xs">
              <span className="text-muted">{t("instance.playerDimension")}</span>
              <span
                className={cn(
                  "rounded-md px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide",
                  dimension === "Nether" &&
                    "bg-danger-soft text-danger-fg ring-1 ring-danger/30",
                  dimension === "End" &&
                    "bg-accent-soft text-accent-fg ring-1 ring-accent/30",
                  dimension !== "Nether" &&
                    dimension !== "End" &&
                    "bg-success-soft text-success-fg ring-1 ring-success-fg/30"
                )}
              >
                {dimension}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}
    </Link>
  )
}
