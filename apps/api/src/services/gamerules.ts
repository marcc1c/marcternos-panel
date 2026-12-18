import { access, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { gzipSync } from "node:zlib"
import { eq } from "drizzle-orm"
import nbt from "prismarine-nbt"
import type { Db } from "../db/index.js"
import { instances, type InstanceRow } from "../db/schema.js"
import type { Env } from "../env.js"
import { ensureMcWritable } from "../lib/instance-data-dir.js"
import { notFound, validation } from "../lib/errors.js"
import type { DockerService } from "./docker.js"

export type GameruleKind = "boolean" | "number"

interface GameruleDef {
  name: string
  kind: GameruleKind
  defaultValue: string
}

/** Rules shown in the panel. Booleans are toggles; numbers get an input. */
export const PANEL_GAMERULES: GameruleDef[] = [
  { name: "keepInventory", kind: "boolean", defaultValue: "false" },
  { name: "doImmediateRespawn", kind: "boolean", defaultValue: "false" },
  { name: "playersSleepingPercentage", kind: "number", defaultValue: "100" },
  { name: "showDeathMessages", kind: "boolean", defaultValue: "true" },
  { name: "announceAdvancements", kind: "boolean", defaultValue: "true" },
  { name: "naturalRegeneration", kind: "boolean", defaultValue: "true" },
  { name: "forgiveDeadPlayers", kind: "boolean", defaultValue: "true" },
  { name: "universalAnger", kind: "boolean", defaultValue: "false" },
  { name: "doInsomnia", kind: "boolean", defaultValue: "true" },
  { name: "fallDamage", kind: "boolean", defaultValue: "true" },
  { name: "fireDamage", kind: "boolean", defaultValue: "true" },
  { name: "drowningDamage", kind: "boolean", defaultValue: "true" },
  { name: "freezeDamage", kind: "boolean", defaultValue: "true" },
  { name: "doDaylightCycle", kind: "boolean", defaultValue: "true" },
  { name: "doWeatherCycle", kind: "boolean", defaultValue: "true" },
  { name: "doFireTick", kind: "boolean", defaultValue: "true" },
  { name: "randomTickSpeed", kind: "number", defaultValue: "3" },
  { name: "spawnRadius", kind: "number", defaultValue: "10" },
  { name: "maxEntityCramming", kind: "number", defaultValue: "24" },
  { name: "maxCommandChainLength", kind: "number", defaultValue: "65536" },
  { name: "commandBlockOutput", kind: "boolean", defaultValue: "true" },
  { name: "sendCommandFeedback", kind: "boolean", defaultValue: "true" },
  { name: "logAdminCommands", kind: "boolean", defaultValue: "true" },
  { name: "doMobSpawning", kind: "boolean", defaultValue: "true" },
  { name: "doMobLoot", kind: "boolean", defaultValue: "true" },
  { name: "mobGriefing", kind: "boolean", defaultValue: "true" },
  { name: "doEntityDrops", kind: "boolean", defaultValue: "true" },
  { name: "doPatrolSpawning", kind: "boolean", defaultValue: "true" },
  { name: "doTraderSpawning", kind: "boolean", defaultValue: "true" },
  { name: "doWardenSpawning", kind: "boolean", defaultValue: "true" },
  { name: "doTileDrops", kind: "boolean", defaultValue: "true" },
  { name: "doLimitedCrafting", kind: "boolean", defaultValue: "false" },
  { name: "projectilesCanBreakBlocks", kind: "boolean", defaultValue: "true" }
]

const RULE_BY_NAME = new Map(PANEL_GAMERULES.map((rule) => [rule.name, rule]))
const RULE_NAME = /^[a-zA-Z][a-zA-Z0-9]*$/

function camelToSnake(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
}

function ruleFileKeys(name: string): string[] {
  const snake = camelToSnake(name)
  return [name, snake, `minecraft:${snake}`, `minecraft:${name}`]
}

function parseGameruleValue(output: string): string | null {
  const text = output.trim()
  if (!text) {
    return null
  }

  const setTo = /(?:currently\s+)?set to[:\s]+(.+)$/i.exec(text)
  if (setTo?.[1]) {
    return setTo[1].trim().replace(/\.$/, "")
  }

  const equals = /=\s*(.+)$/.exec(text)
  if (equals?.[1]) {
    return equals[1].trim()
  }

  if (/^(true|false|-?\d+)$/i.test(text)) {
    return text
  }

  return text
}

function isUnknownRuleResponse(raw: string): boolean {
  return /unknown|incorrect|usage|syntax/i.test(raw) && !/set to/i.test(raw)
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

async function readLevelName(env: Env, instanceId: string): Promise<string> {
  try {
    const raw = await readFile(
      path.join(env.DATA_ROOT, instanceId, "server.properties"),
      "utf8"
    )
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed.startsWith("level-name=")) {
        continue
      }
      const value = trimmed.slice("level-name=".length).trim()
      if (value) {
        return value
      }
    }
  } catch {
    // Fall through to the default world folder.
  }
  return "world"
}

