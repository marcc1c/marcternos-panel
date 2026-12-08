"use client"

import { FormEvent, useCallback, useEffect, useState } from "react"
import { Play, Plus, Square } from "lucide-react"
import { AppShell } from "@/components/app-shell"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { Field, Input, Select } from "@/components/ui/field"
import { ApiError, apiFetch } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import {
  canCreateInstances,
  canStartInstance,
  canStopInstance
} from "@/lib/permissions"
import {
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
  const [instances, setInstances] = useState<Instance[]>([])
  const [listError, setListError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [formSuccess, setFormSuccess] = useState<string | null>(null)
  const [isLoadingList, setIsLoadingList] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<CreateInstanceBody>(EMPTY_FORM)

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
        err instanceof Error
          ? err.message
          : "No se pudieron cargar los servidores"
      )
    } finally {
      setIsLoadingList(false)
    }
  }, [])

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
      setFormSuccess(`Servidor «${created.name}» creado`)
      await loadInstances()
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "No se pudo crear el servidor"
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
        err instanceof Error ? err.message : "No se pudo arrancar el servidor"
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
        err instanceof Error ? err.message : "No se pudo parar el servidor"
      )
    } finally {
      setBusyId(null)
    }
  }

  return (
    <AppShell
      title="Servidores"
      description="Lista tus mundos, créalos y arranca o para según tus permisos."
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-stone-600">
            {instances.length === 0
              ? "Todavía no hay instancias"
              : `${instances.length} instancia${instances.length === 1 ? "" : "s"}`}
          </p>

          {canCreate ? (
            <Button
              variant={showForm ? "secondary" : "primary"}
              onClick={() => setShowForm((value) => !value)}
              aria-expanded={showForm}
              aria-controls="create-instance-form"
            >
              <Plus className="size-4" aria-hidden />
              {showForm ? "Cerrar formulario" : "Crear servidor"}
            </Button>
          ) : null}
        </div>

        {formSuccess ? (
          <p
            className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900 ring-1 ring-emerald-200"
            role="status"
          >
            {formSuccess}
          </p>
        ) : null}

        {listError ? (
          <p
            className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200"
            role="alert"
          >
            {listError}
          </p>
        ) : null}

        {showForm && canCreate ? (
          <form
            id="create-instance-form"
            onSubmit={(event) => void handleCreate(event)}
            className="grid gap-4 rounded-2xl bg-white/80 p-5 ring-1 ring-stone-200 sm:grid-cols-2"
            aria-label="Crear servidor"
          >
            <Field label="Nombre" htmlFor="instance-name" className="sm:col-span-2">
              <Input
                id="instance-name"
                required
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, name: event.target.value }))
                }
                placeholder="Survival en casa"
              />
            </Field>

            <Field label="Software" htmlFor="instance-software">
              <Select
                id="instance-software"
                value={form.software}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    software: event.target.value as InstanceSoftware
                  }))
                }
              >
                {INSTANCE_SOFTWARE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Versión" htmlFor="instance-version" hint="LATEST o 1.21.4">
              <Input
                id="instance-version"
                required
                value={form.version}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    version: event.target.value
                  }))
                }
              />
            </Field>

            <Field label="Memoria" htmlFor="instance-memory" hint="Ej. 2G">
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

            <Field label="Puerto" htmlFor="instance-port">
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
                className="sm:col-span-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200"
                role="alert"
              >
                {formError}
              </p>
            ) : null}

            <div className="sm:col-span-2">
              <Button type="submit" disabled={isCreating}>
                {isCreating ? "Creando…" : "Crear instancia"}
              </Button>
            </div>
          </form>
        ) : null}

        <section aria-label="Lista de servidores" className="space-y-3">
          {isLoadingList ? (
            <p className="rounded-xl bg-white/70 px-4 py-6 text-stone-600 ring-1 ring-stone-200">
              Cargando servidores…
            </p>
          ) : null}

          {!isLoadingList && instances.length === 0 ? (
            <div className="rounded-2xl bg-white/70 px-5 py-10 text-center ring-1 ring-stone-200">
              <p className="font-[family-name:var(--font-display)] text-xl text-stone-800">
                Ningún mundo todavía
              </p>
              <p className="mt-2 text-sm text-stone-600">
                {canCreate
                  ? "Crea el primero con el botón de arriba."
                  : "Cuando alguien con permiso cree uno, aparecerá aquí."}
              </p>
            </div>
          ) : null}

          <ul className="space-y-3">
            {instances.map((instance) => {
              const canStart = canStartInstance(me, instance.id)
              const canStop = canStopInstance(me, instance.id)
              const isBusy = busyId === instance.id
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
                  className="flex flex-col gap-4 rounded-2xl bg-white/85 p-4 ring-1 ring-stone-200 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-stone-900">
                        {instance.name}
                      </h2>
                      <StatusBadge status={instance.status} />
                    </div>
                    <p className="text-sm text-stone-600">
                      {instance.software} · {instance.version} · {instance.memory}{" "}
                      · puerto {instance.mcPort}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canStart && isStoppedLike ? (
                      <Button
                        size="sm"
                        onClick={() => void handleStart(instance)}
                        disabled={isBusy}
                        aria-label={`Arrancar ${instance.name}`}
                      >
                        <Play className="size-3.5" aria-hidden />
                        {isBusy ? "…" : "Start"}
                      </Button>
                    ) : null}

                    {canStop && isRunningLike ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleStop(instance)}
                        disabled={isBusy}
                        aria-label={`Parar ${instance.name}`}
                      >
                        <Square className="size-3.5" aria-hidden />
                        {isBusy ? "…" : "Stop"}
                      </Button>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      </div>
    </AppShell>
  )
}
