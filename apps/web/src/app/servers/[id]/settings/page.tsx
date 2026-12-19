"use client"

import { FormEvent, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Trash2 } from "lucide-react"
import { useInstance } from "@/components/instance-provider"
import { VersionSelect } from "@/components/version-select"
import { Button } from "@/components/ui/button"
import { Field, Input, Select } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { apiFetch } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { canDeleteInstance } from "@/lib/permissions"
import {
  INSTANCE_SOFTWARE_LABELS,
  INSTANCE_SOFTWARE_OPTIONS,
  type Instance,
  type InstanceSoftware
} from "@/lib/types"

export default function InstanceSettingsPage() {
  const { t } = useI18n()
  const router = useRouter()
  const { me } = useAuth()
  const {
    instanceId,
    instance,
    busy,
    setBusy,
    setError,
    canEditProps,
    loadInstance
  } = useInstance()
  const [configNote, setConfigNote] = useState<string | null>(null)
  const [configForm, setConfigForm] = useState({
    name: "",
    software: "PAPER" as InstanceSoftware,
    version: "",
    memory: "2G",
    mcPort: 25565,
    jvmArgs: ""
  })
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)
  const [wipeData, setWipeData] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const canDelete = canDeleteInstance(me, instanceId)

  useEffect(() => {
    if (!instance) {
      return
    }
    setConfigForm({
      name: instance.name,
      software: instance.software,
      version: instance.version,
      memory: instance.memory,
      mcPort: instance.mcPort,
      jvmArgs: instance.jvmArgs ?? ""
    })
    if (instance.pendingRestart) {
      setConfigNote(t("instance.pendingRestart"))
    }
  }, [instance, t])

  const handleOpenDelete = () => {
    setWipeData(false)
    setIsDeleteOpen(true)
  }

  const handleCloseDelete = () => {
    if (isDeleting) {
      return
    }
    setIsDeleteOpen(false)
    setWipeData(false)
  }

  const handleDelete = async () => {
    if (!instance || !canDelete) {
      return
    }

    setIsDeleting(true)
    setError(null)

    try {
      const wipeQuery = wipeData ? "?wipe=true" : "?wipe=false"
      await apiFetch<void>(`/api/instances/${instance.id}${wipeQuery}`, {
        method: "DELETE"
      })
      router.push("/")
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("servers.deleteError")
      )
      setIsDeleting(false)
    }
  }

  const handleSaveConfig = async (event: FormEvent) => {
    event.preventDefault()
    if (!canEditProps) {
      return
    }
    setBusy(true)
    setError(null)
    setConfigNote(null)
    try {
      const updated = await apiFetch<Instance>(`/api/instances/${instanceId}`, {
        method: "PATCH",
        body: {
          name: configForm.name.trim(),
          software: configForm.software,
          version: configForm.version.trim(),
          memory: configForm.memory.trim(),
          mcPort: Number(configForm.mcPort),
          jvmArgs: configForm.jvmArgs.trim()
        }
      })
      setConfigForm({
        name: updated.name,
        software: updated.software,
        version: updated.version,
        memory: updated.memory,
        mcPort: updated.mcPort,
        jvmArgs: updated.jvmArgs ?? ""
      })
      setConfigNote(
        updated.pendingRestart
          ? t("instance.savedNeedsRestart")
          : t("instance.savedNextBoot")
      )
      await loadInstance()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("instance.saveConfigError")
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <section
        className="space-y-4"
        aria-label={t("instance.configSectionAria")}
      >
        <p className="text-sm text-muted">{t("instance.configHelp")}</p>
        {configNote ? (
          <p
            className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning-fg ring-1 ring-warning-fg/25"
            role="status"
          >
            {configNote}
          </p>
        ) : null}
        <form
          onSubmit={(event) => void handleSaveConfig(event)}
          className="glass-card grid gap-4 rounded-2xl p-5 sm:grid-cols-2"
        >
          <Field
            label={t("common.name")}
            htmlFor="cfg-name"
            className="sm:col-span-2"
          >
            <Input
              id="cfg-name"
              value={configForm.name}
              disabled={!canEditProps}
              onChange={(event) =>
                setConfigForm((current) => ({
                  ...current,
                  name: event.target.value
                }))
              }
            />
          </Field>
          <Field label={t("common.software")} htmlFor="cfg-software">
            <Select
              id="cfg-software"
              value={configForm.software}
              disabled={!canEditProps}
              onChange={(event) =>
                setConfigForm((current) => ({
                  ...current,
                  software: event.target.value as InstanceSoftware,
                  version: ""
                }))
              }
            >
              {INSTANCE_SOFTWARE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {INSTANCE_SOFTWARE_LABELS[option]}
                </option>
              ))}
            </Select>
          </Field>
          <VersionSelect
            id="cfg-version"
            software={configForm.software}
            value={configForm.version}
            disabled={!canEditProps}
            onChange={(version) =>
              setConfigForm((current) => ({ ...current, version }))
            }
          />
          <Field
            label={t("common.memory")}
            htmlFor="cfg-memory"
            hint={t("instance.memoryHint")}
          >
            <Input
              id="cfg-memory"
              value={configForm.memory}
              disabled={!canEditProps}
              onChange={(event) =>
                setConfigForm((current) => ({
                  ...current,
                  memory: event.target.value
                }))
              }
            />
          </Field>
          <Field label={t("common.port")} htmlFor="cfg-port">
            <Input
              id="cfg-port"
              type="number"
              min={1}
              max={65535}
              value={configForm.mcPort}
              disabled={!canEditProps}
              onChange={(event) =>
                setConfigForm((current) => ({
                  ...current,
                  mcPort: Number(event.target.value)
                }))
              }
            />
          </Field>
          <Field
            label={t("instance.jvmArgs")}
            htmlFor="cfg-jvm"
            className="sm:col-span-2"
            hint={t("instance.jvmHint")}
          >
            <Input
              id="cfg-jvm"
              value={configForm.jvmArgs}
              disabled={!canEditProps}
              placeholder="-XX:+UseG1GC"
              onChange={(event) =>
                setConfigForm((current) => ({
                  ...current,
                  jvmArgs: event.target.value
                }))
              }
            />
          </Field>
          {canEditProps ? (
            <div className="sm:col-span-2">
              <Button type="submit" disabled={busy}>
                {t("instance.saveConfig")}
              </Button>
            </div>
          ) : (
            <p className="sm:col-span-2 text-sm text-muted">
              {t("instance.noUpdatePermission")}
            </p>
          )}
        </form>
      </section>

      {canDelete && instance ? (
        <section
          className="space-y-3 rounded-2xl bg-surface/80 p-5 ring-1 ring-danger-fg/25"
          aria-label={t("instance.deleteSection")}
        >
          <h2 className="font-[family-name:var(--font-display)] text-lg text-foreground">
            {t("instance.deleteSection")}
          </h2>
          <p className="text-sm text-muted">{t("instance.deleteHelp")}</p>
          <Button
            variant="danger"
            disabled={busy || isDeleting}
            onClick={handleOpenDelete}
            aria-label={t("servers.deleteAria", { name: instance.name })}
          >
            <Trash2 className="size-4" aria-hidden />
            {t("common.delete")}
          </Button>
        </section>
      ) : null}

      {isDeleteOpen && instance ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-instance-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-surface p-5 ring-1 ring-border">
            <h2
              id="delete-instance-title"
              className="font-[family-name:var(--font-display)] text-xl text-foreground"
            >
              {t("servers.deleteTitle", { name: instance.name })}
            </h2>
            <p className="mt-2 text-sm text-muted">
              {t("servers.deleteBody")}
            </p>
            <label className="mt-4 flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                className="size-4 accent-[var(--accent)]"
                checked={wipeData}
                disabled={isDeleting}
                onChange={(event) => setWipeData(event.target.checked)}
              />
              {t("servers.deleteWipe")}
            </label>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button
                variant="secondary"
                disabled={isDeleting}
                onClick={handleCloseDelete}
              >
                {t("common.cancel")}
              </Button>
              <Button
                variant="danger"
                disabled={isDeleting}
                onClick={() => void handleDelete()}
                aria-label={t("servers.confirmDeleteAria", {
                  name: instance.name
                })}
              >
                {isDeleting ? t("common.deleting") : t("common.delete")}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
