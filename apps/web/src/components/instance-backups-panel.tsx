"use client"

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react"
import { AlertTriangle, ChevronDown, Plus, RefreshCw, Settings2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field, Input } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { apiFetch, getApiBaseUrl } from "@/lib/api"
import type {
  BackupDiskIssue,
  BackupDiskIssueReason,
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
  const { locale, t } = useI18n()
  const [bucket, setBucket] = useState<Bucket>("normal")
  const [data, setData] = useState<BackupsResponse | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)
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
      onError(err instanceof Error ? err.message : t("backups.loadError"))
    }
  }, [instanceId, onError, t])

  useEffect(() => {
    void loadBackups()
  }, [loadBackups])

  const activeList = useMemo(() => {
    if (!data) {
      return []
    }
    return bucket === "normal" ? data.normal.backups : data.preRestore.backups
  }, [bucket, data])

  const diskIssues = useMemo(() => {
    if (!data) {
      return [] as Array<BackupDiskIssue & { kind: "orphan" | "invalid" }>
    }
    const orphans = (data.orphans ?? []).map((issue) => ({
      ...issue,
      kind: "orphan" as const
    }))
    const invalid = (data.invalid ?? []).map((issue) => ({
      ...issue,
      kind: "invalid" as const
    }))
    return [...orphans, ...invalid]
  }, [data])

  const hasDiskIssues = diskIssues.length > 0

  const handleCreate = (event: FormEvent) => {
    event.preventDefault()
    if (!window.confirm(t("backups.createConfirm"))) {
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
        setShowCreate(false)
        setBucket("normal")
        setInfo(
          created.message ??
            t("backups.created", { size: formatBytes(created.sizeBytes) })
        )
        await onInstanceChanged()
        await loadBackups()
      } catch (err) {
        onError(err instanceof Error ? err.message : t("backups.createError"))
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
        setInfo(t("backups.settingsSaved"))
      } catch (err) {
        onError(
          err instanceof Error ? err.message : t("backups.settingsError")
        )
      } finally {
        setBusy(false)
      }
    })()
  }

  const kindLabel = (kind: BackupItem["kind"]) => {
    if (kind === "scheduled") {
      return t("backups.kindScheduled")
    }
    if (kind === "pre_restore") {
      return t("backups.kindPreRestore")
    }
    return t("backups.kindManual")
  }

  const issueReasonLabel = (reason: BackupDiskIssueReason) => {
    if (reason === "not_in_database") {
      return t("backups.issueNotInDatabase")
    }
    if (reason === "missing_file") {
      return t("backups.issueMissingFile")
    }
    if (reason === "zero_bytes") {
      return t("backups.issueZeroBytes")
    }
    return t("backups.issueNotZip")
  }

  return (
    <section className="space-y-4" aria-label={t("backups.aria")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface p-1"
          role="tablist"
          aria-label={t("backups.typeAria")}
        >
          <button
            type="button"
            role="tab"
            aria-selected={bucket === "normal"}
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
              bucket === "normal"
                ? "bg-accent text-accent-contrast"
                : "text-muted hover:bg-surface-muted hover:text-foreground"
            )}
            onClick={() => setBucket("normal")}
          >
            {t("backups.tabNormal", { count: data?.normal.count ?? 0 })}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={bucket === "pre_restore"}
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
              bucket === "pre_restore"
                ? "bg-accent text-accent-contrast"
                : "text-muted hover:bg-surface-muted hover:text-foreground"
            )}
            onClick={() => setBucket("pre_restore")}
          >
            {t("backups.tabPreRestore", {
              count: data?.preRestore.count ?? 0
            })}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void loadBackups()}
            disabled={busy}
            aria-label={t("common.refresh")}
          >
            <RefreshCw className="size-3.5" aria-hidden />
          </Button>
          {canEdit && bucket === "normal" ? (
            <Button
              size="sm"
              onClick={() => setShowCreate((open) => !open)}
              aria-expanded={showCreate}
            >
              <Plus className="size-3.5" aria-hidden />
              {t("backups.newBackup")}
            </Button>
          ) : null}
        </div>
      </div>

      {info ? (
        <p
          className="rounded-xl bg-accent-soft px-4 py-3 text-sm text-accent-fg ring-1 ring-accent/30"
          role="status"
        >
          {info}
        </p>
      ) : null}

      {hasDiskIssues ? (
        <div
          className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning-fg ring-1 ring-warning-fg/25"
          role="alert"
          aria-label={t("backups.diskIssuesAria")}
        >
          <p className="flex items-start gap-2 font-medium">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{t("backups.diskIssuesTitle")}</span>
          </p>
          <p className="mt-1 pl-6 text-warning-fg/90">{t("backups.diskIssuesHint")}</p>
          <ul className="mt-3 space-y-2 pl-6">
            {diskIssues.map((issue) => (
              <li key={`${issue.kind}-${issue.fileName}`}>
                <p className="font-medium text-foreground">{issue.fileName}</p>
                <p className="text-warning-fg">
                  {issue.kind === "orphan"
                    ? t("backups.issueKindOrphan")
                    : t("backups.issueKindInvalid")}
                  {" · "}
                  {formatBytes(issue.sizeBytes)}
                  {" · "}
                  {issueReasonLabel(issue.reason)}
                  {" · "}
                  {t("backups.cannotRestore")}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {canEdit && bucket === "normal" && showCreate ? (
        <form
          className="glass-card space-y-3 rounded-2xl p-4"
          onSubmit={handleCreate}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("common.name")} htmlFor="backup-title">
              <Input
                id="backup-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={t("backups.titlePlaceholder")}
              />
            </Field>
            <Field label={t("common.description")} htmlFor="backup-description">
              <Input
                id="backup-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder={t("backups.descriptionPlaceholder")}
              />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy}>
              {t("backups.create")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowCreate(false)}
            >
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      ) : null}

      <ul className="space-y-3">
        {activeList.length === 0 ? (
          <li className="glass-card rounded-2xl px-4 py-8 text-center text-muted">
            {bucket === "normal"
              ? hasDiskIssues
                ? t("backups.emptyNormalWithIssues")
                : t("backups.emptyNormal")
              : hasDiskIssues
                ? t("backups.emptyPreRestoreWithIssues")
                : t("backups.emptyPreRestore")}
          </li>
        ) : null}
        {activeList.map((backup) => (
          <li
            key={backup.id}
            className="glass-card flex flex-col gap-3 rounded-2xl p-4"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">
                  {backup.title || backup.fileName}
                </p>
                <p className="mt-1 text-sm text-muted">
                  {kindLabel(backup.kind)} · {formatBytes(backup.sizeBytes)} ·{" "}
                  {new Date(backup.createdAt).toLocaleString(locale)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  className="inline-flex items-center justify-center rounded-lg bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground ring-1 ring-border hover:bg-surface-muted"
                  href={`${getApiBaseUrl()}/api/instances/${instanceId}/backups/${backup.id}/download`}
                >
                  {t("backups.downloadZip")}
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
                      {t("backups.rename")}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => {
                        if (!window.confirm(t("backups.restoreConfirm"))) {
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
                            setInfo(result.message ?? t("backups.restored"))
                            setBucket("pre_restore")
                            await onInstanceChanged()
                            await loadBackups()
                          } catch (err) {
                            onError(
                              err instanceof Error
                                ? err.message
                                : t("backups.restoreError")
                            )
                          } finally {
                            setBusy(false)
                          }
                        })()
                      }}
                    >
                      {t("backups.restore")}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busy}
                      onClick={() => {
                        if (!window.confirm(t("backups.deleteConfirm"))) {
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
                                : t("backups.deleteError")
                            )
                          } finally {
                            setBusy(false)
                          }
                        })()
                      }}
                    >
                      {t("files.delete")}
                    </Button>
                  </>
                ) : null}
              </div>
            </div>

            {editingId === backup.id && canEdit ? (
              <form
                className="grid gap-3 rounded-xl bg-surface-muted p-3 ring-1 ring-border sm:grid-cols-[1fr_1fr_auto]"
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
                      setInfo(t("backups.updated"))
                      await loadBackups()
                    } catch (err) {
                      onError(
                        err instanceof Error
                          ? err.message
                          : t("backups.updateError")
                      )
                    } finally {
                      setBusy(false)
                    }
                  })()
                }}
              >
                <Field label={t("common.name")} htmlFor={`edit-title-${backup.id}`}>
                  <Input
                    id={`edit-title-${backup.id}`}
                    value={editTitle}
                    onChange={(event) => setEditTitle(event.target.value)}
                  />
                </Field>
                <Field
                  label={t("common.description")}
                  htmlFor={`edit-desc-${backup.id}`}
                >
                  <Input
                    id={`edit-desc-${backup.id}`}
                    value={editDescription}
                    onChange={(event) => setEditDescription(event.target.value)}
                  />
                </Field>
                <div className="flex items-end gap-2">
                  <Button type="submit" size="sm" disabled={busy}>
                    {t("common.save")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setEditingId(null)}
                  >
                    {t("common.cancel")}
                  </Button>
                </div>
              </form>
            ) : null}
          </li>
        ))}
      </ul>

      {canEdit ? (
        <div className="glass-card overflow-hidden rounded-2xl">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium text-foreground transition hover:bg-surface-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            aria-expanded={showAdvanced}
            onClick={() => setShowAdvanced((open) => !open)}
          >
            <span className="inline-flex items-center gap-2">
              <Settings2 className="size-4 text-muted" aria-hidden />
              {t("backups.advancedTitle")}
            </span>
            <ChevronDown
              className={cn(
                "size-4 text-muted transition",
                showAdvanced && "rotate-180"
              )}
              aria-hidden
            />
          </button>

          {showAdvanced ? (
            <form
              className="space-y-3 border-t border-border px-4 py-4"
              onSubmit={handleSaveSettings}
            >
              <p className="text-sm text-muted">{t("backups.advancedHint")}</p>
              <label className="flex items-center gap-2 text-sm text-foreground">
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
                {t("backups.autoEnable")}
              </label>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label={t("backups.intervalHours")} htmlFor="bk-interval">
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
                <Field
                  label={t("backups.retainNormal")}
                  htmlFor="bk-retain-normal"
                >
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
                <Field
                  label={t("backups.retainPreRestore")}
                  htmlFor="bk-retain-pre"
                >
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
                <p className="text-xs text-muted">
                  {t("backups.lastAuto", {
                    date: new Date(settingsForm.lastAutoAt).toLocaleString(
                      locale
                    )
                  })}
                </p>
              ) : null}
              <Button type="submit" size="sm" disabled={busy}>
                {t("backups.saveSettings")}
              </Button>
            </form>
          ) : null}
        </div>
      ) : null}
    </section>
  )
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