async function resolveLevelDat(env: Env, instanceId: string): Promise<string | null> {
  const levelName = await readLevelName(env, instanceId)
  const candidates = [
    path.join(env.DATA_ROOT, instanceId, levelName, "level.dat"),
    path.join(env.DATA_ROOT, instanceId, "world", "level.dat")
  ]

  for (const candidate of candidates) {
    if (await fileExists(candidate)) {
      return candidate
    }
  }

  return null
}

function readRuleFromCompound(
  rules: Record<string, { type?: string; value?: unknown }> | undefined,
  name: string
): string | null {
  if (!rules) {
    return null
  }

  for (const key of ruleFileKeys(name)) {
    const entry = rules[key]
    if (entry?.value !== undefined && entry.value !== null) {
      return String(entry.value)
    }
  }

  return null
}

async function readWorldGamerules(
  env: Env,
  instanceId: string
): Promise<Record<string, string>> {
  const levelDat = await resolveLevelDat(env, instanceId)
  if (!levelDat) {
    return {}
  }

  try {
    const buf = await readFile(levelDat)
    const { parsed } = await nbt.parse(buf)
    const data = parsed.value.Data
    if (!data || data.type !== "compound") {
      return {}
    }
    const gameRules = data.value.GameRules
    if (!gameRules || gameRules.type !== "compound") {
      return {}
    }

    const values: Record<string, string> = {}
    for (const rule of PANEL_GAMERULES) {
      const stored = readRuleFromCompound(
        gameRules.value as Record<string, { type?: string; value?: unknown }>,
        rule.name
      )
      if (stored !== null) {
        values[rule.name] = stored
      }
    }
    return values
  } catch {
    return {}
  }
}

async function writeWorldGamerule(
  env: Env,
  instanceId: string,
  name: string,
  value: string
): Promise<void> {
  const levelDat = await resolveLevelDat(env, instanceId)
  if (!levelDat) {
    throw validation(
      "El mundo aún no se ha generado. Arráncalo una vez para poder guardar gamerules apagado."
    )
  }

  const buf = await readFile(levelDat)
  const { parsed, type } = await nbt.parse(buf)
  const data = parsed.value.Data
  if (!data || data.type !== "compound") {
    throw validation("level.dat no tiene datos de mundo")
  }

  let gameRules = data.value.GameRules
  if (!gameRules || gameRules.type !== "compound") {
    gameRules = { type: "compound", value: {} }
    data.value.GameRules = gameRules
  }

  const existingKey =
    ruleFileKeys(name).find((key) => gameRules && gameRules.type === "compound" && key in gameRules.value) ??
    name

  gameRules.value[existingKey] = { type: "string", value }

  const uncompressed = nbt.writeUncompressed(parsed, type)
  await writeFile(levelDat, gzipSync(uncompressed))
  await ensureMcWritable(levelDat)
}

function defaultsMap(): Record<string, string> {
  return Object.fromEntries(
    PANEL_GAMERULES.map((rule) => [rule.name, rule.defaultValue])
  )
}

function toRuleItems(values: Record<string, string>) {
  const merged = { ...defaultsMap(), ...values }
  return PANEL_GAMERULES.map((rule) => ({
    name: rule.name,
    value: merged[rule.name] ?? rule.defaultValue,
    kind: rule.kind
  }))
}

async function queryRconRule(
  docker: DockerService,
  row: InstanceRow,
  name: string
): Promise<string | null> {
  const attempts = [name, camelToSnake(name), `minecraft:${camelToSnake(name)}`]
  for (const attempt of attempts) {
    try {
      const raw = await docker.execRcon(row, `gamerule ${attempt}`)
      if (isUnknownRuleResponse(raw)) {
        continue
      }
      const value = parseGameruleValue(raw)
      if (value !== null) {
        return value
      }
    } catch {
      // Try the next name form, then fall back to world data.
    }
  }
  return null
}

