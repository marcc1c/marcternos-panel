import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { eq } from "drizzle-orm"
import type { Db } from "../db/index.js"
import { instances } from "../db/schema.js"
import type { Env } from "../env.js"
import {
  ensureInstanceDataDir,
  ensureMcWritable
} from "../lib/instance-data-dir.js"
import { notFound, validation } from "../lib/errors.js"

async function requireInstance(db: Db, id: string) {
  const [row] = await db.select().from(instances).where(eq(instances.id, id)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }
  return row
}

function parseProperties(raw: string): Record<string, string> {
  const result: Record<string, string> = {}
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith("#")) {
      continue
    }
    const eqIndex = trimmed.indexOf("=")
    if (eqIndex === -1) {
      continue
    }
    const key = trimmed.slice(0, eqIndex).trim()
    const value = trimmed.slice(eqIndex + 1)
    if (key) {
      result[key] = value
    }
  }
  return result
}

function serializeProperties(properties: Record<string, string>): string {
  const lines = Object.entries(properties)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
  return `${lines.join("\n")}\n`
}

function propertiesPath(env: Env, id: string) {
  return path.join(env.DATA_ROOT, id, "server.properties")
}

/**
 * Minecraft uses `white-list`; some UIs wrongly wrote `whitelist`.
 * Prefer the real key and drop the alias so the panel matches the server.
 */
function normalizeWhitelistKeys(
  properties: Record<string, string>
): Record<string, string> {
  const next = { ...properties }
  if (next["white-list"] === undefined && next.whitelist !== undefined) {
    next["white-list"] = next.whitelist
  }
  delete next.whitelist
  return next
}

export async function getProperties(
  db: Db,
  env: Env,
  id: string
): Promise<{ properties: Record<string, string> }> {
  await requireInstance(db, id)
  const filePath = propertiesPath(env, id)

  try {
    const raw = await readFile(filePath, "utf8")
    return { properties: normalizeWhitelistKeys(parseProperties(raw)) }
  } catch {
    return { properties: {} }
  }
}

export async function updateProperties(
  db: Db,
  env: Env,
  id: string,
  body: Record<string, unknown>
): Promise<{ properties: Record<string, string> }> {
  await requireInstance(db, id)

  const incoming = body.properties
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
    throw validation("properties object is required")
  }

  const filePath = propertiesPath(env, id)
  let current: Record<string, string> = {}
  try {
    current = parseProperties(await readFile(filePath, "utf8"))
  } catch {
    current = {}
  }

  for (const [key, value] of Object.entries(incoming as Record<string, unknown>)) {
    if (typeof key !== "string" || !key.trim()) {
      continue
    }
    // Map mistaken UI key onto the real Minecraft property.
    const canonicalKey = key === "whitelist" ? "white-list" : key
    if (value === null || value === undefined) {
      delete current[canonicalKey]
      continue
    }
    current[canonicalKey] = String(value)
  }

  const normalized = normalizeWhitelistKeys(current)

  await ensureInstanceDataDir(path.dirname(filePath))
  await writeFile(filePath, serializeProperties(normalized), "utf8")
  await ensureMcWritable(filePath)

  return { properties: normalized }
}
