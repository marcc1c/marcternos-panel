"use client"

import { FormEvent, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Dices, Sparkles } from "lucide-react"
import { AppShell } from "@/components/app-shell"
import { VersionSelect } from "@/components/version-select"
import { Button } from "@/components/ui/button"
import { Field, Input, Select } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { ApiError, apiFetch } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { canCreateInstances } from "@/lib/permissions"
import {
  INSTANCE_SOFTWARE_LABELS,
  INSTANCE_SOFTWARE_OPTIONS,
  type Instance,
  type InstanceSoftware
} from "@/lib/types"
import { cn } from "@/lib/utils"

type LevelType = "default" | "flat" | "large_biomes" | "amplified"

interface WizardForm {
  name: string
  software: InstanceSoftware
  version: string
  memory: string
  mcPort: number
  levelName: string
  levelSeed: string
  levelType: LevelType
  generateStructures: boolean
  bonusChest: boolean
  maxWorldSize: string
  startAfter: boolean
}

const SOFTWARE_BLURBS: Record<InstanceSoftware, { es: string; en: string }> = {
  VANILLA: { es: "Original de Mojang", en: "Official Mojang" },
  PAPER: { es: "Plugins y rendimiento", en: "Plugins & performance" },
  PURPUR: { es: "Paper + extras", en: "Paper + extras" },
  FABRIC: { es: "Mods ligeros", en: "Lightweight mods" },
  FORGE: { es: "Mods clásicos", en: "Classic mods" },
  QUILT: { es: "Fork de Fabric", en: "Fabric fork" },
  SPIGOT: { es: "Plugins clásicos", en: "Classic plugins" }
}

const LEVEL_TYPE_LABEL_KEYS: Record<
  LevelType,
  | "createWorld.levelTypeDefault"
  | "createWorld.levelTypeFlat"
  | "createWorld.levelTypeLargeBiomes"
  | "createWorld.levelTypeAmplified"
> = {
  default: "createWorld.levelTypeDefault",
  flat: "createWorld.levelTypeFlat",
  large_biomes: "createWorld.levelTypeLargeBiomes",
  amplified: "createWorld.levelTypeAmplified"
}

const LEVEL_TYPES: LevelType[] = [
  "default",
  "flat",
  "large_biomes",
  "amplified"
]

const EMPTY: WizardForm = {
  name: "",
  software: "PAPER",
  version: "LATEST",
  memory: "2G",
  mcPort: 25565,
  levelName: "world",
  levelSeed: "",
  levelType: "default",
  generateStructures: true,
  bonusChest: false,
  maxWorldSize: "",
  startAfter: false
}

function randomSeed(): string {
  const value = Math.floor(Math.random() * 19_999_999_999) - 9_999_999_999
  return String(value)
}

function isValidLevelName(value: string): boolean {
  return /^[a-zA-Z0-9_\- ]+$/.test(value.trim())
}

