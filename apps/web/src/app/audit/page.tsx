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
        <p className="rounded-xl bg-white/70 px-4 py-6 text-stone-600 ring-1 ring-stone-200">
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
              className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <div className="overflow-x-auto rounded-2xl bg-white/85 ring-1 ring-stone-200">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-stone-200 bg-stone-50 text-stone-600">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("audit.when")}</th>
                  <th className="px-3 py-2 font-medium">{t("audit.who")}</th>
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
                    <td className="px-3 py-6 text-stone-500" colSpan={5}>
                      {t("audit.empty")}
                    </td>
                  </tr>
                ) : null}
                {entries.map((entry) => (
                  <tr key={entry.id} className="border-b border-stone-100">
                    <td className="whitespace-nowrap px-3 py-2 text-stone-600">
                      {new Date(entry.createdAt).toLocaleString(locale)}
                    </td>
                    <td className="px-3 py-2 text-stone-800">
                      {entry.userEmail ?? t("common.emDash")}
                    </td>
                    <td className="px-3 py-2 font-medium text-stone-900">
                      {entry.action}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-stone-600">
                      {entry.instanceId ?? t("common.emDash")}
                    </td>
                    <td className="max-w-xs truncate px-3 py-2 text-xs text-stone-500">
                      {entry.meta
                        ? JSON.stringify(entry.meta)
                        : t("common.emDash")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </AppShell>
  )
}
