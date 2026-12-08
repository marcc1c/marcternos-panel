import { createWriteStream } from "node:fs"
import {
  mkdir,
  readdir,
  rename,
  rm,
  stat,
  mkdtemp
} from "node:fs/promises"
import path from "node:path"
import { tmpdir } from "node:os"
import { pipeline } from "node:stream/promises"
import { createReadStream } from "node:fs"
import { createRequire } from "node:module"
import extractZip from "extract-zip"

const require = createRequire(import.meta.url)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const archiver = require("archiver") as any
import { desc, eq } from "drizzle-orm"
import type { Db } from "../db/index.js"
import { backups, instances } from "../db/schema.js"
import type { Env } from "../env.js"
import { createId } from "../lib/ids.js"
import { notFound, validation } from "../lib/errors.js"
import type { DockerService } from "./docker.js"
import { getSettings } from "./settings.js"

async function requireInstance(db: Db, id: string) {
  const [row] = await db.select().from(instances).where(eq(instances.id, id)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }
  return row
}

function backupsDir(env: Env, instanceId: string) {
  return path.join(env.DATA_ROOT, instanceId, "backups")
}

function instanceDir(env: Env, instanceId: string) {
  return path.join(env.DATA_ROOT, instanceId)
}

function backupFilePath(env: Env, instanceId: string, fileName: string) {
  return path.join(backupsDir(env, instanceId), fileName)
}

async function folderSizeBytes(dir: string): Promise<number> {
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    let total = 0
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        total += await folderSizeBytes(full)
        continue
      }
      if (entry.isFile()) {
        const fileStat = await stat(full)
        total += fileStat.size
      }
    }
    return total
  } catch {
    return 0
  }
}

export async function listBackups(db: Db, env: Env, instanceId: string) {
  await requireInstance(db, instanceId)
  const rows = await db
    .select()
    .from(backups)
    .where(eq(backups.instanceId, instanceId))
    .orderBy(desc(backups.createdAt))

  const mapped = rows.map((row) => ({
    id: row.id,
    fileName: row.fileName,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt.toISOString(),
    createdByEmail: row.createdByEmail,
    note: row.note
  }))

  const totalSizeBytes = await folderSizeBytes(backupsDir(env, instanceId))

  return {
    backups: mapped,
    totalSizeBytes,
    count: mapped.length
  }
}

export async function createBackup(
  db: Db,
  docker: DockerService,
  env: Env,
  instanceId: string,
  actor: { userId: string; email: string },
  note?: string
) {
  const row = await requireInstance(db, instanceId)

  let stoppedServer = false
  try {
    const live = await docker.inspectStatus(row)
    if (live.status === "running" || live.status === "starting") {
      await docker.stopInstance(row)
      stoppedServer = true
    }
  } catch {
    // If Docker is unavailable, still attempt a filesystem zip.
  }

  const id = createId("bk")
  const fileName = `${id}.zip`
  const dir = backupsDir(env, instanceId)
  await mkdir(dir, { recursive: true })
  await mkdir(instanceDir(env, instanceId), { recursive: true })

  const targetPath = backupFilePath(env, instanceId, fileName)
  const output = createWriteStream(targetPath)
  const archive = archiver("zip", { zlib: { level: 6 } })

  archive.on("warning", (err: Error & { code?: string }) => {
    if (err.code !== "ENOENT") {
      throw err
    }
  })

  const done = pipeline(archive, output)

  // Zip instance root excluding backups/
  archive.glob("**/*", {
    cwd: instanceDir(env, instanceId),
    ignore: ["backups/**", "backups", "**/session.lock"],
    dot: true
  })

  await archive.finalize()
  await done

  const fileStat = await stat(targetPath)
  const [created] = await db
    .insert(backups)
    .values({
      id,
      instanceId,
      fileName,
      sizeBytes: fileStat.size,
      createdByUserId: actor.userId,
      createdByEmail: actor.email,
      note: note?.trim() || null,
      createdAt: new Date()
    })
    .returning()

  return {
    id: created!.id,
    fileName: created!.fileName,
    sizeBytes: created!.sizeBytes,
    createdAt: created!.createdAt.toISOString(),
    createdByEmail: created!.createdByEmail,
    note: created!.note,
    stoppedServer,
    message: stoppedServer
      ? "Servidor parado automáticamente y backup creado"
      : "Backup creado (el servidor ya estaba parado)"
  }
}