export default function CreateWorldPage() {
  const router = useRouter()
  const { me, isLoading } = useAuth()
  const { t, locale } = useI18n()
  const canCreate = canCreateInstances(me)

  const [form, setForm] = useState<WizardForm>(EMPTY)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [stepNote, setStepNote] = useState<string | null>(null)

  const softwareCards = useMemo(
    () =>
      INSTANCE_SOFTWARE_OPTIONS.map((software) => ({
        software,
        label: INSTANCE_SOFTWARE_LABELS[software],
        blurb: SOFTWARE_BLURBS[software][locale === "en" ? "en" : "es"]
      })),
    [locale]
  )

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setStepNote(null)

    const name = form.name.trim()
    const levelName = form.levelName.trim() || "world"

    if (!name) {
      setError(t("createWorld.nameRequired"))
      return
    }

    if (!isValidLevelName(levelName)) {
      setError(t("createWorld.levelNameInvalid"))
      return
    }

    setBusy(true)
    try {
      setStepNote(t("createWorld.stepCreate"))
      const created = await apiFetch<Instance>("/api/instances", {
        method: "POST",
        body: {
          name,
          software: form.software,
          version: form.version.trim() || "LATEST",
          memory: form.memory.trim() || "2G",
          mcPort: Number(form.mcPort),
          start: false
        }
      })

      const properties: Record<string, string> = {
        "level-name": levelName,
        "level-type": form.levelType,
        "generate-structures": form.generateStructures ? "true" : "false",
        "generate-bonus-chest": form.bonusChest ? "true" : "false"
      }

      if (form.levelSeed.trim()) {
        properties["level-seed"] = form.levelSeed.trim()
      }

      if (form.maxWorldSize.trim()) {
        properties["max-world-size"] = form.maxWorldSize.trim()
      }

      setStepNote(t("createWorld.stepProperties"))
      await apiFetch(`/api/instances/${created.id}/properties`, {
        method: "PUT",
        body: { properties }
      })

      if (form.startAfter) {
        setStepNote(t("createWorld.stepStart"))
        await apiFetch(`/api/instances/${created.id}/start`, {
          method: "POST",
          body: {}
        })
      }

      router.push(`/servers/${created.id}`)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return
      }
      setError(
        err instanceof Error ? err.message : t("createWorld.createError")
      )
    } finally {
      setBusy(false)
      setStepNote(null)
    }
  }

  return (
    <AppShell
      title={t("createWorld.title")}
      description={t("createWorld.description")}
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-accent-fg hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t("createWorld.back")}
        </Link>

        {!isLoading && !canCreate ? (
          <p className="glass-card rounded-2xl px-4 py-6 text-muted" role="alert">
            {t("createWorld.denied")}
          </p>
        ) : (
          <form
            onSubmit={(event) => void handleSubmit(event)}
            className="space-y-6"
            aria-label={t("createWorld.formAria")}
          >
            {error ? (
              <p
                className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-fg ring-1 ring-danger-fg/25"
                role="alert"
              >
                {error}
              </p>
            ) : null}

            {stepNote ? (
              <p
                className="rounded-lg bg-accent-soft px-3 py-2 text-sm text-accent-fg ring-1 ring-accent/30"
                role="status"
              >
                {stepNote}
              </p>
            ) : null}

            <section className="glass-card space-y-4 rounded-2xl p-5">
              <h2 className="font-[family-name:var(--font-display)] text-lg text-foreground">
                {t("createWorld.sectionSoftware")}
              </h2>

              <Field label={t("createWorld.instanceName")} htmlFor="cw-name">
                <Input
                  id="cw-name"
                  required
                  value={form.name}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      name: event.target.value
                    }))
                  }
                  placeholder={t("createWorld.instanceNamePlaceholder")}
                  disabled={busy}
                />
              </Field>

              <div
                className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
                role="radiogroup"
                aria-label={t("createWorld.softwareAria")}
              >
                {softwareCards.map((card) => {
                  const selected = form.software === card.software
                  return (
                    <button
                      key={card.software}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={busy}
                      onClick={() =>
                        setForm((current) => ({
                          ...current,
                          software: card.software,
                          version: "LATEST"
                        }))
                      }
                      className={cn(
                        "rounded-2xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
                        selected
                          ? "border-accent bg-accent-soft"
                          : "border-border bg-surface/60 hover:border-accent/40 hover:bg-surface-muted"
                      )}
                    >
                      <span className="block text-sm font-semibold text-foreground">
                        {card.label}
                      </span>
                      <span className="mt-1 block text-xs text-muted">
                        {card.blurb}
                      </span>
                    </button>
                  )
                })}
              </div>

              <VersionSelect
                software={form.software}
                value={form.version}
                onChange={(version) =>
                  setForm((current) => ({ ...current, version }))
                }
                disabled={busy}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label={t("common.memory")}
                  htmlFor="cw-memory"
                  hint={t("servers.formMemoryHint")}
                >
                  <Input
                    id="cw-memory"
                    required
                    value={form.memory}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        memory: event.target.value
                      }))
                    }
                    disabled={busy}
                  />
                </Field>
                <Field label={t("common.port")} htmlFor="cw-port">
                  <Input
                    id="cw-port"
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
                    disabled={busy}
                  />
                </Field>
              </div>
            </section>

            <section className="glass-card space-y-4 rounded-2xl p-5">
              <h2 className="font-[family-name:var(--font-display)] text-lg text-foreground">
                {t("createWorld.sectionWorld")}
              </h2>

              <Field
                label={t("createWorld.levelName")}
                htmlFor="cw-level-name"
                hint={t("createWorld.levelNameHint")}
              >
                <Input
                  id="cw-level-name"
                  value={form.levelName}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      levelName: event.target.value
                    }))
                  }
                  placeholder="world"
                  disabled={busy}
                />
              </Field>

              <Field
                label={t("createWorld.seed")}
                htmlFor="cw-seed"
                hint={t("createWorld.seedHint")}
              >
                <div className="flex gap-2">
                  <Input
                    id="cw-seed"
                    value={form.levelSeed}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        levelSeed: event.target.value
                      }))
                    }
                    placeholder={t("createWorld.seedPlaceholder")}
                    disabled={busy}
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      setForm((current) => ({
                        ...current,
                        levelSeed: randomSeed()
                      }))
                    }
                    aria-label={t("createWorld.randomSeedAria")}
                  >
                    <Dices className="size-4" aria-hidden />
                    {t("createWorld.randomSeed")}
                  </Button>
                </div>
              </Field>

              <Field label={t("createWorld.levelType")} htmlFor="cw-level-type">
                <Select
                  id="cw-level-type"
                  value={form.levelType}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      levelType: event.target.value as LevelType
                    }))
                  }
                  disabled={busy}
                >
                  {LEVEL_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(LEVEL_TYPE_LABEL_KEYS[type])}
                    </option>
                  ))}
                </Select>
              </Field>

              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-border bg-surface/50 px-4 py-3">
                <span>
                  <span className="block text-sm font-medium text-foreground">
                    {t("createWorld.structures")}
                  </span>
                  <span className="block text-xs text-muted">
                    {t("createWorld.structuresHint")}
                  </span>
                </span>
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--accent)]"
                  checked={form.generateStructures}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      generateStructures: event.target.checked
                    }))
                  }
                  disabled={busy}
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-border bg-surface/50 px-4 py-3">
                <span>
                  <span className="block text-sm font-medium text-foreground">
                    {t("createWorld.bonusChest")}
                  </span>
                  <span className="block text-xs text-muted">
                    {t("createWorld.bonusChestHint")}
                  </span>
                </span>
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--accent)]"
                  checked={form.bonusChest}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      bonusChest: event.target.checked
                    }))
                  }
                  disabled={busy}
                />
              </label>

              <Field
                label={t("createWorld.maxWorldSize")}
                htmlFor="cw-max-size"
                hint={t("createWorld.maxWorldSizeHint")}
              >
                <Input
                  id="cw-max-size"
                  type="number"
                  min={1}
                  value={form.maxWorldSize}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      maxWorldSize: event.target.value
                    }))
                  }
                  placeholder="29999984"
                  disabled={busy}
                />
              </Field>

              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-border bg-surface/50 px-4 py-3">
                <span>
                  <span className="block text-sm font-medium text-foreground">
                    {t("createWorld.startAfter")}
                  </span>
                  <span className="block text-xs text-muted">
                    {t("createWorld.startAfterHint")}
                  </span>
                </span>
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--accent)]"
                  checked={form.startAfter}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      startAfter: event.target.checked
                    }))
                  }
                  disabled={busy}
                />
              </label>

              <p className="rounded-xl border border-dashed border-accent/40 bg-accent-soft/50 px-3 py-3 text-sm text-muted">
                {t("createWorld.modsHint")}
              </p>
            </section>

            <div className="flex flex-wrap justify-end gap-3">
              <Button type="submit" disabled={busy || !canCreate}>
                <Sparkles className="size-4" aria-hidden />
                {busy ? t("createWorld.creating") : t("createWorld.submit")}
              </Button>
            </div>
          </form>
        )}
      </div>
    </AppShell>
  )
}
