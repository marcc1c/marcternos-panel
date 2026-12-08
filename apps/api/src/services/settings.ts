import { eq } from "drizzle-orm"
import type { Db } from "../db/index.js"
import { panelSettings } from "../db/schema.js"
import type { Env } from "../env.js"
import { validation } from "../lib/errors.js"

const KEYS = {
  defaultMemory: "default_memory",
  defaultMcPort: "default_mc_port",
  mcImage: "mc_image"
} as const

export interface EffectiveSettings {
  baseUrl: string
  baseUrlReadOnly: true
  defaultMemory: string
  defaultMcPort: number
  mcImage: string
  source: {
    defaultMemory: "db" | "env"
    defaultMcPort: "db" | "env"
    mcImage: "db" | "env"
  }
}

async function readMap(db: Db): Promise<Map<string, string>> {
  const rows = await db.select().from(panelSettings)
  return new Map(rows.map((row) => [row.key, row.value]))
}

export async function getSettings(db: Db, env: Env): Promise<EffectiveSettings> {
  const map = await readMap(db)

  const memory = map.get(KEYS.defaultMemory)
  const port = map.get(KEYS.defaultMcPort)
  const image = map.get(KEYS.mcImage)

  return {
    baseUrl: env.BASE_URL,
    baseUrlReadOnly: true,
    defaultMemory: memory ?? env.DEFAULT_MEMORY,
    defaultMcPort: port ? Number(port) : env.DEFAULT_MC_PORT,
    mcImage: image ?? env.MC_IMAGE,
    source: {
      defaultMemory: memory ? "db" : "env",
      defaultMcPort: port ? "db" : "env",
      mcImage: image ? "db" : "env"
    }
  }
}

async function upsert(db: Db, key: string, value: string) {
  const existing = await db
    .select()
    .from(panelSettings)
    .where(eq(panelSettings.key, key))
    .limit(1)

  if (existing[0]) {
    await db
      .update(panelSettings)
      .set({ value, updatedAt: new Date() })
      .where(eq(panelSettings.key, key))
    return
  }

  await db.insert(panelSettings).values({
    key,
    value,
    updatedAt: new Date()
  })
}

export async function updateSettings(
  db: Db,
  env: Env,
  body: Record<string, unknown>
): Promise<EffectiveSettings> {
  if (body.baseUrl !== undefined) {
    throw validation("baseUrl is read-only; change BASE_URL in the environment")
  }

  if (body.defaultMemory !== undefined) {
    if (typeof body.defaultMemory !== "string" || !body.defaultMemory.trim()) {
      throw validation("defaultMemory must be a non-empty string")
    }
    await upsert(db, KEYS.defaultMemory, body.defaultMemory.trim())
  }

  if (body.defaultMcPort !== undefined) {
    const port = Number(body.defaultMcPort)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw validation("defaultMcPort must be an integer 1-65535")
    }
    await upsert(db, KEYS.defaultMcPort, String(port))
  }

  if (body.mcImage !== undefined) {
    if (typeof body.mcImage !== "string" || !body.mcImage.trim()) {
      throw validation("mcImage must be a non-empty string")
    }
    await upsert(db, KEYS.mcImage, body.mcImage.trim())
  }

  return getSettings(db, env)
}
