import { eq } from "drizzle-orm"
import type { Db } from "../db/index.js"
import { instances } from "../db/schema.js"
import { conflict, notFound, validation } from "../lib/errors.js"
import type { DockerService } from "./docker.js"

/** Toggles a player actually uses. Queried one by one over RCON. */
export const BASIC_GAMERULES = [
  "keepInventory",
  "doImmediateRespawn",
  "mobGriefing",
  "doMobSpawning",
  "doDaylightCycle",
  "doWeatherCycle",
  "doFireTick",
  "naturalRegeneration",
  "showDeathMessages",
  "announceAdvancements"
] as const

/** Common Java Edition gamerules (query/set via RCON). */
export const KNOWN_GAMERULES = [
  "announceAdvancements",
  "blockExplosionDropDecay",
  "commandBlockOutput",
  "commandModificationBlockLimit",
  "disableElytraMovementCheck",
  "disableRaids",
  "doDaylightCycle",
  "doEntityDrops",
  "doFireTick",
  "doImmediateRespawn",
  "doInsomnia",
  "doLimitedCrafting",
  "doMobLoot",
  "doMobSpawning",
  "doPatrolSpawning",
  "doTileDrops",
  "doTraderSpawning",
  "doVinesSpread",
  "doWeatherCycle",
  "doWardenSpawning",
  "drowningDamage",
  "enderPearlsVanishOnDeath",
  "fallDamage",
  "fireDamage",
  "forgiveDeadPlayers",
  "freezeDamage",
  "globalSoundEvents",
  "keepInventory",
  "lavaSourceConversion",
  "logAdminCommands",
  "maxCommandChainLength",
  "maxCommandForkCount",
  "maxEntityCramming",
  "mobExplosionDropDecay",
  "mobGriefing",
  "naturalRegeneration",
  "playersNetherPortalDefaultDelay",
  "playersNetherPortalCreativeDelay",
  "playersSleepingPercentage",
  "projectilesCanBreakBlocks",
  "randomTickSpeed",
  "recipesUnlock",
  "reducedDebugInfo",
  "sendCommandFeedback",
  "showDeathMessages",
  "snowAccumulationHeight",
  "spawnChunkRadius",
  "spawnRadius",
  "spectatorsGenerateChunks",
  "tntExplosionDropDecay",
  "universalAnger",
  "waterSourceConversion"
] as const

const RULE_NAME = /^[a-zA-Z][a-zA-Z0-9]*$/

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

  // Some servers echo only the value
  if (/^(true|false|\d+)$/i.test(text)) {
    return text
  }

  return text
}

async function requireRunningInstance(db: Db, docker: DockerService, id: string) {
  const [row] = await db.select().from(instances).where(eq(instances.id, id)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }

  const live = await docker.inspectStatus(row)
  if (live.status !== "running") {
    throw conflict("Instance must be running to use gamerules (RCON)")
  }

  return row
}

/** List known gamerules with current values from RCON. */
export async function listGamerules(
  db: Db,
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
  const live = await docker.inspectStatus(existing)
  if (live.status !== "running") {
    return {
      rules: BASIC_GAMERULES.map((name) => ({ name, value: "", raw: "" })),
      skipped: [],
      offline: true,
      source: "rcon" as const
    }
  }

  const row = existing
  const rules: Array<{ name: string; value: string; raw: string }> = []
  const errors: Array<{ name: string; error: string }> = []

  const names = [...BASIC_GAMERULES]
  const concurrency = 6
  for (let i = 0; i < names.length; i += concurrency) {
    const batch = names.slice(i, i + concurrency)
    const results = await Promise.all(
      batch.map(async (name) => {
        try {
          const raw = await docker.execRcon(row, `gamerule ${name}`)
          return { name, raw, error: null as string | null }
        } catch (error) {
          return {
            name,
            raw: "",
            error: error instanceof Error ? error.message : "RCON failed"
          }
        }
      })
    )

    for (const item of results) {
      if (item.error) {
        errors.push({ name: item.name, error: item.error })
        continue
      }
      const value = parseGameruleValue(item.raw)
      if (value === null) {
        errors.push({ name: item.name, error: item.raw || "empty response" })
        continue
      }
      if (/unknown|incorrect|usage|syntax/i.test(item.raw) && !/set to/i.test(item.raw)) {
        errors.push({ name: item.name, error: item.raw })
        continue
      }
      rules.push({ name: item.name, value, raw: item.raw })
    }
  }

  rules.sort((a, b) => a.name.localeCompare(b.name))

  return {
    rules,
    skipped: errors,
    offline: false,
    source: "rcon" as const
  }
}

/** Set one gamerule via RCON. */
export async function setGamerule(
  db: Db,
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
  if (!value) {
    throw validation("value is required")
  }
  if (/\s/.test(value)) {
    throw validation("value must be a single token")
  }

  const row = await requireRunningInstance(db, docker, instanceId)
  const raw = await docker.execRcon(row, `gamerule ${name} ${value}`)
  const parsed = parseGameruleValue(raw) ?? value

  return {
    name,
    value: parsed,
    raw,
    ok: true as const
  }
}
