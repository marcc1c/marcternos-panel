import { createWriteStream } from "node:fs"
import {
  open,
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
import extractZip from "extract-zip"
import { and, asc, desc, eq, inArray } from "drizzle-orm"
import type { Db } from "../db/index.js"
import { backups, instances, type BackupRow, type InstanceRow } from "../db/schema.js"
import type { Env } from "../env.js"
import { archiver } from "../lib/archiver.js"
import { createId } from "../lib/ids.js"
import {
  ensureInstanceDataDir,
  ensureMcWritable
} from "../lib/instance-data-dir.js"
import { notFound, validation } from "../lib/errors.js"
import type { DockerService } from "./docker.js"
import { getSettings } from "./settings.js"

export type BackupKind = "manual" | "scheduled" | "pre_restore"
export type BackupBucket = "normal" | "pre_restore"

export interface BackupActor {
  userId: string
  email: string
}

export interface BackupDto {
  id: string
  fileName: string
  sizeBytes: number
  kind: BackupKind
  title: string | null
  description: string | null
  createdAt: string
  createdByEmail: string | null
}

export interface BackupSettingsDto {
  autoEnabled: boolean
  intervalHours: number
  retainNormal: number
  retainPreRestore: number
  lastAutoAt: string | null
}

export type BackupDiskIssueReason =
  | "not_in_database"
  | "missing_file"
  | "zero_bytes"
  | "not_zip"

export interface BackupDiskIssue {
  fileName: string
  sizeBytes: number
  reason: BackupDiskIssueReason
  id?: string
}

const ZIP_LOCAL_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04])
const ZIP_EOCD = Buffer.from([0x50, 0x4b, 0x05, 0x06])
const ZIP_SPANNED = Buffer.from([0x50, 0x4b, 0x07, 0x08])
const ZIP_EOCD_MIN_BYTES = 22
const ZIP_MAX_COMMENT_BYTES = 65535

function isZipMagic(header: Buffer) {
  return (
    header.length >= 4 &&
    (header.subarray(0, 4).equals(ZIP_LOCAL_HEADER) ||
      header.subarray(0, 4).equals(ZIP_EOCD) ||
      header.subarray(0, 4).equals(ZIP_SPANNED))
  )
}

function isSafeBackupFileName(fileName: string) {
  return (
    fileName.length > 0 &&
    !fileName.includes("/") &&
    !fileName.includes("\\") &&
    !fileName.includes("..")
  )
}

async function inspectBackupFile(fullPath: string): Promise<{
  exists: boolean
  sizeBytes: number
  usable: boolean
  reason: Exclude<BackupDiskIssueReason, "not_in_database"> | null
}> {
  try {
    const fileStat = await stat(fullPath)
    if (!fileStat.isFile()) {
      return {
        exists: false,
        sizeBytes: 0,
        usable: false,
        reason: "missing_file"
      }
    }

    const sizeBytes = fileStat.size
    if (sizeBytes === 0) {
      return {
        exists: true,
        sizeBytes,
        usable: false,
        reason: "zero_bytes"
      }
    }

    const handle = await open(fullPath, "r")
    try {
      const header = Buffer.alloc(4)
      const headerRead = await handle.read(header, 0, 4, 0)
      if (headerRead.bytesRead < 4 || !isZipMagic(header)) {
        return {
          exists: true,
          sizeBytes,
          usable: false,
          reason: "not_zip"
        }
      }

      const tailLen = Math.min(sizeBytes, ZIP_EOCD_MIN_BYTES + ZIP_MAX_COMMENT_BYTES)
      const tail = Buffer.alloc(tailLen)
      await handle.read(tail, 0, tailLen, sizeBytes - tailLen)
      const eocdAt = tail.lastIndexOf(ZIP_EOCD)
      if (eocdAt < 0 || tailLen - eocdAt < ZIP_EOCD_MIN_BYTES) {
        return {
          exists: true,
          sizeBytes,
          usable: false,
          reason: "not_zip"
        }
      }

      return {
        exists: true,
        sizeBytes,
        usable: true,
        reason: null
      }
    } finally {
      await handle.close()
    }
  } catch {
    return {
      exists: false,
      sizeBytes: 0,
      usable: false,
      reason: "missing_file"
    }
  }
}

