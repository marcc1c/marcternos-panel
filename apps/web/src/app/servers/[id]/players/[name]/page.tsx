"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { ArrowLeft, RefreshCw } from "lucide-react"
import { useInstance } from "@/components/instance-provider"
import { Button } from "@/components/ui/button"
import { Field, Input } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { apiFetch } from "@/lib/api"
import {
  findPlayerSummary,
  formatPlayerCoords,
  formatPlayerDimension,
  mergeDetailOntoSummary,
  playerAvatarUrl
} from "@/lib/players"
import { cn } from "@/lib/utils"
import type { PlayerDetail } from "@/lib/types"

export default function InstancePlayerDetailPage() {
  const { t } = useI18n()
  const params = useParams<{ id: string; name: string }>()
  const playerName = useMemo(() => {
    const raw = params.name ?? ""
    try {
      return decodeURIComponent(raw)
    } catch {
      return raw
    }
  }, [params.name])

  const {
    instanceId,
    players,
    busy,
    setBusy,
    setError,
    canSeePlayers,
    canEditPlayers,
    loadPlayers
  } = useInstance()

  const [detail, setDetail] = useState<PlayerDetail | null>(null)
  const [detailLoaded, setDetailLoaded] = useState(false)
  const [banIpValue, setBanIpValue] = useState("")

  const summary = useMemo(
    () => findPlayerSummary(players, playerName),
    [players, playerName]
  )

  const player = useMemo(
    () => mergeDetailOntoSummary(summary, detail, playerName),
    [summary, detail, playerName]
  )

  const loadDetail = useCallback(async () => {
    if (!canSeePlayers || !playerName) {
      return
    }
    try {
      const data = await apiFetch<PlayerDetail>(
        `/api/instances/${instanceId}/players/${encodeURIComponent(playerName)}`
      )
      setDetail(data)
      if (typeof data.ip === "string" && data.ip) {
        setBanIpValue(data.ip)
      }
    } catch {
      setDetail(null)
    } finally {
      setDetailLoaded(true)
    }
  }, [canSeePlayers, instanceId, playerName])

  useEffect(() => {
    if (canSeePlayers) {
      void loadPlayers()
      void loadDetail()
    }
  }, [canSeePlayers, loadPlayers, loadDetail])

  const runAction = async (
    path: string,
    body: Record<string, string> = {}
  ) => {
    setBusy(true)
    setError(null)
    try {
      await apiFetch(`/api/instances/${instanceId}/players/${path}`, {
        method: "POST",
        body: { name: player.name, ...body }
      })
      await Promise.all([loadPlayers(), loadDetail()])
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("instance.playerActionError")
      )
    } finally {
      setBusy(false)
    }
  }

  if (!canSeePlayers) {
    return (
      <p className="glass-card rounded-2xl px-4 py-6 text-muted">
        {t("instance.noEditPermission")}
      </p>
    )
  }

  const coords = formatPlayerCoords(player.location)
  const dimension = formatPlayerDimension(player.dimension)
  const listHref = `/servers/${instanceId}/players`

  return (
    <section className="space-y-5" aria-label={t("instance.playerDetailTitle")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={listHref}
          className="inline-flex items-center gap-2 text-sm text-muted transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t("instance.backToPlayers")}
        </Link>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => {
            void loadPlayers()
            void loadDetail()
          }}
        >
          <RefreshCw className="size-3.5" aria-hidden />
          {t("common.refresh")}
        </Button>
      </div>

      {!players && !detailLoaded ? (
        <p className="glass-card rounded-2xl px-4 py-6 text-muted">
          {t("instance.loadingPlayers")}
        </p>
      ) : (
        <>
          <div className="glass-card flex flex-wrap items-center gap-5 rounded-2xl p-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={playerAvatarUrl(player.name, 128)}
              alt=""
              width={90}
              height={90}
              className={cn(
                "size-[90px] rounded-[20px] border border-border object-cover shadow-lg",
                !player.online && "grayscale"
              )}
            />
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-2xl font-extrabold text-foreground">
                  {player.name}
                </h2>
                <span
                  className={cn(
                    "inline-block size-3 rounded-full",
                    player.online
                      ? "bg-success-fg shadow-[0_0_6px_color-mix(in_srgb,var(--success-fg)_50%,transparent)]"
                      : "bg-danger shadow-[0_0_6px_color-mix(in_srgb,var(--danger)_50%,transparent)]"
                  )}
                  aria-hidden
                />
                <span className="text-sm text-muted">
                  {player.online
                    ? t("instance.playerOnline")
                    : t("instance.playerOffline")}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {player.op ? (
                  <span className="inline-flex rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-bold text-warning-fg">
                    {t("instance.badgeOp")}
                  </span>
                ) : null}
                {player.whitelisted ? (
                  <span className="inline-flex rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-bold text-success-fg">
                    {t("instance.badgeWhitelist")}
                  </span>
                ) : null}
                {player.bannedIp ? (
                  <span className="inline-flex rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-bold text-danger-fg">
                    {t("instance.badgeBanIp")}
                  </span>
                ) : null}
                {player.bannedUuid ? (
                  <span className="inline-flex rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-accent-fg">
                    {t("instance.badgeBanUuid")}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="glass-card space-y-4 rounded-2xl p-5">
              <h3 className="font-semibold text-foreground">
                {t("instance.playerLocationTitle")}
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-surface-muted/30 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted">
                    {t("instance.playerCoords")}
                  </p>
                  <p className="mt-1 font-mono text-lg font-semibold text-foreground">
                    {coords ?? t("common.emDash")}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface-muted/30 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted">
                    {t("instance.playerDimension")}
                  </p>
                  <p className="mt-1 text-lg font-semibold text-foreground">
                    {dimension ?? t("common.emDash")}
                  </p>
                </div>
              </div>
            </div>

            {canEditPlayers ? (
              <div className="glass-card space-y-4 rounded-2xl p-5">
                <h3 className="font-semibold text-foreground">
                  {t("instance.playerActionsTitle")}
                </h3>

                <div className="space-y-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted">
                    {t("instance.playerPermsSection")}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={busy || player.op}
                      onClick={() => void runAction("op")}
                    >
                      {t("instance.actionOp")}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy || !player.op}
                      onClick={() => void runAction("deop")}
                    >
                      {t("instance.actionDeop")}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy || player.whitelisted}
                      onClick={() => void runAction("whitelist/add")}
                    >
                      {t("instance.actionWlAdd")}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy || !player.whitelisted}
                      onClick={() => void runAction("whitelist/remove")}
                    >
                      {t("instance.actionWlRemove")}
                    </Button>
                  </div>
                </div>

                <div className="space-y-3 border-t border-border pt-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-danger">
                    {t("instance.playerSecuritySection")}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busy || player.bannedUuid}
                      onClick={() => void runAction("ban")}
                    >
                      {t("instance.actionBan")}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy || !player.bannedUuid}
                      onClick={() => void runAction("pardon")}
                    >
                      {t("instance.actionPardon")}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busy || player.bannedIp}
                      onClick={() =>
                        void runAction(
                          "ban-ip",
                          banIpValue.trim()
                            ? { ip: banIpValue.trim() }
                            : {}
                        )
                      }
                    >
                      {t("instance.actionBanIp")}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy || !player.bannedIp}
                      onClick={() => void runAction("pardon-ip")}
                    >
                      {t("instance.actionPardonIp")}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busy || !player.online}
                      onClick={() => void runAction("kick")}
                      title={
                        player.online
                          ? undefined
                          : t("instance.kickOnlineOnly")
                      }
                    >
                      {t("instance.actionKick")}
                    </Button>
                  </div>
                  <Field
                    label={t("instance.banIpOptional")}
                    htmlFor="ban-ip-field"
                    hint={t("instance.banIpHint")}
                  >
                    <Input
                      id="ban-ip-field"
                      value={banIpValue}
                      onChange={(event) => setBanIpValue(event.target.value)}
                      placeholder={t("instance.banIpPlaceholder")}
                      autoComplete="off"
                    />
                  </Field>
                </div>
              </div>
            ) : (
              <div className="glass-card rounded-2xl p-5 text-sm text-muted">
                {t("instance.noManagePlayers")}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}
