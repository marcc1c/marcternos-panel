"use client"

import { FormEvent, useCallback, useEffect, useState } from "react"
import { AppShell } from "@/components/app-shell"
import { Button } from "@/components/ui/button"
import { Field, Input } from "@/components/ui/field"
import { ApiError, apiFetch } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { canManageSettings, canViewSettings } from "@/lib/permissions"
import type { PanelSettings } from "@/lib/types"

export default function SettingsPage() {
  const { me, isLoading } = useAuth()
  const canView = canViewSettings(me)
  const canManage = canManageSettings(me)
  const [settings, setSettings] = useState<PanelSettings | null>(null)
  const [memory, setMemory] = useState("2G")
  const [port, setPort] = useState("25565")
  const [image, setImage] = useState("itzg/minecraft-server:latest")
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!canView) {
      return
    }
    setBusy(true)
    setError(null)
    try {
      const data = await apiFetch<PanelSettings>("/api/settings")
      setSettings(data)
      setMemory(data.defaultMemory)
      setPort(String(data.defaultMcPort))
      setImage(data.mcImage)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return
      }
      setError(err instanceof Error ? err.message : "No se pudieron cargar ajustes")
    } finally {
      setBusy(false)
    }
  }, [canView])

  useEffect(() => {
    if (!isLoading && me && canView) {
      void load()
    }
  }, [isLoading, me, canView, load])

  const handleSave = async (event: FormEvent) => {
    event.preventDefault()
    if (!canManage) {
      return
    }
    setBusy(true)
    setError(null)
    setSuccess(null)
    try {
      const saved = await apiFetch<PanelSettings>("/api/settings", {
        method: "PUT",
        body: {
          defaultMemory: memory.trim(),
          defaultMcPort: Number(port),
          mcImage: image.trim()
        }
      })
      setSettings(saved)
      setSuccess("Ajustes guardados (sin secretos; BASE_URL solo en .env)")
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar")
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppShell
      title="Ajustes"
      description="Defaults globales del panel. Los secretos solo viven en el entorno."
    >
      {!canView ? (
        <p className="rounded-xl bg-white/70 px-4 py-6 text-stone-600 ring-1 ring-stone-200">
          Necesitas permiso settings.view.
        </p>
      ) : (
        <form
          onSubmit={(event) => void handleSave(event)}
          className="max-w-xl space-y-4 rounded-2xl bg-white/85 p-5 ring-1 ring-stone-200"
        >
          {error ? (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">
              {error}
            </p>
          ) : null}
          {success ? (
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900" role="status">
              {success}
            </p>
          ) : null}

          <Field
            label="BASE_URL (solo lectura)"
            htmlFor="base-url"
            hint="Cámbialo en .env / compose y reinicia. No se guarda en la base."
          >
            <Input
              id="base-url"
              value={settings?.baseUrl ?? ""}
              readOnly
              disabled
            />
          </Field>

          <Field
            label="Memoria por defecto"
            htmlFor="default-memory"
            hint={settings ? `Origen: ${settings.source.defaultMemory}` : undefined}
          >
            <Input
              id="default-memory"
              value={memory}
              onChange={(event) => setMemory(event.target.value)}
              readOnly={!canManage}
            />
          </Field>

          <Field
            label="Puerto MC por defecto"
            htmlFor="default-port"
            hint={settings ? `Origen: ${settings.source.defaultMcPort}` : undefined}
          >
            <Input
              id="default-port"
              type="number"
              min={1}
              max={65535}
              value={port}
              onChange={(event) => setPort(event.target.value)}
              readOnly={!canManage}
            />
          </Field>

          <Field
            label="Imagen Docker MC"
            htmlFor="mc-image"
            hint={settings ? `Origen: ${settings.source.mcImage}` : undefined}
          >
            <Input
              id="mc-image"
              value={image}
              onChange={(event) => setImage(event.target.value)}
              readOnly={!canManage}
            />
          </Field>

          {canManage ? (
            <Button type="submit" disabled={busy}>
              Guardar ajustes
            </Button>
          ) : (
            <p className="text-sm text-stone-500">Solo lectura (settings.manage requerido).</p>
          )}
        </form>
      )}
    </AppShell>
  )
}