async function listDiskBackupZipNames(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    return entries
      .filter(
        (entry) =>
          entry.isFile() &&
          isSafeBackupFileName(entry.name) &&
          entry.name.toLowerCase().endsWith(".zip")
      )
      .map((entry) => entry.name)
  } catch {
    return []
  }
}

async function collectBackupDiskIssues(
  env: Env,
  instanceId: string,
  rows: BackupRow[]
): Promise<{ orphans: BackupDiskIssue[]; invalid: BackupDiskIssue[] }> {
  const dir = backupsDir(env, instanceId)
  const dbByFileName = new Map(rows.map((row) => [row.fileName, row]))
  const diskNames = await listDiskBackupZipNames(dir)
  const orphans: BackupDiskIssue[] = []
  const invalid: BackupDiskIssue[] = []

  for (const fileName of diskNames) {
    if (dbByFileName.has(fileName)) {
      continue
    }

    const inspected = await inspectBackupFile(backupFilePath(env, instanceId, fileName))
    orphans.push({
      fileName,
      sizeBytes: inspected.sizeBytes,
      reason: inspected.reason ?? "not_in_database"
    })
  }

  for (const row of rows) {
    if (!isSafeBackupFileName(row.fileName)) {
      invalid.push({
        id: row.id,
        fileName: row.fileName,
        sizeBytes: 0,
        reason: "missing_file"
      })
      continue
    }

    const inspected = await inspectBackupFile(
      resolveBackupPath(env, instanceId, row.fileName)
    )
    if (inspected.usable) {
      continue
    }

    invalid.push({
      id: row.id,
      fileName: row.fileName,
      sizeBytes: inspected.sizeBytes,
      reason: inspected.reason ?? "missing_file"
    })
  }

  orphans.sort((a, b) => a.fileName.localeCompare(b.fileName))
  invalid.sort((a, b) => a.fileName.localeCompare(b.fileName))
  return { orphans, invalid }
}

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

function toBackupDto(row: BackupRow): BackupDto {
  return {
    id: row.id,
    fileName: row.fileName,
    sizeBytes: row.sizeBytes,
    kind: row.kind,
    title: row.title,
    description: row.description ?? row.note,
    createdAt: row.createdAt.toISOString(),
    createdByEmail: row.createdByEmail
  }
}