export async function getBackupRow(db: Db, instanceId: string, backupId: string) {
  await requireInstance(db, instanceId)
  const [row] = await db
    .select()
    .from(backups)
    .where(eq(backups.id, backupId))
    .limit(1)

  if (!row || row.instanceId !== instanceId) {
    throw notFound("Backup not found")
  }

  return row
}

export function resolveBackupPath(env: Env, instanceId: string, fileName: string) {
  const base = path.resolve(backupsDir(env, instanceId))
  const full = path.resolve(backupFilePath(env, instanceId, fileName))
  if (!full.startsWith(base + path.sep) && full !== base) {
    throw validation("Invalid backup path")
  }
  return full
}

export async function deleteBackup(
  db: Db,
  env: Env,
  instanceId: string,
  backupId: string
) {
  const row = await getBackupRow(db, instanceId, backupId)
  const full = resolveBackupPath(env, instanceId, row.fileName)
  await rm(full, { force: true })
  await db.delete(backups).where(eq(backups.id, backupId))
}

export async function restoreBackup(
  db: Db,
  docker: DockerService,
  env: Env,
  instanceId: string,
  backupId: string,
  options?: { startAfter?: boolean }
) {
  const startAfter = options?.startAfter !== false
  const instance = await requireInstance(db, instanceId)
  const row = await getBackupRow(db, instanceId, backupId)
  const zipPath = resolveBackupPath(env, instanceId, row.fileName)
  const dataRoot = instanceDir(env, instanceId)
  const backupsRoot = backupsDir(env, instanceId)

  try {
    await docker.removeContainer(instance)
  } catch {
    // continue restore without docker
  }

  const tempBackups = await mkdtemp(path.join(tmpdir(), "marcternos-bk-"))
  try {
    // Preserve existing backups folder
    try {
      const entries = await readdir(backupsRoot)
      for (const entry of entries) {
        await rename(
          path.join(backupsRoot, entry),
          path.join(tempBackups, entry)
        )
      }
    } catch {
      // no backups yet
    }

    // Clear instance dir except we'll recreate
    await rm(dataRoot, { recursive: true, force: true })
    await mkdir(dataRoot, { recursive: true })

    await extractZip(zipPath, { dir: dataRoot })

    await mkdir(backupsRoot, { recursive: true })
    const preserved = await readdir(tempBackups)
    for (const entry of preserved) {
      await rename(
        path.join(tempBackups, entry),
        path.join(backupsRoot, entry)
      )
    }
  } finally {
    await rm(tempBackups, { recursive: true, force: true })
  }

  await db
    .update(instances)
    .set({
      status: "stopped",
      containerId: null,
      updatedAt: new Date()
    })
    .where(eq(instances.id, instanceId))

  let started = false
  let status: string = "stopped"
  if (startAfter) {
    const refreshed = await requireInstance(db, instanceId)
    const settings = await getSettings(db, env)
    const startResult = await docker.startInstance(refreshed, {
      image: settings.mcImage
    })
    started = true
    status = startResult.status
    await db
      .update(instances)
      .set({
        status: startResult.status,
        containerId: startResult.containerId,
        updatedAt: new Date()
      })
      .where(eq(instances.id, instanceId))
  }

  return {
    ok: true as const,
    instanceId,
    backupId,
    started,
    status,
    message: started
      ? "Backup restaurado y servidor arrancado"
      : "Backup restaurado (servidor parado)"
  }
}

export function openBackupReadStream(env: Env, instanceId: string, fileName: string) {
  const full = resolveBackupPath(env, instanceId, fileName)
  return createReadStream(full)
}