async function setRconRule(
  docker: DockerService,
  row: InstanceRow,
  name: string,
  value: string
): Promise<string> {
  const attempts = [name, camelToSnake(name), `minecraft:${camelToSnake(name)}`]
  let lastRaw = ""
  for (const attempt of attempts) {
    const raw = await docker.execRcon(row, `gamerule ${attempt} ${value}`)
    lastRaw = raw
    if (!isUnknownRuleResponse(raw)) {
      return parseGameruleValue(raw) ?? value
    }
  }
  return parseGameruleValue(lastRaw) ?? value
}

/** List panel gamerules from RCON when running, otherwise from world data. */
export async function listGamerules(
  db: Db,
  env: Env,
  docker: DockerService,
  instanceId: string
) {
  const [existing] = await db
    .select()
    .from(instances)
    .where(eq(instances.id, instanceId))
    .limit(1)
  if (!existing) {
    throw notFound("Instance not found")
  }

  const worldValues = await readWorldGamerules(env, instanceId)
  const live = await docker.inspectStatus(existing).catch(() => ({
    status: "stopped" as const,
    containerId: null
  }))

  if (live.status !== "running") {
    return {
      rules: toRuleItems(worldValues),
      skipped: [],
      offline: true,
      source: Object.keys(worldValues).length > 0 ? ("world" as const) : ("defaults" as const)
    }
  }

  const values = { ...worldValues }
  const skipped: Array<{ name: string; error: string }> = []
  const names = PANEL_GAMERULES.map((rule) => rule.name)
  const concurrency = 6

  for (let i = 0; i < names.length; i += concurrency) {
    const batch = names.slice(i, i + concurrency)
    const results = await Promise.all(
      batch.map(async (name) => ({
        name,
        value: await queryRconRule(docker, existing, name)
      }))
    )

    for (const item of results) {
      if (item.value === null) {
        skipped.push({ name: item.name, error: "RCON unavailable" })
        continue
      }
      values[item.name] = item.value
    }
  }

  return {
    rules: toRuleItems(values),
    skipped,
    offline: false,
    source: "rcon" as const
  }
}

/** Set one gamerule via RCON when running, or in level.dat when stopped. */
export async function setGamerule(
  db: Db,
  env: Env,
  docker: DockerService,
  instanceId: string,
  nameRaw: unknown,
  valueRaw: unknown
) {
  const name = typeof nameRaw === "string" ? nameRaw.trim() : ""
  const value =
    typeof valueRaw === "string" || typeof valueRaw === "number" || typeof valueRaw === "boolean"
      ? String(valueRaw).trim()
      : ""

  if (!name || !RULE_NAME.test(name)) {
    throw validation("Invalid gamerule name")
  }

  const def = RULE_BY_NAME.get(name)
  if (!def) {
    throw validation("Unknown gamerule")
  }
  if (!value) {
    throw validation("value is required")
  }
  if (/\s/.test(value)) {
    throw validation("value must be a single token")
  }
  if (def.kind === "boolean" && !/^(true|false)$/i.test(value)) {
    throw validation("boolean gamerule must be true or false")
  }
  if (def.kind === "number" && !/^-?\d+$/.test(value)) {
    throw validation("numeric gamerule must be an integer")
  }

  const [row] = await db.select().from(instances).where(eq(instances.id, instanceId)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }

  const live = await docker.inspectStatus(row).catch(() => ({
    status: "stopped" as const,
    containerId: null
  }))

  const normalized = def.kind === "boolean" ? value.toLowerCase() : value

  if (live.status === "running") {
    try {
      const parsed = await setRconRule(docker, row, name, normalized)
      return {
        name,
        value: parsed,
        kind: def.kind,
        raw: parsed,
        ok: true as const,
        offline: false
      }
    } catch {
      // If RCON is not ready yet, persist to the world file.
    }
  }

  await writeWorldGamerule(env, instanceId, name, normalized)
  return {
    name,
    value: normalized,
    kind: def.kind,
    raw: normalized,
    ok: true as const,
    offline: live.status !== "running"
  }
}
