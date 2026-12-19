import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import {
  decodePropertiesBytes,
  parseJavaProperties,
  serializeJavaProperties,
  unescapeJavaPropertiesValue
} from "@marcternos/shared"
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

async function readPropertiesFile(filePath: string): Promise<Record<string, string>> {
  const bytes = await readFile(filePath)
  return parseJavaProperties(decodePropertiesBytes(bytes))
}

function propertiesPath(env: Env, id: string) {
  return path.join(env.DATA_ROOT, id, "server.properties")
}

function isTruthyProp(value: string | undefined): boolean {
  return String(value ?? "").trim().toLowerCase() === "true"
}

/**
 * Minecraft only honors `white-list` (hyphen). Old panel builds also wrote
 * `whitelist`, so files often have both with conflicting values — the server
 * can be on while the UI reads the false key. Collapse to one canonical key:
 * if either is true, white-list=true; always drop the alias.
 */
function normalizeWhitelistKeys(
  properties: Record<string, string>
): Record<string, string> {
  const next = { ...properties }
  const enabled =
    isTruthyProp(next["white-list"]) || isTruthyProp(next.whitelist)

  if (next["white-list"] !== undefined || next.whitelist !== undefined) {
    next["white-list"] = enabled ? "true" : "false"
  }
  delete next.whitelist
  return next
}

function whitelistKeysDirty(raw: Record<string, string>): boolean {
  if (raw.whitelist !== undefined) {
    return true
  }
  if (
    raw["white-list"] !== undefined &&
    raw.whitelist !== undefined &&
    isTruthyProp(raw["white-list"]) !== isTruthyProp(raw.whitelist)
  ) {
    return true
  }
  return false
}

export async function getProperties(
  db: Db,
  env: Env,
  id: string
): Promise<{ properties: Record<string, string> }> {
  await requireInstance(db, id)
  const filePath = propertiesPath(env, id)

  try {
    const parsed = await readPropertiesFile(filePath)
    const normalized = normalizeWhitelistKeys(parsed)

    // Heal on-disk duplicates so the next boot / raw editor stay consistent.
    if (whitelistKeysDirty(parsed)) {
      try {
        await writeFile(filePath, serializeJavaProperties(normalized), "utf8")
        await ensureMcWritable(filePath)
      } catch {
        // Read still returns normalized view even if rewrite fails.
      }
    }

    return { properties: normalized }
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
    current = await readPropertiesFile(filePath)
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
    current[canonicalKey] = unescapeJavaPropertiesValue(String(value))
  }

  const normalized = normalizeWhitelistKeys(current)

  await ensureInstanceDataDir(path.dirname(filePath))
  await writeFile(filePath, serializeJavaProperties(normalized), "utf8")
  await ensureMcWritable(filePath)

  return { properties: normalized }
}
