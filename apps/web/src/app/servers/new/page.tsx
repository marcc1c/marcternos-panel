"use client"

import { FormEvent, useEffect, useMemo, useState } from "react"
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
  type InstancesResponse,
  type InstanceSoftware
} from "@/lib/types"
import { cn } from "@/lib/utils"

type LevelType = "default" | "flat" | "large_biomes" | "amplified"
type GameMode = "survival" | "creative" | "adventure" | "spectator"
type Difficulty = "peaceful" | "easy" | "normal" | "hard"

interface WizardForm {
  name: string
  software: InstanceSoftware
  version: string
  memory: string
  mcPort: number
  levelSeed: string
  levelType: LevelType
  gamemode: GameMode
  difficulty: Difficulty
  hardcore: boolean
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

const LEVEL_TYPE_HINT_KEYS: Record<
  LevelType,
  | "createWorld.levelTypeDefaultHint"
  | "createWorld.levelTypeFlatHint"
  | "createWorld.levelTypeLargeBiomesHint"
  | "createWorld.levelTypeAmplifiedHint"
> = {
  default: "createWorld.levelTypeDefaultHint",
  flat: "createWorld.levelTypeFlatHint",
  large_biomes: "createWorld.levelTypeLargeBiomesHint",
  amplified: "createWorld.levelTypeAmplifiedHint"
}

const LEVEL_TYPES: LevelType[] = [
  "default",
  "flat",
  "large_biomes",
  "amplified"
]

const GAME_MODES: GameMode[] = [
  "survival",
  "creative",
  "adventure",
  "spectator"
]

const DIFFICULTIES: Difficulty[] = ["peaceful", "easy", "normal", "hard"]

const GAME_MODE_LABEL_KEYS: Record<
  GameMode,
  | "createWorld.gamemodeSurvival"
  | "createWorld.gamemodeCreative"
  | "createWorld.gamemodeAdventure"
  | "createWorld.gamemodeSpectator"
> = {
  survival: "createWorld.gamemodeSurvival",
  creative: "createWorld.gamemodeCreative",
  adventure: "createWorld.gamemodeAdventure",
  spectator: "createWorld.gamemodeSpectator"
}

const DIFFICULTY_LABEL_KEYS: Record<
  Difficulty,
  | "createWorld.difficultyPeaceful"
  | "createWorld.difficultyEasy"
  | "createWorld.difficultyNormal"
  | "createWorld.difficultyHard"
> = {
  peaceful: "createWorld.difficultyPeaceful",
  easy: "createWorld.difficultyEasy",
  normal: "createWorld.difficultyNormal",
  hard: "createWorld.difficultyHard"
}

const MEMORY_PRESETS = ["1G", "2G", "3G", "4G"] as const

const EMPTY: WizardForm = {
  name: "",
  software: "PAPER",
  version: "",
  memory: "2G",
  mcPort: 25565,
  levelSeed: "",
  levelType: "default",
  gamemode: "survival",
  difficulty: "normal",
  hardcore: false,
  generateStructures: true,
  bonusChest: false,
  maxWorldSize: "",
  startAfter: true
}

function randomSeed(): string {
  const value = Math.floor(Math.random() * 19_999_999_999) - 9_999_999_999
  return String(value)
}

function isValidLevelName(value: string): boolean {
  return /^[a-zA-Z0-9_\- ]+$/.test(value.trim())
}

function isValidMemory(value: string): boolean {
  return /^\d+[mMgG]$/.test(value.trim())
}

function nextFreePort(usedPorts: number[], start = 25565): number {
  const used = new Set(usedPorts)
  let port = start
  while (used.has(port) && port < 65535) {
    port += 1
  }
  return port
}

export default function CreateWorldPage() {
  const router = useRouter()
  const { me, isLoading } = useAuth()
  const { t, locale } = useI18n()
  const canCreate = canCreateInstances(me)

  const [form, setForm] = useState<WizardForm>(EMPTY)
  const [usedPorts, setUsedPorts] = useState<number[]>([])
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

  useEffect(() => {
    let cancelled = false

    const loadPorts = async () => {
      try {
        const data = await apiFetch<InstancesResponse>("/api/instances")
        if (cancelled) {
          return
        }
        const ports = (data.instances ?? []).map((instance) => instance.mcPort)
        setUsedPorts(ports)
        setForm((current) => ({
          ...current,
          mcPort: nextFreePort(ports)
        }))
      } catch {
        // Keep the default port if the list cannot be loaded.
      }
    }

    void loadPorts()

    return () => {
      cancelled = true
    }
  }, [])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setStepNote(null)

    const name = form.name.trim()
    const levelName = name

    if (!name) {
      setError(t("createWorld.nameRequired"))
      return
    }

    if (!isValidLevelName(levelName)) {
      setError(t("createWorld.levelNameInvalid"))
      return
    }

    if (!form.version.trim()) {
      setError(t("createWorld.versionRequired"))
      return
    }

    if (!isValidMemory(form.memory)) {
      setError(t("createWorld.memoryInvalid"))
      return
    }

    if (!Number.isInteger(form.mcPort) || form.mcPort < 1 || form.mcPort > 65535) {
      setError(t("createWorld.portInvalid"))
      return
    }

    if (usedPorts.includes(form.mcPort)) {
      setError(t("createWorld.portTaken"))
      return
    }

    const gamemode = form.hardcore ? "survival" : form.gamemode
    const difficulty = form.hardcore ? "hard" : form.difficulty

    setBusy(true)
    try {
      setStepNote(t("createWorld.stepCreate"))
      const created = await apiFetch<Instance>("/api/instances", {
        method: "POST",
        body: {
          name,
          software: form.software,
          version: form.version.trim(),
          memory: form.memory.trim().toUpperCase(),
          mcPort: Number(form.mcPort),
          start: false
        }
      })

      const properties: Record<string, string> = {
        "level-name": levelName,
        "level-type": form.levelType,
        "generate-structures": form.generateStructures ? "true" : "false",
        "generate-bonus-chest": form.bonusChest ? "true" : "false",
        "allow-flight": "true",
        gamemode,
        difficulty,
        hardcore: form.hardcore ? "true" : "false"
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

  const summaryName = form.name.trim() || t("createWorld.summaryEmpty")
  const summaryVersion = form.version.trim() || t("createWorld.summaryEmpty")
  const summaryMode = form.hardcore
    ? t("createWorld.hardcore")
    : t(GAME_MODE_LABEL_KEYS[form.gamemode])

  return (
    <AppShell
      title={t("createWorld.title")}
      description={t("createWorld.description")}
    >
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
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
            className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_240px]"
            aria-label={t("createWorld.formAria")}
          >
            <div className="space-y-6">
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

                <Field
                  label={t("createWorld.instanceName")}
                  htmlFor="cw-name"
                  hint={t("createWorld.instanceNameHint")}
                >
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
                            version: ""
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
                    <div className="space-y-2">
                      <div
                        className="flex flex-wrap gap-2"
                        role="group"
                        aria-label={t("createWorld.memoryPresetsAria")}
                      >
                        {MEMORY_PRESETS.map((preset) => {
                          const selected =
                            form.memory.trim().toUpperCase() === preset
                          return (
                            <button
                              key={preset}
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                setForm((current) => ({
                                  ...current,
                                  memory: preset
                                }))
                              }
                              className={cn(
                                "rounded-lg px-2.5 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
                                selected
                                  ? "bg-accent text-white"
                                  : "bg-surface text-foreground ring-1 ring-border hover:bg-surface-muted"
                              )}
                            >
                              {preset}
                            </button>
                          )
                        })}
                      </div>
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
                    </div>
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

                <div>
                  <p className="mb-2 text-sm font-medium text-foreground">
                    {t("createWorld.levelType")}
                  </p>
                  <div
                    className="grid gap-3 sm:grid-cols-2"
                    role="radiogroup"
                    aria-label={t("createWorld.levelType")}
                  >
                    {LEVEL_TYPES.map((type) => {
                      const selected = form.levelType === type
                      return (
                        <button
                          key={type}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={busy}
                          onClick={() =>
                            setForm((current) => ({
                              ...current,
                              levelType: type
                            }))
                          }
                          className={cn(
                            "rounded-2xl border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
                            selected
                              ? "border-accent bg-accent-soft"
                              : "border-border bg-surface/60 hover:border-accent/40 hover:bg-surface-muted"
                          )}
                        >
                          <span className="block text-sm font-semibold text-foreground">
                            {t(LEVEL_TYPE_LABEL_KEYS[type])}
                          </span>
                          <span className="mt-1 block text-xs text-muted">
                            {t(LEVEL_TYPE_HINT_KEYS[type])}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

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
              </section>

              <section className="glass-card space-y-4 rounded-2xl p-5">
                <h2 className="font-[family-name:var(--font-display)] text-lg text-foreground">
                  {t("createWorld.sectionGameplay")}
                </h2>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("createWorld.gamemode")} htmlFor="cw-gamemode">
                    <Select
                      id="cw-gamemode"
                      value={form.hardcore ? "survival" : form.gamemode}
                      disabled={busy || form.hardcore}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          gamemode: event.target.value as GameMode
                        }))
                      }
                    >
                      {GAME_MODES.map((mode) => (
                        <option key={mode} value={mode}>
                          {t(GAME_MODE_LABEL_KEYS[mode])}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field
                    label={t("createWorld.difficulty")}
                    htmlFor="cw-difficulty"
                  >
                    <Select
                      id="cw-difficulty"
                      value={form.hardcore ? "hard" : form.difficulty}
                      disabled={busy || form.hardcore}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          difficulty: event.target.value as Difficulty
                        }))
                      }
                    >
                      {DIFFICULTIES.map((level) => (
                        <option key={level} value={level}>
                          {t(DIFFICULTY_LABEL_KEYS[level])}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-border bg-surface/50 px-4 py-3">
                  <span>
                    <span className="block text-sm font-medium text-foreground">
                      {t("createWorld.hardcore")}
                    </span>
                    <span className="block text-xs text-muted">
                      {t("createWorld.hardcoreHint")}
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--accent)]"
                    checked={form.hardcore}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        hardcore: event.target.checked
                      }))
                    }
                    disabled={busy}
                  />
                </label>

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

                <details className="rounded-xl border border-border bg-surface/40 px-4 py-3">
                  <summary className="cursor-pointer text-sm font-medium text-foreground">
                    {t("createWorld.advanced")}
                  </summary>
                  <div className="mt-3">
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
                  </div>
                </details>

                <p className="rounded-xl border border-dashed border-accent/40 bg-accent-soft/50 px-3 py-3 text-sm text-muted">
                  {t("createWorld.modsHint")}
                </p>
              </section>
            </div>

            <aside className="lg:sticky lg:top-6 lg:self-start">
              <div className="glass-card space-y-4 rounded-2xl p-5">
                <h2 className="font-[family-name:var(--font-display)] text-lg text-foreground">
                  {t("createWorld.summaryTitle")}
                </h2>
                <dl className="space-y-2 text-sm">
                  <div>
                    <dt className="text-xs text-muted">{t("createWorld.summaryName")}</dt>
                    <dd className="font-medium text-foreground">{summaryName}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t("createWorld.summarySoftware")}</dt>
                    <dd className="font-medium text-foreground">
                      {INSTANCE_SOFTWARE_LABELS[form.software]}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t("createWorld.summaryVersion")}</dt>
                    <dd className="font-medium text-foreground">{summaryVersion}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t("createWorld.summaryMemory")}</dt>
                    <dd className="font-medium text-foreground">{form.memory}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t("createWorld.summaryPort")}</dt>
                    <dd className="font-medium text-foreground">{form.mcPort}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t("createWorld.summaryWorld")}</dt>
                    <dd className="font-medium text-foreground">
                      {t(LEVEL_TYPE_LABEL_KEYS[form.levelType])}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t("createWorld.summaryMode")}</dt>
                    <dd className="font-medium text-foreground">{summaryMode}</dd>
                  </div>
                </dl>
                <Button
                  type="submit"
                  className="w-full"
                  disabled={busy || !canCreate}
                >
                  <Sparkles className="size-4" aria-hidden />
                  {busy ? t("createWorld.creating") : t("createWorld.submit")}
                </Button>
              </div>
            </aside>
          </form>
        )}
      </div>
    </AppShell>
  )
}
