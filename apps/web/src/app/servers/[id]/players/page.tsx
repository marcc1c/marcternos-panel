"use client"

import { useEffect, useState } from "react"
import { RefreshCw } from "lucide-react"
import { useInstance } from "@/components/instance-provider"
import { Button } from "@/components/ui/button"
import { Field, Input } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { apiFetch } from "@/lib/api"

export default function InstancePlayersPage() {
  const { t } = useI18n()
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
  const [playerName, setPlayerName] = useState("")

  useEffect(() => {
    if (canSeePlayers) {
      void loadPlayers()
    }
  }, [canSeePlayers, loadPlayers])

  if (!canSeePlayers) {
    return (
      <p className="glass-card rounded-2xl px-4 py-6 text-muted">
        {t("instance.noEditPermission")}
      </p>
    )
  }

  const runPlayerAction = async (
    path: string,
    body: Record<string, string>
  ) => {
    setBusy(true)
    setError(null)
    try {
      await apiFetch(`/api/instances/${instanceId}/players/${path}`, {
        method: "POST",
        body
      })
      setPlayerName("")
      await loadPlayers()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("instance.playerActionError")
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-5" aria-label={t("instance.tabPlayers")}>
      {!players ? (
        <p className="glass-card rounded-2xl px-4 py-6 text-muted">
          {t("instance.loadingPlayers")}
        </p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted">
              {t("instance.onlineVia", { source: players.onlineSource })}
            </p>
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

          <div className="grid gap-4 sm:grid-cols-2">
            {(
              [
                [t("instance.playersOnline"), players.online],
                [t("instance.playersOps"), players.ops],
                [t("instance.playersWhitelist"), players.whitelist],
                [t("instance.playersBanned"), players.banned]
              ] as const
            ).map(([title, list]) => (
              <div key={title} className="glass-card rounded-2xl p-4">
                <h2 className="font-medium text-foreground">{title}</h2>
                <ul className="mt-2 space-y-1 text-sm text-muted">
                  {list.length === 0 ? <li>{t("common.emDash")}</li> : null}
                  {list.map((name) => (
                    <li key={`${title}-${name}`}>{name}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {canEditPlayers ? (
            <div className="glass-card space-y-3 rounded-2xl p-4">
              <Field label={t("instance.playerLabel")} htmlFor="player-name">
                <Input
                  id="player-name"
                  value={playerName}
                  onChange={(event) => setPlayerName(event.target.value)}
                  placeholder={t("instance.playerPlaceholder")}
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={busy || !playerName.trim()}
                  onClick={() =>
                    void runPlayerAction("op", { name: playerName.trim() })
                  }
                >
                  Op
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy || !playerName.trim()}
                  onClick={() =>
                    void runPlayerAction("deop", { name: playerName.trim() })
                  }
                >
                  Deop
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy || !playerName.trim()}
                  onClick={() =>
                    void runPlayerAction("whitelist/add", {
                      name: playerName.trim()
                    })
                  }
                >
                  WL +
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy || !playerName.trim()}
                  onClick={() =>
                    void runPlayerAction("whitelist/remove", {
                      name: playerName.trim()
                    })
                  }
                >
                  WL −
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busy || !playerName.trim()}
                  onClick={() =>
                    void runPlayerAction("ban", { name: playerName.trim() })
                  }
                >
                  Ban
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy || !playerName.trim()}
                  onClick={() =>
                    void runPlayerAction("pardon", { name: playerName.trim() })
                  }
                >
                  Pardon
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}
