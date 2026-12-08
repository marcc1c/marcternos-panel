"use client"

import { FormEvent, useCallback, useEffect, useState } from "react"
import { RefreshCw, Trash2, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/i18n/locale-provider"
import { ApiError, apiFetch, getApiBaseUrl } from "@/lib/api"
import type { FileEntry } from "@/lib/types"

interface AddonsResponse {
  kind: "plugins" | "mods" | "none"
  path: string
  entries: FileEntry[]
  message: string | null
}

interface InstanceAddonsPanelProps {
  instanceId: string
  canManage: boolean
  onError: (message: string | null) => void
}

export function InstanceAddonsPanel({
  instanceId,
  canManage,
  onError
}: InstanceAddonsPanelProps) {
  const { locale, t } = useI18n()
  const [data, setData] = useState<AddonsResponse | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const next = await apiFetch<AddonsResponse>(
        `/api/instances/${instanceId}/addons`
      )
      setData(next)
      onError(null)
    } catch (err) {
      onError(
        err instanceof Error ? err.message : t("addons.loadError")
      )
    }
  }, [instanceId, onError, t])

  useEffect(() => {
    void load()
  }, [load])

  const handleUpload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canManage) {
      return
    }
    const form = event.currentTarget
    const input = form.elements.namedItem("addon") as HTMLInputElement
    const file = input.files?.[0]
    if (!file) {
      return
    }

    setBusy(true)
    onError(null)
    try {
      const body = new FormData()
      body.append("file", file)
      const res = await fetch(
        `${getApiBaseUrl()}/api/instances/${instanceId}/addons`,
        {
          method: "POST",
          body,
          credentials: "include"
        }
      )
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as {
          error?: { message?: string }
        } | null
        throw new ApiError(
          res.status,
          "VALIDATION",
          payload?.error?.message ?? t("addons.uploadError")
        )
      }
      input.value = ""
      await load()
    } catch (err) {
      onError(err instanceof Error ? err.message : t("addons.uploadError"))
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (name: string) => {
    if (
      !canManage ||
      !window.confirm(t("files.confirmDelete", { path: name }))
    ) {
      return
    }
    setBusy(true)
    try {
      await apiFetch(
        `/api/instances/${instanceId}/addons/${encodeURIComponent(name)}`,
        { method: "DELETE" }
      )
      await load()
    } catch (err) {
      onError(err instanceof Error ? err.message : t("addons.deleteError"))
    } finally {
      setBusy(false)
    }
  }

  if (!data) {
    return (
      <p className="rounded-xl bg-white/70 px-4 py-6 text-stone-600 ring-1 ring-stone-200">
        {t("addons.loading")}
      </p>
    )
  }

  if (data.kind === "none") {
    return (
      <p className="rounded-xl bg-white/70 px-4 py-6 text-stone-600 ring-1 ring-stone-200">
        {data.message ?? t("addons.none")}
      </p>
    )
  }

  return (
    <section className="space-y-4" aria-label={t("addons.aria")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-stone-600">
          {t("addons.folderHelp", { kind: data.kind })}
        </p>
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

      {canManage ? (
        <form
          onSubmit={(event) => void handleUpload(event)}
          className="flex flex-col gap-3 rounded-2xl bg-white/85 p-4 ring-1 ring-stone-200 sm:flex-row sm:items-center"
        >
          <input
            name="addon"
            type="file"
            accept=".jar,.zip"
            aria-label={t("addons.fileAria")}
            className="flex-1 text-sm text-stone-700 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-700 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white"
          />
          <Button type="submit" disabled={busy}>
            <Upload className="size-4" aria-hidden />
            {t("common.upload")}
          </Button>
        </form>
      ) : null}

      <ul className="space-y-2">
        {data.entries.length === 0 ? (
          <li className="rounded-xl bg-white/70 px-4 py-6 text-stone-600 ring-1 ring-stone-200">
            {t("addons.empty", { kind: data.kind })}
          </li>
        ) : null}
        {data.entries.map((entry) => (
          <li
            key={entry.name}
            className="flex items-center justify-between gap-3 rounded-xl bg-white/85 px-4 py-3 text-sm ring-1 ring-stone-200"
          >
            <div>
              <p className="font-medium text-stone-900">{entry.name}</p>
              <p className="text-stone-500">
                {(entry.size / 1024).toFixed(1)} KB ·{" "}
                {new Date(entry.mtime).toLocaleString(locale)}
              </p>
            </div>
            {canManage ? (
              <Button
                size="sm"
                variant="danger"
                disabled={busy}
                aria-label={t("addons.deleteAria", { name: entry.name })}
                onClick={() => void handleDelete(entry.name)}
              >
                <Trash2 className="size-3.5" aria-hidden />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
