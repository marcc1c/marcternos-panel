"use client"

import { useCallback, useEffect, useState } from "react"
import { RefreshCw } from "lucide-react"
import { AppShell } from "@/components/app-shell"
import { Button } from "@/components/ui/button"
import { ApiError, apiFetch } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { canViewAudit } from "@/lib/permissions"
import type { AuditEntry, AuditResponse } from "@/lib/types"

export default function AuditPage() {
  const { me, isLoading } = useAuth()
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
      setError(err instanceof Error ? err.message : "No se pudo cargar el audit")
    } finally {
      setBusy(false)
    }
  }, [allowed])

  useEffect(() => {
    if (!isLoading && me && allowed) {
      void load()
    }
  }, [isLoading, me, allowed, load])

  return (
    <AppShell
      title="Audit log"
      description="Acciones sensibles del panel (start/stop/delete/backups y logins fallidos)."
    >
      {!allowed ? (
        <p className="rounded-xl bg-white/70 px-4 py-6 text-stone-600 ring-1 ring-stone-200">
          Necesitas permiso de settings para ver el audit.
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
              Actualizar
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
                  <th className="px-3 py-2 font-medium">Cuándo</th>
                  <th className="px-3 py-2 font-medium">Quién</th>
                  <th className="px-3 py-2 font-medium">Acción</th>
                  <th className="px-3 py-2 font-medium">Instancia</th>
                  <th className="px-3 py-2 font-medium">Detalle</th>
                </tr>
              </thead>
              <tbody>
                {entries.length === 0 ? (
                  <tr>
                    <td className="px-3 py-6 text-stone-500" colSpan={5}>
                      Sin eventos todavía.
                    </td>
                  </tr>
                ) : null}
                {entries.map((entry) => (
                  <tr key={entry.id} className="border-b border-stone-100">
                    <td className="whitespace-nowrap px-3 py-2 text-stone-600">
                      {new Date(entry.createdAt).toLocaleString()}
                    </td>
                    <td className="px-3 py-2 text-stone-800">
                      {entry.userEmail ?? "—"}
                    </td>
                    <td className="px-3 py-2 font-medium text-stone-900">
                      {entry.action}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-stone-600">
                      {entry.instanceId ?? "—"}
                    </td>
                    <td className="max-w-xs truncate px-3 py-2 text-xs text-stone-500">
                      {entry.meta ? JSON.stringify(entry.meta) : "—"}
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
