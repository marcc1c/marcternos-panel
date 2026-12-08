"use client"

import { FormEvent, useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { Play, Plus, Square, Trash2 } from "lucide-react"
import { AppShell } from "@/components/app-shell"
import { StatusBadge } from "@/components/status-badge"
import { VersionSelect } from "@/components/version-select"
import { Button } from "@/components/ui/button"
import { Field, Input, Select } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { ApiError, apiFetch } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import {
  canCreateInstances,
  canDeleteInstance,
  canStartInstance,
  canStopInstance
} from "@/lib/permissions"
import {
  INSTANCE_SOFTWARE_LABELS,
  INSTANCE_SOFTWARE_OPTIONS,
  type CreateInstanceBody,
  type Instance,
  type InstanceSoftware,
  type InstancesResponse
} from "@/lib/types"

const EMPTY_FORM: CreateInstanceBody = {
  name: "",
  software: "PAPER",
  version: "LATEST",
  memory: "2G",
  mcPort: 25565
}

export default function ServersPage() {
  const { me, isLoading } = useAuth()
  const { t } = useI18n()
  const [instances, setInstances] = useState<Instance[]>([])
  const [listError, setListError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [formSuccess, setFormSuccess] = useState<string | null>(null)
  const [isLoadingList, setIsLoadingList] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<CreateInstanceBody>(EMPTY_FORM)
  const [deleteTarget, setDeleteTarget] = useState<Instance | null>(null)
  const [wipeData, setWipeData] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  const canCreate = canCreateInstances(me)

  const loadInstances = useCallback(async () => {
    setIsLoadingList(true)
    setListError(null)

    try {
      const data = await apiFetch<InstancesResponse>("/api/instances")
      setInstances(data.instances ?? [])
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return
      }

      setListError(
        err instanceof Error ? err.message : t("servers.loadError")
      )
    } finally {
      setIsLoadingList(false)
    }
  }, [t])

  useEffect(() => {
    if (!isLoading && me) {
      void loadInstances()
    }
  }, [isLoading, me, loadInstances])

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)
    setFormSuccess(null)
    setIsCreating(true)

    try {
      const created = await apiFetch<Instance>("/api/instances", {
        method: "POST",
        body: {
          ...form,
          mcPort: Number(form.mcPort)
        }
      })

      setInstances((current) => [created, ...current])
      setForm(EMPTY_FORM)
      setShowForm(false)
      setFormSuccess(t("servers.created", { name: created.name }))
      await loadInstances()
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : t("servers.createError")
      )
    } finally {
      setIsCreating(false)
    }
  }

  const handleStart = async (instance: Instance) => {
    setBusyId(instance.id)
    setListError(null)

    try {
      const updated = await apiFetch<Instance>(
        `/api/instances/${instance.id}/start`,
        { method: "POST", body: {} }
      )
      setInstances((current) =>
        current.map((item) => (item.id === updated.id ? updated : item))
      )
      await loadInstances()
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : t("servers.startError")
      )
    } finally {
      setBusyId(null)
    }
  }

  const handleStop = async (instance: Instance) => {
    setBusyId(instance.id)
    setListError(null)

    try {
      const updated = await apiFetch<Instance>(
        `/api/instances/${instance.id}/stop`,
        { method: "POST", body: {} }
      )
      setInstances((current) =>
        current.map((item) => (item.id === updated.id ? updated : item))
      )
      await loadInstances()
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : t("servers.stopError")
      )
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) {
      return
    }

    setIsDeleting(true)
    setListError(null)

    try {
      const wipeQuery = wipeData ? "?wipe=true" : "?wipe=false"
      await apiFetch<void>(`/api/instances/${deleteTarget.id}${wipeQuery}`, {
        method: "DELETE"
      })
      setInstances((current) =>
        current.filter((item) => item.id !== deleteTarget.id)
      )
      setFormSuccess(
        wipeData
          ? t("servers.deletedWiped", { name: deleteTarget.name })
          : t("servers.deletedKept", { name: deleteTarget.name })
      )
      setDeleteTarget(null)
      setWipeData(false)
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : t("servers.deleteError")
      )
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <AppShell title={t("servers.title")} description={t("servers.description")}>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            {instances.length === 0
              ? t("servers.emptyCount")
              : instances.length === 1
                ? t("servers.countOne", { count: instances.length })
                : t("servers.countMany", { count: instances.length })}
          </p>

          {canCreate ? (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/servers/new"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-3.5 py-2 text-sm font-medium text-white transition hover:bg-accent-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                <Plus className="size-4" aria-hidden />
                {t("servers.createWizard")}
              </Link>
              <Button
                variant={showForm ? "secondary" : "ghost"}
                onClick={() => setShowForm((value) => !value)}
                aria-expanded={showForm}
                aria-controls="create-instance-form"
              >
                {showForm ? t("common.closeForm") : t("servers.quickCreate")}
              </Button>
            </div>
          ) : null}
        </div>

        {formSuccess ? (
          <p
            className="rounded-lg bg-accent-soft px-3 py-2 text-sm text-accent-fg ring-1 ring-accent/30"
            role="status"
          >
            {formSuccess}
          </p>
        ) : null}

        {listError ? (
          <p
            className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-fg ring-1 ring-danger-fg/25"
            role="alert"
          >
            {listError}
          </p>
        ) : null}

        {showForm && canCreate ? (
          <form
            id="create-instance-form"
            onSubmit={(event) => void handleCreate(event)}
            className="grid gap-4 rounded-2xl bg-surface/80 p-5 ring-1 ring-border sm:grid-cols-2"
            aria-label={t("servers.createFormAria")}
          >
            <Field
              label={t("servers.formName")}
              htmlFor="instance-name"
              className="sm:col-span-2"
            >
              <Input
                id="instance-name"
                required
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, name: event.target.value }))
                }
                placeholder={t("servers.formNamePlaceholder")}
              />
            </Field>

            <Field label={t("common.software")} htmlFor="instance-software">
              <Select
                id="instance-software"
                value={form.software}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    software: event.target.value as InstanceSoftware,
                    version: "LATEST"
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
              software={form.software}
              value={form.version}
              onChange={(version) =>
                setForm((current) => ({ ...current, version }))
              }
            />

            <Field
              label={t("common.memory")}
              htmlFor="instance-memory"
              hint={t("servers.formMemoryHint")}
            >
              <Input
                id="instance-memory"
                required
                value={form.memory}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    memory: event.target.value
                  }))
                }
              />
            </Field>

            <Field label={t("common.port")} htmlFor="instance-port">
              <Input
                id="instance-port"
                type="number"
                min={1}
                max={65535}
                required
                value={form.mcPort}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    mcPort: Number(event.target.value)
                  }))
                }
              />
            </Field>

            {formError ? (
              <p
                className="sm:col-span-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-fg ring-1 ring-danger-fg/25"
                role="alert"
              >
                {formError}
              </p>
            ) : null}

            <div className="sm:col-span-2">
              <Button type="submit" disabled={isCreating}>
                {isCreating
                  ? t("servers.creating")
                  : t("servers.createInstance")}
              </Button>
            </div>
          </form>
        ) : null}

        <section aria-label={t("servers.listAria")} className="space-y-3">
          {isLoadingList ? (
            <p className="rounded-xl bg-surface/70 px-4 py-6 text-muted ring-1 ring-border">
              {t("servers.loading")}
            </p>
          ) : null}

          {!isLoadingList && instances.length === 0 ? (
            <div className="rounded-2xl bg-surface/70 px-5 py-10 text-center ring-1 ring-border">
              <p className="font-[family-name:var(--font-display)] text-xl text-foreground">
                {t("servers.emptyTitle")}
              </p>
              <p className="mt-2 text-sm text-muted">
                {canCreate
                  ? t("servers.emptyCanCreate")
                  : t("servers.emptyNoPermission")}
              </p>
            </div>
          ) : null}

          <ul className="space-y-3">
            {instances.map((instance) => {
              const canStart = canStartInstance(me, instance.id)
              const canStop = canStopInstance(me, instance.id)
              const canDelete = canDeleteInstance(me, instance.id)
              const isBusy = busyId === instance.id || isDeleting
              const isRunningLike =
                instance.status === "running" || instance.status === "starting"
              const isStoppedLike =
                instance.status === "stopped" ||
                instance.status === "stopping" ||
                instance.status === "error" ||
                instance.status === "unknown"

              return (
                <li
                  key={instance.id}
                  className="flex flex-col gap-4 rounded-2xl bg-surface/85 p-4 ring-1 ring-border sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-foreground">
                        <Link
                          href={`/servers/${instance.id}`}
                          className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                        >
                          {instance.name}
                        </Link>
                      </h2>
                      <StatusBadge status={instance.status} />
                    </div>
                    <p className="text-sm text-muted">
                      {INSTANCE_SOFTWARE_LABELS[instance.software] ??
                        instance.software}{" "}
                      · {instance.version} · {instance.memory} ·{" "}
                      {t("servers.metaPort", { port: instance.mcPort })}
                    </p>
                    <Link
                      href={`/servers/${instance.id}`}
                      className="inline-block text-sm font-medium text-accent-fg hover:underline"
                    >
                      {t("servers.openDetail")}
                    </Link>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canStart && isStoppedLike ? (
                      <Button
                        size="sm"
                        onClick={() => void handleStart(instance)}
                        disabled={isBusy}
                        aria-label={t("servers.startAria", {
                          name: instance.name
                        })}
                      >
                        <Play className="size-3.5" aria-hidden />
                        {isBusy ? "…" : t("servers.start")}
                      </Button>
                    ) : null}

                    {canStop && isRunningLike ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleStop(instance)}
                        disabled={isBusy}
                        aria-label={t("servers.stopAria", {
                          name: instance.name
                        })}
                      >
                        <Square className="size-3.5" aria-hidden />
                        {isBusy ? "…" : t("servers.stop")}
                      </Button>
                    ) : null}

                    {canDelete ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setWipeData(false)
                          setDeleteTarget(instance)
                        }}
                        disabled={isBusy}
                        aria-label={t("servers.deleteAria", {
                          name: instance.name
                        })}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                        {t("common.delete")}
                      </Button>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>

        {deleteTarget ? (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-instance-title"
          >
            <div className="w-full max-w-md space-y-4 rounded-2xl bg-surface p-5 shadow-lg ring-1 ring-border">
              <h2
                id="delete-instance-title"
                className="font-[family-name:var(--font-display)] text-xl text-foreground"
              >
                {t("servers.deleteTitle", { name: deleteTarget.name })}
              </h2>
              <p className="text-sm text-muted">{t("servers.deleteBody")}</p>
              <label className="flex items-start gap-3 text-sm text-foreground">
                <input
                  type="checkbox"
                  className="mt-1 size-4 rounded border-border"
                  checked={wipeData}
                  onChange={(event) => setWipeData(event.target.checked)}
                />
                <span>{t("servers.deleteWipe")}</span>
              </label>
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setDeleteTarget(null)
                    setWipeData(false)
                  }}
                  disabled={isDeleting}
                >
                  {t("common.cancel")}
                </Button>
                <Button
                  variant="danger"
                  onClick={() => void handleDelete()}
                  disabled={isDeleting}
                  aria-label={t("servers.confirmDeleteAria", {
                    name: deleteTarget.name
                  })}
                >
                  {isDeleting ? t("common.deleting") : t("common.delete")}
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </AppShell>
  )
}
