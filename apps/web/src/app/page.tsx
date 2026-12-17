"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { Play, Plus, Square, Trash2 } from "lucide-react"
import { AppShell } from "@/components/app-shell"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/i18n/locale-provider"
import { ApiError, apiFetch } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import {
  canCreateInstances,
  canDeleteInstance,
  canStartInstance,
  canStopInstance
} from "@/lib/permissions"
import type { Instance, InstancesResponse } from "@/lib/types"

/** Match instance detail status poll — keeps home cards in sync across clients. */
const HOME_POLL_MS = 15000

export default function ServersPage() {
  const { me, isLoading } = useAuth()
  const { t } = useI18n()
  const [instances, setInstances] = useState<Instance[]>([])
  const [listError, setListError] = useState<string | null>(null)
  const [formSuccess, setFormSuccess] = useState<string | null>(null)
  const [isLoadingList, setIsLoadingList] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Instance | null>(null)
  const [wipeData, setWipeData] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  const canCreate = canCreateInstances(me)

  const loadInstances = useCallback(async (options?: { silent?: boolean }) => {
    const silent = Boolean(options?.silent)
    if (!silent) {
      setIsLoadingList(true)
      setListError(null)
    }

    try {
      const data = await apiFetch<InstancesResponse>("/api/instances")
      setInstances(data.instances ?? [])
      if (silent) {
        setListError(null)
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return
      }

      if (!silent) {
        setListError(
          err instanceof Error ? err.message : t("servers.loadError")
        )
      }
    } finally {
      if (!silent) {
        setIsLoadingList(false)
      }
    }
  }, [t])

  useEffect(() => {
    if (!isLoading && me) {
      void loadInstances()
    }
  }, [isLoading, me, loadInstances])

  useEffect(() => {
    if (isLoading || !me) {
      return
    }

    const timer = window.setInterval(() => {
      void loadInstances({ silent: true })
    }, HOME_POLL_MS)

    return () => window.clearInterval(timer)
  }, [isLoading, me, loadInstances])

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
            <Link
              href="/servers/new"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-3.5 py-2 text-sm font-medium text-white transition hover:bg-accent-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <Plus className="size-4" aria-hidden />
              {t("servers.createWizard")}
            </Link>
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
              {canCreate ? (
                <Link
                  href="/servers/new"
                  className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-3.5 py-2 text-sm font-medium text-white transition hover:bg-accent-deep"
                >
                  <Plus className="size-4" aria-hidden />
                  {t("servers.createWizard")}
                </Link>
              ) : null}
            </div>
          ) : null}

          {!isLoadingList
            ? instances.map((instance) => {
                const canStart = canStartInstance(me, instance.id)
                const canStop = canStopInstance(me, instance.id)
                const canDelete = canDeleteInstance(me, instance.id)
                const isBusy = busyId === instance.id
                const isRunning =
                  instance.status === "running" || instance.status === "starting"
                const isStopped =
                  instance.status === "stopped" ||
                  instance.status === "stopping" ||
                  instance.status === "error" ||
                  instance.status === "unknown"

                return (
                  <article
                    key={instance.id}
                    className="flex flex-col gap-3 rounded-2xl bg-surface/80 p-4 ring-1 ring-border transition hover:ring-accent/40 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <Link
                      href={`/servers/${instance.id}`}
                      className="min-w-0 flex-1 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                      aria-label={t("servers.openDetailAria", {
                        name: instance.name
                      })}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-[family-name:var(--font-display)] text-lg text-foreground">
                          {instance.name}
                        </h2>
                        <StatusBadge status={instance.status} />
                      </div>
                      <p className="mt-1 text-sm text-muted">
                        {instance.software} · {instance.version} · :{instance.mcPort}
                      </p>
                    </Link>

                    <div className="flex flex-wrap items-center gap-2">
                      {canStart ? (
                        <Button
                          size="sm"
                          disabled={isBusy || isRunning}
                          onClick={() => void handleStart(instance)}
                          aria-label={t("servers.startAria", {
                            name: instance.name
                          })}
                        >
                          <Play className="size-4" aria-hidden />
                          {t("common.start")}
                        </Button>
                      ) : null}
                      {canStop ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isBusy || isStopped}
                          onClick={() => void handleStop(instance)}
                          aria-label={t("servers.stopAria", {
                            name: instance.name
                          })}
                        >
                          <Square className="size-4" aria-hidden />
                          {t("common.stop")}
                        </Button>
                      ) : null}
                      {canDelete ? (
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={isBusy}
                          onClick={() => {
                            setWipeData(false)
                            setDeleteTarget(instance)
                          }}
                          aria-label={t("servers.deleteAria", {
                            name: instance.name
                          })}
                        >
                          <Trash2 className="size-4" aria-hidden />
                          {t("common.delete")}
                        </Button>
                      ) : null}
                    </div>
                  </article>
                )
              })
            : null}
        </section>
      </div>

      {deleteTarget ? (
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
              {t("servers.deleteTitle", { name: deleteTarget.name })}
            </h2>
            <p className="mt-2 text-sm text-muted">
              {t("servers.deleteBody")}
            </p>
            <label className="mt-4 flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                className="size-4 accent-[var(--accent)]"
                checked={wipeData}
                onChange={(event) => setWipeData(event.target.checked)}
              />
              {t("servers.deleteWipe")}
            </label>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button
                variant="secondary"
                disabled={isDeleting}
                onClick={() => {
                  setDeleteTarget(null)
                  setWipeData(false)
                }}
              >
                {t("common.cancel")}
              </Button>
              <Button
                variant="danger"
                disabled={isDeleting}
                onClick={() => void handleDelete()}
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
    </AppShell>
  )
}