function toSettingsDto(row: InstanceRow): BackupSettingsDto {
  return {
    autoEnabled: row.backupAutoEnabled ?? false,
    intervalHours: row.backupIntervalHours ?? 24,
    retainNormal: row.backupRetainNormal ?? 10,
    retainPreRestore: row.backupRetainPreRestore ?? 5,
    lastAutoAt: row.backupLastAutoAt ? row.backupLastAutoAt.toISOString() : null
  }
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

function bucketOf(kind: BackupKind): BackupBucket {
  return kind === "pre_restore" ? "pre_restore" : "normal"
}

async function applyRetention(
  db: Db,
  env: Env,
  instance: InstanceRow,
  kind: BackupKind
) {
  const bucket = bucketOf(kind)
  const keep =
    bucket === "pre_restore"
      ? Math.max(1, instance.backupRetainPreRestore ?? 5)
      : Math.max(1, instance.backupRetainNormal ?? 10)

  const kinds =
    bucket === "pre_restore"
      ? (["pre_restore"] as BackupKind[])
      : (["manual", "scheduled"] as BackupKind[])

  const rows = await db
    .select()
    .from(backups)
    .where(
      and(eq(backups.instanceId, instance.id), inArray(backups.kind, kinds))
    )
    .orderBy(desc(backups.createdAt))

  const overflow = rows.slice(keep)
  for (const row of overflow) {
    const full = resolveBackupPath(env, instance.id, row.fileName)
    await rm(full, { force: true })
    await db.delete(backups).where(eq(backups.id, row.id))
  }
}

export async function listBackups(db: Db, env: Env, instanceId: string) {
  const instance = await requireInstance(db, instanceId)
  const rows = await db
    .select()
    .from(backups)
    .where(eq(backups.instanceId, instanceId))
    .orderBy(desc(backups.createdAt))

  const mapped = rows.map(toBackupDto)
  const normal = mapped.filter((b) => b.kind !== "pre_restore")
  const preRestore = mapped.filter((b) => b.kind === "pre_restore")
  const totalSizeBytes = await folderSizeBytes(backupsDir(env, instanceId))
  const { orphans, invalid } = await collectBackupDiskIssues(env, instanceId, rows)

  const normalSize = normal.reduce((sum, b) => sum + b.sizeBytes, 0)
  const preRestoreSize = preRestore.reduce((sum, b) => sum + b.sizeBytes, 0)

  return {
    backups: mapped,
    normal: {
      backups: normal,
      count: normal.length,
      totalSizeBytes: normalSize
    },
    preRestore: {
      backups: preRestore,
      count: preRestore.length,
      totalSizeBytes: preRestoreSize
    },
    totalSizeBytes,
    count: mapped.length,
    orphans,
    invalid,
    settings: toSettingsDto(instance)
  }
}

export async function updateBackupSettings(
  db: Db,
  instanceId: string,
  input: {
    autoEnabled?: boolean
    intervalHours?: number
    retainNormal?: number
    retainPreRestore?: number
  }
) {
  await requireInstance(db, instanceId)

  const patch: {
    updatedAt: Date
    backupAutoEnabled?: boolean
    backupIntervalHours?: number
    backupRetainNormal?: number
    backupRetainPreRestore?: number
  } = { updatedAt: new Date() }
  if (typeof input.autoEnabled === "boolean") {
    patch.backupAutoEnabled = input.autoEnabled
  }
  if (typeof input.intervalHours === "number") {
    const hours = Math.floor(input.intervalHours)
    if (hours < 1 || hours > 24 * 30) {
      throw validation("intervalHours must be between 1 and 720")
    }
    patch.backupIntervalHours = hours
  }
  if (typeof input.retainNormal === "number") {
    const n = Math.floor(input.retainNormal)
    if (n < 1 || n > 100) {
      throw validation("retainNormal must be between 1 and 100")
    }
    patch.backupRetainNormal = n
  }
  if (typeof input.retainPreRestore === "number") {
    const n = Math.floor(input.retainPreRestore)
    if (n < 1 || n > 100) {
      throw validation("retainPreRestore must be between 1 and 100")
    }
    patch.backupRetainPreRestore = n
  }

  const [updated] = await db
    .update(instances)
    .set(patch)
    .where(eq(instances.id, instanceId))
    .returning()

  return { settings: toSettingsDto(updated!) }
}

export async function createBackup(
  db: Db,
  docker: DockerService,
  env: Env,
  instanceId: string,
  actor: BackupActor,
  options?: {
    kind?: BackupKind
    title?: string
    description?: string
    note?: string
    stopServer?: boolean
  }
) {
  const row = await requireInstance(db, instanceId)
  const kind: BackupKind = options?.kind ?? "manual"
  const shouldStop = options?.stopServer !== false

  let stoppedServer = false
  if (shouldStop) {
    try {
      const live = await docker.inspectStatus(row)
      if (live.status === "running" || live.status === "starting") {
        await docker.stopInstance(row)
        stoppedServer = true
      }
    } catch {
      // If Docker is unavailable, still attempt a filesystem zip.
    }
  }

  const description =
    options?.description?.trim() || options?.note?.trim() || null
  const title =
    options?.title?.trim() ||
    (kind === "pre_restore"
      ? `Antes de restaurar ${new Date().toLocaleString("es-ES")}`
      : kind === "scheduled"
        ? `Auto ${new Date().toLocaleString("es-ES")}`
        : null)

  const id = createId("bk")
  const fileName = `${id}.zip`
  const dir = backupsDir(env, instanceId)
  await ensureInstanceDataDir(instanceDir(env, instanceId))
  await ensureInstanceDataDir(dir)

  const targetPath = backupFilePath(env, instanceId, fileName)
  const output = createWriteStream(targetPath)
  const archive = archiver("zip", { zlib: { level: 6 } })

  archive.on("warning", (err: Error & { code?: string }) => {
    if (err.code !== "ENOENT") {
      throw err
    }
  })

  const done = pipeline(archive, output)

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
      kind,
      title,
      description,
      note: description,
      createdByUserId: actor.userId,
      createdByEmail: actor.email,
      createdAt: new Date()
    })
    .returning()

  if (kind === "scheduled") {
    await db
      .update(instances)
      .set({ backupLastAutoAt: new Date(), updatedAt: new Date() })
      .where(eq(instances.id, instanceId))
  }

  const fresh = await requireInstance(db, instanceId)
  await applyRetention(db, env, fresh, kind)

  return {
    ...toBackupDto(created!),
    stoppedServer,
    message: stoppedServer
      ? "Servidor parado automáticamente y backup creado"
      : "Backup creado (el servidor ya estaba parado)"
  }
}

