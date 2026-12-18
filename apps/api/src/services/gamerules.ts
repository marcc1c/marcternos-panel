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
  /** Java 1.21.11+ id. Omitted when the modern rule is no longer the same type. */
  modernName?: string
}

/** Rules shown in the panel. Booleans are toggles; numbers get an input. */
export const PANEL_GAMERULES: GameruleDef[] = [
  { name: "pvp", kind: "boolean", defaultValue: "true", modernName: "pvp" },
  { name: "keepInventory", kind: "boolean", defaultValue: "false", modernName: "keep_inventory" },
  { name: "doImmediateRespawn", kind: "boolean", defaultValue: "false", modernName: "immediate_respawn" },
  { name: "playersSleepingPercentage", kind: "number", defaultValue: "100", modernName: "players_sleeping_percentage" },
  { name: "showDeathMessages", kind: "boolean", defaultValue: "true", modernName: "show_death_messages" },
  { name: "announceAdvancements", kind: "boolean", defaultValue: "true", modernName: "show_advancement_messages" },
  { name: "naturalRegeneration", kind: "boolean", defaultValue: "true", modernName: "natural_health_regeneration" },
  { name: "forgiveDeadPlayers", kind: "boolean", defaultValue: "true", modernName: "forgive_dead_players" },
  { name: "universalAnger", kind: "boolean", defaultValue: "false", modernName: "universal_anger" },
  { name: "doInsomnia", kind: "boolean", defaultValue: "true", modernName: "spawn_phantoms" },
  { name: "fallDamage", kind: "boolean", defaultValue: "true", modernName: "fall_damage" },
  { name: "fireDamage", kind: "boolean", defaultValue: "true", modernName: "fire_damage" },
  { name: "drowningDamage", kind: "boolean", defaultValue: "true", modernName: "drowning_damage" },
  { name: "freezeDamage", kind: "boolean", defaultValue: "true", modernName: "freeze_damage" },
  { name: "doDaylightCycle", kind: "boolean", defaultValue: "true", modernName: "advance_time" },
  { name: "doWeatherCycle", kind: "boolean", defaultValue: "true", modernName: "advance_weather" },
  {
    name: "doFireTick",
    kind: "boolean",
    defaultValue: "true",
    modernName: "fire_spread_radius_around_player"
  },
  { name: "randomTickSpeed", kind: "number", defaultValue: "3", modernName: "random_tick_speed" },
  { name: "spawnRadius", kind: "number", defaultValue: "10", modernName: "respawn_radius" },
  { name: "maxEntityCramming", kind: "number", defaultValue: "24", modernName: "max_entity_cramming" },
  { name: "maxCommandChainLength", kind: "number", defaultValue: "65536", modernName: "max_command_sequence_length" },
  { name: "commandBlockOutput", kind: "boolean", defaultValue: "true", modernName: "command_block_output" },
  { name: "sendCommandFeedback", kind: "boolean", defaultValue: "true", modernName: "send_command_feedback" },
  { name: "logAdminCommands", kind: "boolean", defaultValue: "true", modernName: "log_admin_commands" },
  { name: "doMobSpawning", kind: "boolean", defaultValue: "true", modernName: "spawn_mobs" },
  { name: "doMobLoot", kind: "boolean", defaultValue: "true", modernName: "mob_drops" },
  { name: "mobGriefing", kind: "boolean", defaultValue: "true", modernName: "mob_griefing" },
  { name: "doEntityDrops", kind: "boolean", defaultValue: "true", modernName: "entity_drops" },
  { name: "doPatrolSpawning", kind: "boolean", defaultValue: "true", modernName: "spawn_patrols" },
  { name: "doTraderSpawning", kind: "boolean", defaultValue: "true", modernName: "spawn_wandering_traders" },
  { name: "doWardenSpawning", kind: "boolean", defaultValue: "true", modernName: "spawn_wardens" },
  { name: "doTileDrops", kind: "boolean", defaultValue: "true", modernName: "block_drops" },
  { name: "doLimitedCrafting", kind: "boolean", defaultValue: "false", modernName: "limited_crafting" },
  { name: "projectilesCanBreakBlocks", kind: "boolean", defaultValue: "true", modernName: "projectiles_can_break_blocks" }
]

const RULE_BY_NAME = new Map(PANEL_GAMERULES.map((rule) => [rule.name, rule]))
const RULE_NAME = /^[a-zA-Z][a-zA-Z0-9]*$/

function camelToSnake(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
}

function uniqueNames(names: string[]): string[] {
  return [...new Set(names.filter(Boolean))]
}

