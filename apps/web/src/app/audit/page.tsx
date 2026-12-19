"use client"

import { useCallback, useEffect, useState } from "react"
import { RefreshCw } from "lucide-react"
import { AppShell } from "@/components/app-shell"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/i18n/locale-provider"
import { ApiError, apiFetch } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { canViewAudit } from "@/lib/permissions"
import type { AuditEntry, AuditResponse } from "@/lib/types"
import { repairAuditMeta } from "@marcternos/shared"

const ACTION_LABELS: Record<string, { es: string; en: string }> = {
  "auth.login_failed": { es: "Login fallido", en: "Failed login" },
  "instance.create": { es: "Creó el servidor", en: "Created the server" },
  "instance.update": { es: "Cambió ajustes", en: "Changed settings" },
  "instance.start": { es: "Arrancó el servidor", en: "Started the server" },
  "instance.stop": { es: "Paró el servidor", en: "Stopped the server" },
  "instance.restart": { es: "Reinició el servidor", en: "Restarted the server" },
  "instance.delete": { es: "Eliminó el servidor", en: "Deleted the server" },
  "instance.recover": { es: "Recuperó servidores", en: "Recovered servers" },
  "properties.update": { es: "Cambió propiedades", en: "Changed properties" },
  "gamerule.set": { es: "Cambió una gamerule", en: "Changed a gamerule" },
  "players.op": { es: "Dio OP", en: "Gave OP" },
  "players.deop": { es: "Quitó OP", en: "Removed OP" },
  "players.whitelist_add": { es: "Añadió a la whitelist", en: "Added to whitelist" },
  "players.whitelist_remove": { es: "Quitó de la whitelist", en: "Removed from whitelist" },
  "players.ban": { es: "Baneó a un jugador", en: "Banned a player" },
  "players.pardon": { es: "Perdonó a un jugador", en: "Pardoned a player" },
  "players.kick": { es: "Expulsó a un jugador", en: "Kicked a player" },
  "players.ban_ip": { es: "Baneó una IP", en: "Banned an IP" },
  "players.pardon_ip": { es: "Perdonó una IP", en: "Pardoned an IP" },
  "console.command": { es: "Envió un comando", en: "Sent a command" },
  "files.write": { es: "Editó un archivo", en: "Edited a file" },
  "files.rename": { es: "Renombró un archivo", en: "Renamed a file" },
  "files.mkdir": { es: "Creó una carpeta", en: "Created a folder" },
  "files.upload": { es: "Subió un archivo", en: "Uploaded a file" },
  "files.delete": { es: "Borró un archivo", en: "Deleted a file" },
  "files.icon": { es: "Cambió la foto del servidor", en: "Changed the server photo" },
  "addon.upload": { es: "Subió un addon", en: "Uploaded an addon" },
  "addon.delete": { es: "Borró un addon", en: "Deleted an addon" },
  "backup.create": { es: "Creó un backup", en: "Created a backup" },
  "backup.update": { es: "Editó un backup", en: "Edited a backup" },
  "backup.restore": { es: "Restauró un backup", en: "Restored a backup" },
  "backup.delete": { es: "Borró un backup", en: "Deleted a backup" },
  "backup.settings": { es: "Cambió ajustes de backup", en: "Changed backup settings" },
  "users.create": { es: "Creó un usuario", en: "Created a user" },
  "users.update": { es: "Cambió un usuario", en: "Changed a user" },
  "users.delete": { es: "Borró un usuario", en: "Deleted a user" },
  "members.set": { es: "Cambió un miembro", en: "Changed a member" },
  "members.remove": { es: "Quitó un miembro", en: "Removed a member" },
  "settings.update": { es: "Cambió ajustes del panel", en: "Changed panel settings" }
}

function actionLabel(action: string, locale: string): string {
  const labels = ACTION_LABELS[action]
  if (!labels) {
    return action
  }
  return locale === "en" ? labels.en : labels.es
}

function formatChangeValue(value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return "—"
  }
  return String(value)
}

function repairedMeta(entry: AuditEntry): Record<string, unknown> | null {
  if (!entry.meta) {
    return null
  }
  const repaired = repairAuditMeta(entry.meta)
  if (!repaired || typeof repaired !== "object" || Array.isArray(repaired)) {
    return entry.meta
  }
  return repaired as Record<string, unknown>
}