export async function updateBackupMeta(
  db: Db,
  instanceId: string,
  backupId: string,
  input: { title?: string | null; description?: string | null }
) {
  const row = await getBackupRow(db, instanceId, backupId)
  const patch: Partial<BackupRow> = {}

  if ("title" in input) {
    const title = input.title?.trim() || null
    patch.title = title
  }
  if ("description" in input) {
    const description = input.description?.trim() || null
    patch.description = description
    patch.note = description
  }

  const [updated] = await db
    .update(backups)
    .set(patch)
    .where(and(eq(backups.id, row.id), eq(backups.instanceId, instanceId)))
    .returning()

  return toBackupDto(updated!)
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
  actor: BackupActor,
  options?: { startAfter?: boolean; skipPreBackup?: boolean }
) {
  const startAfter = options?.startAfter !== false
  const instance = await requireInstance(db, instanceId)
  const row = await getBackupRow(db, instanceId, backupId)

  let preRestoreBackupId: string | null = null
  if (!options?.skipPreBackup) {
    const pre = await createBackup(db, docker, env, instanceId, actor, {
      kind: "pre_restore",
      title: `Antes de restaurar ${row.title || row.fileName}`,
      description: `Copia automática previa a restaurar ${row.fileName}`,
      stopServer: true
    })
    preRestoreBackupId = pre.id
  }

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

    await rm(dataRoot, { recursive: true, force: true })
    await ensureInstanceDataDir(dataRoot)

    await extractZip(zipPath, { dir: dataRoot })
    await ensureMcWritable(dataRoot)

    await ensureInstanceDataDir(backupsRoot)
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
    preRestoreBackupId,
    started,
    status,
    message: started
      ? "Backup previo guardado, restaurado y servidor arrancado"
      : "Backup previo guardado y restaurado (servidor parado)"
  }
}

export async function runScheduledBackups(
  db: Db,
  docker: DockerService,
  env: Env,
  log?: { info: (obj: unknown, msg?: string) => void; error: (obj: unknown, msg?: string) => void }
) {
  const rows = await db
    .select()
    .from(instances)
    .where(eq(instances.backupAutoEnabled, true))
    .orderBy(asc(instances.name))

  const now = Date.now()
  for (const row of rows) {
    const intervalMs = Math.max(1, row.backupIntervalHours || 24) * 60 * 60 * 1000
    const last = row.backupLastAutoAt?.getTime() ?? 0
    if (now - last < intervalMs) {
      continue
    }

    try {
      await createBackup(
        db,
        docker,
        env,
        row.id,
        { userId: "system", email: "scheduler@marcternos" },
        {
          kind: "scheduled",
          description: `Backup automático cada ${row.backupIntervalHours}h`,
          stopServer: true
        }
      )
      log?.info({ instanceId: row.id }, "Scheduled backup created")
    } catch (error) {
      log?.error({ err: error, instanceId: row.id }, "Scheduled backup failed")
    }
  }
}

export function startBackupScheduler(
  db: Db,
  docker: DockerService,
  env: Env,
  log: {
    info: (obj: unknown, msg?: string) => void
    error: (obj: unknown, msg?: string) => void
  }
) {
  const tickMs = 60_000
  const timer = setInterval(() => {
    void runScheduledBackups(db, docker, env, log)
  }, tickMs)
  timer.unref?.()
  log.info({ tickMs }, "Backup scheduler started")
  return () => clearInterval(timer)
}

export function openBackupReadStream(env: Env, instanceId: string, fileName: string) {
  const full = resolveBackupPath(env, instanceId, fileName)
  return createReadStream(full)
}
