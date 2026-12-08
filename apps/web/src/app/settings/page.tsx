"use client"

import { FormEvent, useCallback, useEffect, useState } from "react"
import { AppShell } from "@/components/app-shell"
import { Button } from "@/components/ui/button"
import { Field, Input } from "@/components/ui/field"
import { LanguageSwitcher } from "@/i18n/language-switcher"
import { useI18n } from "@/i18n/locale-provider"
import { ThemeSwitcher } from "@/theme/theme-switcher"
import { ApiError, apiFetch } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { canManageSettings, canViewSettings } from "@/lib/permissions"
import type { PanelSettings } from "@/lib/types"

export default function SettingsPage() {
  const { me, isLoading } = useAuth()
  const { t } = useI18n()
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
      setError(err instanceof Error ? err.message : t("settings.loadError"))
    } finally {
      setBusy(false)
    }
  }, [canView, t])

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
      setSuccess(t("settings.saved"))
    } catch (err) {
      setError(err instanceof Error ? err.message : t("settings.saveError"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppShell
      title={t("settings.title")}
      description={t("settings.description")}
    >
      <div className="space-y-6">
        <section
          className="max-w-xl space-y-4 rounded-2xl bg-surface/85 p-5 ring-1 ring-border"
          aria-label={t("settings.appearanceAria")}
        >
          <div>
            <h2 className="text-base font-semibold text-foreground">
              {t("settings.appearance")}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {t("settings.appearanceHint")}
            </p>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-foreground">
                {t("theme.label")}
              </p>
              <ThemeSwitcher />
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-foreground">
                {t("language.label")}
              </p>
              <LanguageSwitcher />
            </div>
          </div>
        </section>

        {!canView ? (
          <p className="rounded-xl bg-surface/70 px-4 py-6 text-muted ring-1 ring-border">
            {t("settings.denied")}
          </p>
        ) : (
          <form
            onSubmit={(event) => void handleSave(event)}
            className="max-w-xl space-y-4 rounded-2xl bg-surface/85 p-5 ring-1 ring-border"
          >
            <div>
              <h2 className="text-base font-semibold text-foreground">
                {t("settings.panelDefaults")}
              </h2>
              <p className="mt-1 text-sm text-muted">
                {t("settings.panelDefaultsHint")}
              </p>
            </div>

            {error ? (
              <p
                className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-fg"
                role="alert"
              >
                {error}
              </p>
            ) : null}
            {success ? (
              <p
                className="rounded-lg bg-accent-soft px-3 py-2 text-sm text-accent-fg"
                role="status"
              >
                {success}
              </p>
            ) : null}

            <Field
              label={t("settings.baseUrl")}
              htmlFor="base-url"
              hint={t("settings.baseUrlHint")}
            >
              <Input
                id="base-url"
                value={settings?.baseUrl ?? ""}
                readOnly
                disabled
              />
            </Field>

            <Field
              label={t("settings.defaultMemory")}
              htmlFor="default-memory"
              hint={
                settings
                  ? t("settings.source", {
                      source: settings.source.defaultMemory
                    })
                  : undefined
              }
            >
              <Input
                id="default-memory"
                value={memory}
                onChange={(event) => setMemory(event.target.value)}
                readOnly={!canManage}
              />
            </Field>

            <Field
              label={t("settings.defaultPort")}
              htmlFor="default-port"
              hint={
                settings
                  ? t("settings.source", {
                      source: settings.source.defaultMcPort
                    })
                  : undefined
              }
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
              label={t("settings.mcImage")}
              htmlFor="mc-image"
              hint={
                settings
                  ? t("settings.source", { source: settings.source.mcImage })
                  : undefined
              }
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
                {t("settings.save")}
              </Button>
            ) : (
              <p className="text-sm text-muted">{t("settings.readOnly")}</p>
            )}
          </form>
        )}
      </div>
    </AppShell>
  )
}