function ruleFileKeys(rule: GameruleDef): string[] {
  const snake = camelToSnake(rule.name)
  const modern = rule.modernName ?? snake
  return uniqueNames([
    rule.name,
    snake,
    modern,
    `minecraft:${modern}`,
    `minecraft:${snake}`,
    `minecraft:${rule.name}`
  ])
}

function rconNames(rule: GameruleDef): string[] {
  const snake = camelToSnake(rule.name)
  const modern = rule.modernName
  return uniqueNames([
    modern ?? "",
    modern ? `minecraft:${modern}` : "",
    rule.name,
    snake,
    `minecraft:${snake}`
  ])
}

function storedToPanelValue(
  kind: GameruleKind,
  entry: { type?: string; value?: unknown } | undefined
): string | null {
  if (!entry || entry.value === undefined || entry.value === null) {
    return null
  }

  if (kind === "boolean") {
    const raw = entry.value
    if (raw === true || raw === 1 || raw === "1") {
      return "true"
    }
    if (raw === false || raw === 0 || raw === "0") {
      return "false"
    }
    const text = String(raw).trim().toLowerCase()
    if (text === "true" || text === "false") {
      return text
    }
    return null
  }

  return String(entry.value)
}

function panelToModernNbt(kind: GameruleKind, value: string) {
  if (kind === "boolean") {
    return { type: "byte" as const, value: value === "true" ? 1 : 0 }
  }
  return { type: "int" as const, value: Number.parseInt(value, 10) }
}

function parseGameruleValue(output: string): string | null {
  const text = output.trim()
  if (!text) {
    return null
  }

  const matches = [
    ...text.matchAll(/(?:currently\s+)?set to[:\s]+(true|false|-?\d+)/gi)
  ]
  const last = matches.at(-1)?.[1]
  if (last) {
    return last.toLowerCase()
  }

  if (/^(true|false|-?\d+)$/i.test(text)) {
    return text.toLowerCase()
  }

  return null
}

function isFireSpreadRule(rule: GameruleDef): boolean {
  return rule.name === "doFireTick"
}

function toPanelRuleValue(rule: GameruleDef, raw: string | null): string | null {
  if (raw === null) {
    return null
  }

  if (isFireSpreadRule(rule)) {
    if (raw === "true" || raw === "false") {
      return raw
    }
    if (/^-?\d+$/.test(raw)) {
      return Number(raw) === 0 ? "false" : "true"
    }
    return null
  }

  if (rule.kind === "boolean") {
    return raw === "true" || raw === "false" ? raw : null
  }

  return /^-?\d+$/.test(raw) ? raw : null
}

