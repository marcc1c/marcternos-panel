"use client"

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react"
import { RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field, Input } from "@/components/ui/field"
import { apiFetch, getApiBaseUrl } from "@/lib/api"
import type {
  BackupItem,
  BackupSettings,
  BackupsResponse
} from "@/lib/types"
import { cn } from "@/lib/utils"

type Bucket = "normal" | "pre_restore"

interface InstanceBackupsPanelProps {
  instanceId: string
  canEdit: boolean
  busy: boolean
  setBusy: (value: boolean) => void
  onError: (message: string | null) => void
  onInstanceChanged: () => Promise<void>
}

export function InstanceBackupsPanel({
  instanceId,
  canEdit,
  busy,
  setBusy,
  onError,
  onInstanceChanged
}: InstanceBackupsPanelProps) {
  const [bucket, setBucket] = useState<Bucket>("normal")
  const [data, setData] = useState<BackupsResponse | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [settingsForm, setSettingsForm] = useState<BackupSettings>({
    autoEnabled: false,
    intervalHours: 24,
    retainNormal: 10,
    retainPreRestore: 5,
    lastAutoAt: null
  })
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState("")
  const [editDescription, setEditDescription] = useState("")

  const loadBackups = useCallback(async () => {
    try {
      const response = await apiFetch<BackupsResponse>(
        `/api/instances/${instanceId}/backups`
      )
      setData(response)
      if (response.settings) {
        setSettingsForm(response.settings)
      }
    } catch (err) {
      onError(
        err instanceof Error ? err.message : "No se pudieron cargar los backups"
      )
    }
  }, [instanceId, onError])

  useEffect(() => {
    void loadBackups()
  }, [loadBackups])

  const activeList = useMemo(() => {
    if (!data) {
      return []
    }
    return bucket === "normal" ? data.normal.backups : data.preRestore.backups
  }, [bucket, data])

  const activeTotal = bucket === "normal"
    ? data?.normal.totalSizeBytes ?? 0
    : data?.preRestore.totalSizeBytes ?? 0

  const handleCreate = (event: FormEvent) => {
    event.preventDefault()
    if (
      !window.confirm(
        "Se va a PARAR el servidor para crear un backup consistente. ¿Continuar?"
      )
    ) {
      return
    }
    void (async () => {
      setBusy(true)
      onError(null)
      setInfo(null)
      try {
        const created = await apiFetch<BackupItem>(
          `/api/instances/${instanceId}/backups`,
          {
            method: "POST",
            body: {
              title: title.trim() || undefined,
              description: description.trim() || undefined
            }
          }
        )
        setTitle("")
        setDescription("")
        setInfo(
          created.message ??
            `Backup creado (${formatBytes(created.sizeBytes)})`
        )
        await onInstanceChanged()
        await loadBackups()
      } catch (err) {
        onError(
          err instanceof Error ? err.message : "No se pudo crear el backup"
        )
      } finally {
        setBusy(false)
      }
    })()
  }

  const handleSaveSettings = (event: FormEvent) => {
    event.preventDefault()
    void (async () => {
      setBusy(true)
      onError(null)
      try {
        const result = await apiFetch<{ settings: BackupSettings }>(
          `/api/instances/${instanceId}/backup-settings`,
          {
            method: "PATCH",
            body: {
              autoEnabled: settingsForm.autoEnabled,
              intervalHours: settingsForm.intervalHours,
              retainNormal: settingsForm.retainNormal,
              retainPreRestore: settingsForm.retainPreRestore
            }
          }
        )
        setSettingsForm(result.settings)
        setInfo("Ajustes de backups guardados")
      } catch (err) {
        onError(
          err instanceof Error
            ? err.message
            : "No se pudieron guardar los ajustes"
        )
      } finally {
        setBusy(false)
      }
    })()
  }

  return (
    <section className="space-y-4" aria-label="Backups">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1 text-sm text-stone-600">
          <p>
            Crear backup <strong className="font-medium text-stone-800">para el servidor</strong>.
            Restaurar guarda antes una copia en “Antes de restaurar” y luego aplica el zip.
          </p>
          <p>
            Total carpeta:{" "}
            <strong className="font-medium text-stone-800">
              {formatBytes(data?.totalSizeBytes ?? 0)}
            </strong>
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void loadBackups()}
          disabled={busy}
        >
          <RefreshCw className="size-3.5" aria-hidden />
          Actualizar
        </Button>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Tipo de backups">
        <Button
          size="sm"
          variant={bucket === "normal" ? "primary" : "secondary"}
          aria-selected={bucket === "normal"}
          onClick={() => setBucket("normal")}
        >
          Normales ({data?.normal.count ?? 0}) · {formatBytes(data?.normal.totalSizeBytes ?? 0)}
        </Button>
        <Button
          size="sm"
          variant={bucket === "pre_restore" ? "primary" : "secondary"}
          aria-selected={bucket === "pre_restore"}
          onClick={() => setBucket("pre_restore")}
        >
          Antes de restaurar ({data?.preRestore.count ?? 0}) ·{" "}
          {formatBytes(data?.preRestore.totalSizeBytes ?? 0)}
        </Button>
      </div>

      {info ? (
        <p
          className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-emerald-200"
          role="status"
        >
          {info}
        </p>
      ) : null}

      {canEdit ? (
        <form
          className="space-y-3 rounded-2xl bg-white/85 p-4 ring-1 ring-stone-200"
          onSubmit={handleSaveSettings}
        >
          <p className="text-sm font-medium text-stone-900">Automáticos y retención</p>
          <label className="flex items-center gap-2 text-sm text-stone-700">
            <input
              type="checkbox"
              checked={settingsForm.autoEnabled}
              onChange={(event) =>
                setSettingsForm((prev) => ({
                  ...prev,
                  autoEnabled: event.target.checked
                }))
              }
            />
            Activar backups automáticos (para el server)
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Cada (horas)" htmlFor="bk-interval">
              <Input
                id="bk-interval"
                type="number"
                min={1}
                max={720}
                value={settingsForm.intervalHours}
                onChange={(event) =>
                  setSettingsForm((prev) => ({
                    ...prev,
                    intervalHours: Number(event.target.value) || 24
                  }))
                }
              />
            </Field>
            <Field label="Guardar normales" htmlFor="bk-retain-normal">
              <Input
                id="bk-retain-normal"
                type="number"
                min={1}
                max={100}
                value={settingsForm.retainNormal}
                onChange={(event) =>
                  setSettingsForm((prev) => ({
                    ...prev,
                    retainNormal: Number(event.target.value) || 10
                  }))
                }
              />
            </Field>
            <Field label="Guardar pre-restore" htmlFor="bk-retain-pre">
              <Input
                id="bk-retain-pre"
                type="number"
                min={1}
                max={100}
                value={settingsForm.retainPreRestore}
                onChange={(event) =>
                  setSettingsForm((prev) => ({
                    ...prev,
                    retainPreRestore: Number(event.target.value) || 5
                  }))
                }
              />
            </Field>
          </div>
          {settingsForm.lastAutoAt ? (
            <p className="text-xs text-stone-500">
              Último automático: {new Date(settingsForm.lastAutoAt).toLocaleString()}
            </p>
          ) : null}
          <Button type="submit" size="sm" disabled={busy}>
            Guardar ajustes
          </Button>
        </form>
      ) : null}

      {canEdit && bucket === "normal" ? (
        <form
          className="flex flex-col gap-3 rounded-2xl bg-white/85 p-4 ring-1 ring-stone-200"
          onSubmit={handleCreate}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nombre" htmlFor="backup-title">
              <Input
                id="backup-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Snapshot limpio"
              />
            </Field>
            <Field label="Descripción" htmlFor="backup-description">
              <Input
                id="backup-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Antes de actualizar mods"
              />
            </Field>
          </div>
          <Button type="submit" disabled={busy}>
            Crear backup (para el server)
          </Button>
        </form>
      ) : null}

      <p className="text-sm text-stone-600">
        Vista actual:{" "}
        <strong className="font-medium text-stone-800">
          {bucket === "normal" ? "Normales (manual + auto)" : "Antes de restaurar"}
        </strong>{" "}
        · {activeList.length} · {formatBytes(activeTotal)}
      </p>

      <ul className="space-y-3">
        {activeList.length === 0 ? (
          <li className="rounded-xl bg-white/70 px-4 py-6 text-stone-600 ring-1 ring-stone-200">
            {bucket === "normal"
              ? "Todavía no hay backups normales."
              : "Todavía no hay backups de “antes de restaurar”."}
          </li>
        ) : null}
        {activeList.map((backup) => (
          <li
            key={backup.id}
            className="flex flex-col gap-3 rounded-2xl bg-white/85 p-4 ring-1 ring-stone-200"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="text-sm text-stone-700">
                <p className="font-medium text-stone-900">
                  {backup.title || backup.fileName}
                </p>
                <p className="text-xs uppercase tracking-wide text-stone-500">
                  {kindLabel(backup.kind)}
                </p>
                <p>
                  Peso:{" "}
                  <strong className="font-medium text-stone-900">
                    {formatBytes(backup.sizeBytes)}
                  </strong>{" "}
                  · {new Date(backup.createdAt).toLocaleString()}
                  {backup.createdByEmail ? ` · ${backup.createdByEmail}` : ""}
                </p>
                {backup.description ? (
                  <p className="text-stone-500">{backup.description}</p>
                ) : null}
                <p className="text-xs text-stone-400">{backup.fileName}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  className="inline-flex items-center justify-center rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 ring-1 ring-stone-300 hover:bg-stone-50"
                  href={`${getApiBaseUrl()}/api/instances/${instanceId}/backups/${backup.id}/download`}
                >
                  Descargar zip
                </a>
                {canEdit ? (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => {
                        setEditingId(backup.id)
                        setEditTitle(backup.title || "")
                        setEditDescription(backup.description || "")
                      }}
                    >
                      Renombrar
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => {
                        if (
                          !window.confirm(
                            "¿Restaurar este backup?\n\n1) Se para el servidor\n2) Se guarda una copia en “Antes de restaurar”\n3) Se aplica este backup\n4) Se vuelve a arrancar"
                          )
                        ) {
                          return
                        }
                        void (async () => {
                          setBusy(true)
                          onError(null)
                          setInfo(null)
                          try {
                            const result = await apiFetch<{ message?: string }>(
                              `/api/instances/${instanceId}/backups/${backup.id}/restore`,
                              {
                                method: "POST",
                                body: { startAfter: true }
                              }
                            )
                            setInfo(
                              result.message ??
                                "Restaurado (con copia previa) y arrancado"
                            )
                            setBucket("pre_restore")
                            await onInstanceChanged()
                            await loadBackups()
                          } catch (err) {
                            onError(
                              err instanceof Error
                                ? err.message
                                : "Restore fallido"
                            )
                          } finally {
                            setBusy(false)
                          }
                        })()
                      }}
                    >
                      Restaurar y arrancar
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busy}
                      onClick={() => {
                        if (!window.confirm("¿Borrar este backup?")) {
                          return
                        }
                        void (async () => {
                          setBusy(true)
                          try {
                            await apiFetch(
                              `/api/instances/${instanceId}/backups/${backup.id}`,
                              { method: "DELETE" }
                            )
                            await loadBackups()
                          } catch (err) {
                            onError(
                              err instanceof Error
                                ? err.message
                                : "No se pudo borrar"
                            )
                          } finally {
                            setBusy(false)
                          }
                        })()
                      }}
                    >
                      Borrar
                    </Button>
                  </>
                ) : null}
              </div>
            </div>

            {editingId === backup.id && canEdit ? (
              <form
                className={cn(
                  "grid gap-3 rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200 sm:grid-cols-[1fr_1fr_auto]"
                )}
                onSubmit={(event) => {
                  event.preventDefault()
                  void (async () => {
                    setBusy(true)
                    onError(null)
                    try {
                      await apiFetch(
                        `/api/instances/${instanceId}/backups/${backup.id}`,
                        {
                          method: "PATCH",
                          body: {
                            title: editTitle.trim() || null,
                            description: editDescription.trim() || null
                          }
                        }
                      )
                      setEditingId(null)
                      setInfo("Backup actualizado")
                      await loadBackups()
                    } catch (err) {
                      onError(
                        err instanceof Error
                          ? err.message
                          : "No se pudo actualizar"
                      )
                    } finally {
                      setBusy(false)
                    }
                  })()
                }}
              >
                <Field label="Nombre" htmlFor={`edit-title-${backup.id}`}>
                  <Input
                    id={`edit-title-${backup.id}`}
                    value={editTitle}
                    onChange={(event) => setEditTitle(event.target.value)}
                  />
                </Field>
                <Field label="Descripción" htmlFor={`edit-desc-${backup.id}`}>
                  <Input
                    id={`edit-desc-${backup.id}`}
                    value={editDescription}
                    onChange={(event) => setEditDescription(event.target.value)}
                  />
                </Field>
                <div className="flex items-end gap-2">
                  <Button type="submit" size="sm" disabled={busy}>
                    Guardar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setEditingId(null)}
                  >
                    Cancelar
                  </Button>
                </div>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}

function kindLabel(kind: BackupItem["kind"]) {
  if (kind === "scheduled") {
    return "Automático"
  }
  if (kind === "pre_restore") {
    return "Antes de restaurar"
  }
  return "Manual"
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B"
  }
  const units = ["B", "KB", "MB", "GB", "TB"]
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = unit === 0 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(digits)} ${units[unit]}`
}