function formatAuditDetail(entry: AuditEntry, empty: string): string {
  const meta = repairedMeta(entry)
  if (!meta) {
    return empty
  }

  if (Array.isArray(meta.changes)) {
    return meta.changes
      .map((change) => {
        if (!change || typeof change !== "object") {
          return null
        }
        const item = change as { key?: unknown; from?: unknown; to?: unknown }
        if (typeof item.key !== "string") {
          return null
        }
        return `${item.key}: ${formatChangeValue(item.from)} → ${formatChangeValue(item.to)}`
      })
      .filter((line): line is string => Boolean(line))
      .join(" · ")
  }

  if (meta.changes && typeof meta.changes === "object" && !Array.isArray(meta.changes)) {
    return Object.entries(meta.changes as Record<string, unknown>)
      .map(([key, value]) => `${key}: ${formatChangeValue(value)}`)
      .join(" · ")
  }

  const parts: string[] = []
  if (typeof meta.name === "string" && meta.name) {
    parts.push(meta.name)
  }
  if (typeof meta.command === "string" && meta.command) {
    parts.push(meta.command)
  }
  if (typeof meta.path === "string" && meta.path) {
    parts.push(meta.path)
  }
  if (typeof meta.fileName === "string" && meta.fileName) {
    parts.push(meta.fileName)
  }
  if (typeof meta.newName === "string" && meta.newName) {
    parts.push(`→ ${meta.newName}`)
  }
  if (typeof meta.value === "string" || typeof meta.value === "number" || typeof meta.value === "boolean") {
    parts.push(String(meta.value))
  }
  if (typeof meta.email === "string" && meta.email) {
    parts.push(meta.email)
  }
  if (typeof meta.role === "string" && meta.role) {
    parts.push(meta.role)
  }
  if (typeof meta.reason === "string" && meta.reason) {
    parts.push(meta.reason)
  }
  if (typeof meta.ip === "string" && meta.ip) {
    parts.push(meta.ip)
  }
  if (Array.isArray(meta.keys)) {
    parts.push(meta.keys.map(String).join(", "))
  }
  if (meta.passwordChanged === true) {
    parts.push("password")
  }

  if (parts.length > 0) {
    return parts.join(" · ")
  }

  return JSON.stringify(meta)
}

export default function AuditPage() {
  const { me, isLoading } = useAuth()
  const { locale, t } = useI18n()
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const allowed = canViewAudit(me)

  const load = useCallback(async () => {
    if (!allowed) {
      return
    }
    setBusy(true)
    setError(null)
    try {
      const data = await apiFetch<AuditResponse>("/api/audit?limit=150")
      setEntries(data.entries ?? [])
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return
      }
      setError(err instanceof Error ? err.message : t("audit.loadError"))
    } finally {
      setBusy(false)
    }
  }, [allowed, t])

  useEffect(() => {
    if (!isLoading && me && allowed) {
      void load()
    }
  }, [isLoading, me, allowed, load])

  return (
    <AppShell title={t("audit.title")} description={t("audit.description")}>
      {!allowed ? (
        <p className="rounded-xl bg-surface/70 px-4 py-6 text-muted ring-1 ring-border">
          {t("audit.denied")}
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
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

          {error ? (
            <p
              className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-fg ring-1 ring-danger-fg/25"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <div className="overflow-x-auto rounded-2xl bg-surface/85 ring-1 ring-border">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-surface-muted text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("audit.when")}</th>
                  <th className="px-3 py-2 font-medium">{t("audit.who")}</th>
                  <th className="px-3 py-2 font-medium">{t("audit.ip")}</th>
                  <th className="px-3 py-2 font-medium">{t("audit.action")}</th>
                  <th className="px-3 py-2 font-medium">
                    {t("audit.instance")}
                  </th>
                  <th className="px-3 py-2 font-medium">{t("audit.detail")}</th>
                </tr>
              </thead>
              <tbody>
                {entries.length === 0 ? (
                  <tr>
                    <td className="px-3 py-6 text-muted" colSpan={6}>
                      {t("audit.empty")}
                    </td>
                  </tr>
                ) : null}
                {entries.map((entry) => {
                  const detail = formatAuditDetail(entry, t("common.emDash"))
                  const hasLostGlyphs = detail.includes("\uFFFD")
                  return (
                  <tr key={entry.id} className="border-b border-border align-top">
                    <td className="whitespace-nowrap px-3 py-2 text-muted">
                      {new Date(entry.createdAt).toLocaleString(locale)}
                    </td>
                    <td className="px-3 py-2 text-foreground">
                      {entry.userEmail ?? t("common.emDash")}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-foreground">
                      {entry.ip ?? t("common.emDash")}
                    </td>
                    <td className="px-3 py-2 font-medium text-foreground">
                      {actionLabel(entry.action, locale)}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-muted">
                      {entry.instanceId ?? t("common.emDash")}
                    </td>
                    <td className="max-w-md px-3 py-2 font-[family-name:var(--font-sans)] text-xs whitespace-pre-wrap text-muted">
                      {detail}
                      {hasLostGlyphs ? (
                        <p className="mt-1 text-[11px] text-warning-fg">
                          {t("audit.lostGlyphs")}
                        </p>
                      ) : null}
                    </td>
                  </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </AppShell>
  )
}