function toRconRuleValue(rule: GameruleDef, value: string): string {
  if (!isFireSpreadRule(rule)) {
    return value
  }
  return value === "true" ? "128" : "0"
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

async function resolveWorldCandidates(
  env: Env,
  instanceId: string,
  relativePath: string
): Promise<string[]> {
  const levelName = await readLevelName(env, instanceId)
  return [
    path.join(env.DATA_ROOT, instanceId, levelName, relativePath),
    path.join(env.DATA_ROOT, instanceId, "world", relativePath)
  ]
}

async function firstExisting(candidates: string[]): Promise<string | null> {
  for (const candidate of candidates) {
    if (await fileExists(candidate)) {
      return candidate
    }
  }
  return null
}

async function resolveLevelDat(env: Env, instanceId: string): Promise<string | null> {
  return firstExisting(await resolveWorldCandidates(env, instanceId, "level.dat"))
}

async function resolveGameRulesDat(env: Env, instanceId: string): Promise<string | null> {
  return firstExisting(
    await resolveWorldCandidates(env, instanceId, path.join("data", "minecraft", "game_rules.dat"))
  )
}

function readRuleFromCompound(
  rules: Record<string, { type?: string; value?: unknown }> | undefined,
  rule: GameruleDef
): string | null {
  if (!rules) {
    return null
  }

  for (const key of ruleFileKeys(rule)) {
    const stored = storedToPanelValue(rule.kind, rules[key])
    const panelValue = toPanelRuleValue(
      rule,
      stored ?? (rules[key]?.value === undefined ? null : String(rules[key]?.value))
    )
    if (panelValue !== null) {
      return panelValue
    }
  }

  return null
}

function modernRulesCompound(parsed: {
  value?: Record<string, { type?: string; value?: unknown }>
}): Record<string, { type?: string; value?: unknown }> | null {
  const data = parsed.value?.data ?? parsed.value?.Data
  if (!data || data.type !== "compound" || !data.value || typeof data.value !== "object") {
    return null
  }
  return data.value as Record<string, { type?: string; value?: unknown }>
}

async function readModernGamerules(
  env: Env,
  instanceId: string
): Promise<Record<string, string> | null> {
  const gameRulesDat = await resolveGameRulesDat(env, instanceId)
  if (!gameRulesDat) {
    return null
  }

  try {
    const buf = await readFile(gameRulesDat)
    const { parsed } = await nbt.parse(buf)
    const rules = modernRulesCompound(parsed as { value?: Record<string, { type?: string; value?: unknown }> })
    if (!rules) {
      return {}
    }

    const values: Record<string, string> = {}
    for (const rule of PANEL_GAMERULES) {
      const stored = readRuleFromCompound(rules, rule)
      if (stored !== null) {
        values[rule.name] = stored
      }
    }
    return values
  } catch {
    return {}
  }
}

async function readWorldGamerules(
  env: Env,
  instanceId: string
): Promise<Record<string, string>> {
  const modern = await readModernGamerules(env, instanceId)
  if (modern) {
    return modern
  }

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
    const gameRules = data.value.GameRules ?? data.value.game_rules
    if (!gameRules || gameRules.type !== "compound") {
      return {}
    }

    const values: Record<string, string> = {}
    for (const rule of PANEL_GAMERULES) {
      const stored = readRuleFromCompound(
        gameRules.value as Record<string, { type?: string; value?: unknown }>,
        rule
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

async function writeModernGamerule(
  gameRulesDat: string,
  rule: GameruleDef,
  value: string
): Promise<void> {
  if (!rule.modernName) {
    throw validation("Esta gamerule no se puede guardar en el formato actual del mundo.")
  }

  const buf = await readFile(gameRulesDat)
  const { parsed, type } = await nbt.parse(buf)
  const rules = modernRulesCompound(parsed as { value?: Record<string, { type?: string; value?: unknown }> })
  if (!rules) {
    throw validation("game_rules.dat no tiene datos de reglas")
  }

  const existingKey =
    ruleFileKeys(rule).find((key) => key in rules) ?? `minecraft:${rule.modernName}`
  rules[existingKey] = isFireSpreadRule(rule)
    ? { type: "int", value: value === "true" ? 128 : 0 }
    : panelToModernNbt(rule.kind, value)

  const uncompressed = nbt.writeUncompressed(parsed, type)
  await writeFile(gameRulesDat, gzipSync(uncompressed))
  await ensureMcWritable(gameRulesDat)
}

async function writeWorldGamerule(
  env: Env,
  instanceId: string,
  rule: GameruleDef,
  value: string
): Promise<void> {
  const gameRulesDat = await resolveGameRulesDat(env, instanceId)
  if (gameRulesDat && rule.modernName) {
    await writeModernGamerule(gameRulesDat, rule, value)
    return
  }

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

  const rulesTag = data.value.GameRules ?? data.value.game_rules
  let gameRules = rulesTag
  if (!gameRules || gameRules.type !== "compound") {
    gameRules = { type: "compound", value: {} }
    data.value.GameRules = gameRules
  }

  const existingKey =
    ruleFileKeys(rule).find((key) => gameRules && gameRules.type === "compound" && key in gameRules.value) ??
    rule.name

  const modernTyped = data.value.game_rules === gameRules
  gameRules.value[existingKey] = modernTyped
    ? panelToModernNbt(rule.kind, value)
    : { type: "string", value }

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
  rule: GameruleDef
): Promise<string | null> {
  for (const attempt of rconNames(rule)) {
    try {
      const raw = await docker.execRcon(row, `gamerule ${attempt}`)
      if (isUnknownRuleResponse(raw)) {
        continue
      }
      const value = toPanelRuleValue(rule, parseGameruleValue(raw))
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
  rule: GameruleDef,
  value: string
): Promise<string> {
  const rconValue = toRconRuleValue(rule, value)
  for (const attempt of rconNames(rule)) {
    const raw = await docker.execRcon(row, `gamerule ${attempt} ${rconValue}`)
    if (isUnknownRuleResponse(raw)) {
      continue
    }
    const parsed = toPanelRuleValue(rule, parseGameruleValue(raw) ?? rconValue)
    if (parsed !== null) {
      return parsed
    }
  }
  throw validation("No se pudo aplicar la gamerule")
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
  const concurrency = 1

  for (let i = 0; i < names.length; i += concurrency) {
    const batch = names.slice(i, i + concurrency)
    const results = await Promise.all(
      batch.map(async (name) => ({
        name,
        value: await queryRconRule(docker, existing, RULE_BY_NAME.get(name)!)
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
      const parsed = await setRconRule(docker, row, def, normalized)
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

  await writeWorldGamerule(env, instanceId, def, normalized)
  return {
    name,
    value: normalized,
    kind: def.kind,
    raw: normalized,
    ok: true as const,
    offline: live.status !== "running"
  }
}
