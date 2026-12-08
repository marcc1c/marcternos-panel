"use client"

import { FormEvent, useEffect, useState } from "react"
import { useInstance } from "@/components/instance-provider"
import { VersionSelect } from "@/components/version-select"
import { Button } from "@/components/ui/button"
import { Field, Input, Select } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { apiFetch } from "@/lib/api"
import {
  INSTANCE_SOFTWARE_LABELS,
  INSTANCE_SOFTWARE_OPTIONS,
  type Instance,
  type InstanceSoftware
} from "@/lib/types"

export default function InstanceSettingsPage() {
  const { t } = useI18n()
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
    version: "LATEST",
    memory: "2G",
    mcPort: 25565,
    jvmArgs: ""
  })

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
  )
}
