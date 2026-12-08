import path from "node:path"
import { eq } from "drizzle-orm"
import type { Db } from "../db/index.js"
import { instances, type InstanceRow } from "../db/schema.js"
import type { Env } from "../env.js"
import {
  ensureInstanceDataDir,
  ensureMcWritable
} from "../lib/instance-data-dir.js"
import { notFound, validation } from "../lib/errors.js"
import { deletePath, listFiles, saveUpload } from "./files.js"

const PLUGIN_SOFTWARES = new Set(["PAPER", "PURPUR", "SPIGOT"])
const MOD_SOFTWARES = new Set(["FABRIC", "FORGE", "QUILT"])

export type AddonKind = "plugins" | "mods" | "none"

export function addonFolderForSoftware(software: string): AddonKind {
  const upper = software.toUpperCase()
  if (PLUGIN_SOFTWARES.has(upper)) {
    return "plugins"
  }
  if (MOD_SOFTWARES.has(upper)) {
    return "mods"
  }
  return "none"
}

async function requireInstance(db: Db, id: string): Promise<InstanceRow> {
  const [row] = await db.select().from(instances).where(eq(instances.id, id)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }
  return row
}

function assertSafeFileName(name: string) {
  const base = path.basename(name)
  if (!base || base.includes("..")) {
    throw validation("Invalid file name")
  }
  return base
}

/** List jar/zip addons in plugins/ or mods/ for the instance software. */
export async function listAddons(db: Db, env: Env, instanceId: string) {
  const row = await requireInstance(db, instanceId)
  const folder = addonFolderForSoftware(row.software)
  if (folder === "none") {
    return {
      kind: folder,
      path: "",
      entries: [] as Array<{
        name: string
        type: "file" | "dir"
        size: number
        mtime: string
      }>,
      message: "Vanilla no usa plugins ni mods"
    }
  }

  const root = path.join(env.DATA_ROOT, instanceId, folder)
  await ensureInstanceDataDir(path.join(env.DATA_ROOT, instanceId))
  await ensureInstanceDataDir(root)
  await ensureMcWritable(root)
  const listed = await listFiles(db, env, instanceId, folder)
  return {
    kind: folder,
    path: listed.path,
    entries: listed.entries.filter((e) => e.type === "file"),
    message: null as string | null
  }
}

export async function uploadAddon(
  db: Db,
  env: Env,
  instanceId: string,
  fileName: string,
  stream: NodeJS.ReadableStream
) {
  const row = await requireInstance(db, instanceId)
  const folder = addonFolderForSoftware(row.software)
  if (folder === "none") {
    throw validation("This software does not support plugins/mods")
  }
  const safeName = assertSafeFileName(fileName)
  const saved = await saveUpload(db, env, instanceId, folder, safeName, stream)
  return { path: saved.path, kind: folder, size: saved.size }
}

export async function deleteAddon(
  db: Db,
  env: Env,
  instanceId: string,
  fileName: string
) {
  const row = await requireInstance(db, instanceId)
  const folder = addonFolderForSoftware(row.software)
  if (folder === "none") {
    throw validation("This software does not support plugins/mods")
  }
  const safeName = assertSafeFileName(fileName)
  await deletePath(db, env, instanceId, `${folder}/${safeName}`)
  return { ok: true as const }
}
