import { access, readFile, readdir, rm, stat, writeFile } from "node:fs/promises"
import { constants as fsConstants } from "node:fs"
import path from "node:path"
import { eq, inArray } from "drizzle-orm"
import type { Env } from "../env.js"
import type { Db } from "../db/index.js"
import {
  backups,
  instanceMembers,
  instances,
  permissionGrants,
  type InstanceRow
} from "../db/schema.js"
import { createId } from "../lib/ids.js"
import { ApiError, conflict, notFound, validation } from "../lib/errors.js"
import { ensureInstanceDataDir } from "../lib/instance-data-dir.js"
import type { DockerService } from "./docker.js"
import { getProperties } from "./properties.js"
import { getSettings } from "./settings.js"
import {
  isPaperLikeSoftware,
  parseTickMetrics,
  supportsTickMetrics
} from "./tick-metrics.js"

const SOFTWARE = new Set([
  "VANILLA",
  "PAPER",
  "PURPUR",
  "FABRIC",
  "FORGE",
  "QUILT",
  "SPIGOT"
])

export interface InstanceDto {
  id: string
  name: string
  software: string
  version: string
  mcPort: number
  memory: string
  jvmArgs: string
  status: InstanceRow["status"]
  containerId: string | null
  createdAt: string
  updatedAt: string
  dockerError?: string
  pendingRestart?: boolean
}

function toDto(
  row: InstanceRow,
  extra?: { dockerError?: string; pendingRestart?: boolean }
): InstanceDto {
  return {
    id: row.id,
    name: row.name,
    software: row.software,
    version: row.version,
    mcPort: row.mcPort,
    memory: row.memory,
    jvmArgs: row.jvmArgs ?? "",
    status: row.status,
    containerId: row.containerId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(extra?.dockerError ? { dockerError: extra.dockerError } : {}),
    ...(extra?.pendingRestart ? { pendingRestart: true } : {})
  }
}

/**
 * Sync DB status from Docker.
 *
 * Never auto-delete panel rows: a missed container lookup (rename, filter
 * race, socket blip) used to wipe instances while the world was still up.
 * External `docker rm` → status stopped + containerId cleared; data/ kept.
 * User deletes from the panel when they want the row gone.
 */
async function syncFromDocker(
  db: Db,
  docker: DockerService,
  row: InstanceRow
): Promise<InstanceDto | null> {
  try {
    const live = await docker.inspectStatus(row)

    if (
      live.status !== row.status ||
      live.containerId !== row.containerId
    ) {
      const [updated] = await db
        .update(instances)
        .set({
          status: live.status,
          containerId: live.containerId,
          updatedAt: new Date()
        })
        .where(eq(instances.id, row.id))
        .returning()

      return toDto(updated!, { dockerError: live.dockerError })
    }

    return toDto(row, { dockerError: live.dockerError })
  } catch (error) {
    if (error instanceof ApiError && error.code === "DOCKER_UNAVAILABLE") {
      throw error
    }

    const message = error instanceof Error ? error.message : "Docker sync failed"
    return toDto(row, { dockerError: message })
  }
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await access(target, fsConstants.F_OK)
    return true
  } catch {
    return false
  }
}

function inferSoftwareFromFiles(fileNames: string[]): InstanceRow["software"] {
  const joined = fileNames.join("\n").toLowerCase()
  if (joined.includes("fabric")) return "FABRIC"
  if (joined.includes("quilt")) return "QUILT"
  if (joined.includes("forge") || joined.includes("neoforge")) return "FORGE"
  if (joined.includes("purpur")) return "PURPUR"
  if (joined.includes("paper")) return "PAPER"
  if (joined.includes("spigot")) return "SPIGOT"
  return "VANILLA"
}

/**
 * Re-attach panel rows for world folders still on disk after a false
 * auto-delete (or manual DB wipe). Folder name is the instance id (`inst_…`).
 */
export async function recoverOrphanInstances(
  db: Db,
  docker: DockerService,
  env: Env
): Promise<number> {
  const existing = await db.select({ id: instances.id, mcPort: instances.mcPort }).from(instances)
  const have = new Set(existing.map((row) => row.id))
  const usedPorts = new Set(existing.map((row) => row.mcPort))

  let entries: string[]
  try {
    entries = await readdir(env.DATA_ROOT)
  } catch {
    return 0
  }

  const settings = await getSettings(db, env)
  let recovered = 0
  let nextPort = settings.defaultMcPort

  const takePort = () => {
    while (usedPorts.has(nextPort) && nextPort < 65535) {
      nextPort += 1
    }
    const port = nextPort
    usedPorts.add(port)
    nextPort += 1
    return port
  }

  for (const folder of entries) {
    if (!folder.startsWith("inst_")) {
      continue
    }
    if (have.has(folder)) {
      continue
    }

    const dir = path.join(env.DATA_ROOT, folder)
    const st = await stat(dir).catch(() => null)
    if (!st?.isDirectory()) {
      continue
    }

    if (await pathExists(path.join(dir, ".marcternos-dismissed"))) {
      continue
    }

    const propsPath = path.join(dir, "server.properties")
    const eulaPath = path.join(dir, "eula.txt")
    if (!(await pathExists(propsPath)) && !(await pathExists(eulaPath))) {
      continue
    }

    let levelName = "world"
    try {
      const raw = await readFile(propsPath, "utf8")
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith("#")) continue
        const eqIndex = trimmed.indexOf("=")
        if (eqIndex === -1) continue
        const key = trimmed.slice(0, eqIndex).trim()
        const value = trimmed.slice(eqIndex + 1)
        if (key === "level-name" && value.trim()) {
          levelName = value.trim()
        }
      }
    } catch {
      // keep default
    }

    const files = await readdir(dir).catch(() => [] as string[])
    const software = inferSoftwareFromFiles(files)
    const displayName =
      levelName !== "world" ? levelName : folder.replace(/^inst_/, "world-")
    const mcPort = takePort()
    const now = new Date()

    await db.insert(instances).values({
      id: folder,
      name: displayName,
      software,
      version: (await readInstalledMcVersion(dir)) ?? "26.1",
      memory: settings.defaultMemory,
      jvmArgs: "",
      mcPort,
      status: "stopped",
      containerId: null,
      createdAt: now,
      updatedAt: now
    })

    have.add(folder)
    recovered += 1

    // Attach running/exited container if still present (label / name).
    try {
      const [row] = await db
        .select()
        .from(instances)
        .where(eq(instances.id, folder))
        .limit(1)
      if (row) {
        await syncFromDocker(db, docker, row)
      }
    } catch {
      // Keep recovered row even if Docker sync fails.
    }
  }

  return recovered
}

/** List instances, optionally filtered to visible ids. */
export async function listInstances(
  db: Db,
  docker: DockerService,
  env: Env,
  filter: string[] | "all"
): Promise<InstanceDto[]> {
  // Heal panel rows for worlds that still exist under DATA_ROOT.
  if (filter === "all") {
    try {
      await recoverOrphanInstances(db, docker, env)
    } catch {
      // Listing must not fail because recovery failed.
    }
  }

  const rows =
    filter === "all"
      ? await db.select().from(instances)
      : filter.length === 0
        ? []
        : await db.select().from(instances).where(inArray(instances.id, filter))

  const result: InstanceDto[] = []
  for (const row of rows) {
    const concrete = await persistConcreteVersion(db, env, row)
    try {
      const dto = await syncFromDocker(db, docker, concrete)
      if (dto) {
        result.push(dto)
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === "DOCKER_UNAVAILABLE") {
        result.push(toDto(concrete, { dockerError: error.message }))
        continue
      }
      throw error
    }
  }

  return result
}

/** Reject duplicate instance names so two worlds cannot share the same label. */
async function assertInstanceNameAvailable(
  db: Db,
  name: string,
  excludeId?: string
): Promise<void> {
  const wanted = name.trim().toLowerCase()
  const rows = await db
    .select({ id: instances.id, name: instances.name })
    .from(instances)

  const other = rows.find(
    (row) => row.id !== excludeId && row.name.trim().toLowerCase() === wanted
  )
  if (!other) {
    return
  }

  throw conflict(`Ya existe un mundo llamado «${other.name}». Elige otro nombre.`)
}

/** Reject host ports already claimed by another instance (clearer than Docker bind errors). */
async function assertMcPortAvailable(
  db: Db,
  mcPort: number,
  excludeId?: string
): Promise<void> {
  const rows = await db
    .select({ id: instances.id, name: instances.name, mcPort: instances.mcPort })
    .from(instances)
    .where(eq(instances.mcPort, mcPort))

  const other = rows.find((row) => row.id !== excludeId)
  if (!other) {
    return
  }

  throw conflict(
    `Minecraft port ${mcPort} is already used by «${other.name}» (${other.id}). Choose another host port.`
  )
}

/** Create DB row + data directory; optionally start. */
export async function createInstance(
  db: Db,
  docker: DockerService,
  env: Env,
  body: Record<string, unknown>
): Promise<InstanceDto> {
  const settings = await getSettings(db, env)
  const name = typeof body.name === "string" ? body.name.trim() : ""
  const software =
    typeof body.software === "string" ? body.software.toUpperCase() : "VANILLA"
  const version = typeof body.version === "string" ? body.version.trim() : ""
  const memory =
    typeof body.memory === "string" && body.memory.trim()
      ? body.memory.trim()
      : settings.defaultMemory
  const jvmArgs =
    typeof body.jvmArgs === "string" ? body.jvmArgs.trim() : ""
  const mcPort =
    typeof body.mcPort === "number"
      ? body.mcPort
      : Number(body.mcPort ?? settings.defaultMcPort)
  const shouldStart = body.start === true

  if (!name) {
    throw validation("Name is required")
  }

  await assertInstanceNameAvailable(db, name)

  if (!SOFTWARE.has(software)) {
    throw validation(`Unsupported software: ${software}`)
  }

  if (!version || version.toUpperCase() === "LATEST") {
    throw validation("Elige una versión concreta. LATEST no está permitido.")
  }

  if (!Number.isInteger(mcPort) || mcPort < 1 || mcPort > 65535) {
    throw validation("mcPort must be an integer between 1 and 65535")
  }

  await assertMcPortAvailable(db, mcPort)

  const id = createId("inst")
  const now = new Date()
  const dataDir = path.join(env.DATA_ROOT, id)
  await ensureInstanceDataDir(dataDir)

  const [row] = await db
    .insert(instances)
    .values({
      id,
      name,
      software: software as InstanceRow["software"],
      version,
      memory,
      jvmArgs,
      mcPort,
      status: "stopped",
      containerId: null,
      createdAt: now,
      updatedAt: now
    })
    .returning()

  if (shouldStart) {
    return startInstance(db, docker, env, id)
  }

  return toDto(row!)
}

export async function getInstance(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string
): Promise<InstanceDto> {
  const [row] = await db.select().from(instances).where(eq(instances.id, id)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }

  const concrete = await persistConcreteVersion(db, env, row)

  try {
    const dto = await syncFromDocker(db, docker, concrete)
    if (!dto) {
      throw notFound("Instance not found")
    }
    return dto
  } catch (error) {
    if (error instanceof ApiError && error.code === "DOCKER_UNAVAILABLE") {
      return toDto(concrete, { dockerError: error.message })
    }
    throw error
  }
}

export interface InstanceStatsDto {
  running: boolean
  cpuPercent: number | null
  memoryUsedBytes: number | null
  memoryLimitBytes: number | null
  memoryPercent: number | null
  memoryLabel: string
  resolvedVersion: string | null
  displayVersion: string
  software: string
  mcPort: number
  onlinePlayers: number | null
  worldName: string
  worldSizeBytes: number | null
  worldSizeLabel: string
  /** 1m TPS from RCON `/tps` when the software supports it. */
  tps: number | null
  /** MSPT (ms) from RCON `/mspt` when available. */
  mspt: number | null
  /** Join address host (LAN IP), never the panel DNS name. */
  connectHost: string
  /** ISO timestamp of the current container start, or null when stopped. */
  startedAt: string | null
}

/** Replace a stored LATEST value with the Minecraft version already installed. */
async function persistConcreteVersion(
  db: Db,
  env: Env,
  row: InstanceRow
): Promise<InstanceRow> {
  if (!isLatestVersion(row.version)) {
    return row
  }

  const installed = await readInstalledMcVersion(path.join(env.DATA_ROOT, row.id))
  if (!installed) {
    return row
  }

  const [updated] = await db
    .update(instances)
    .set({ version: installed, updatedAt: new Date() })
    .where(eq(instances.id, row.id))
    .returning()

  return updated ?? { ...row, version: installed }
}

async function readInstalledMcVersion(dir: string): Promise<string | null> {
  let names: string[]
  try {
    names = await readdir(dir)
  } catch {
    return null
  }
  for (const name of names) {
    const fabric = /^fabric-server-mc\.([0-9]+(?:\.[0-9]+)*)-/i.exec(name)
    if (fabric?.[1]) {
      return fabric[1]
    }
    const paper = /^(?:paper|purpur|spigot|forge).+?([0-9]+\.[0-9]+(?:\.[0-9]+)?)/i.exec(
      name
    )
    if (paper?.[1]) {
      return paper[1]
    }
  }
  return null
}

function isLatestVersion(version: string): boolean {
  const v = version.trim().toUpperCase()
  return v === "LATEST" || v === "LATESTRELEASE" || v === ""
}

function formatSizeShort(bytes: number): string {
  if (bytes >= 1024 ** 3) {
    const gb = bytes / 1024 ** 3
    return `${gb >= 10 ? gb.toFixed(0) : gb.toFixed(1)} GB`
  }
  if (bytes >= 1024 ** 2) {
    return `${Math.round(bytes / 1024 ** 2)} MB`
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`
  }
  return `${bytes} B`
}

/** World size walks are expensive on HDD — cache across stats polls. */
const worldSizeCache = new Map<
  string,
  { bytes: number | null; expiresAt: number }
>()
const WORLD_SIZE_TTL_MS = 90_000

async function directorySizeBytesCached(
  cacheKey: string,
  dirPath: string
): Promise<number | null> {
  const hit = worldSizeCache.get(cacheKey)
  if (hit && hit.expiresAt > Date.now()) {
    return hit.bytes
  }
  const bytes = await directorySizeBytes(dirPath)
  worldSizeCache.set(cacheKey, {
    bytes,
    expiresAt: Date.now() + WORLD_SIZE_TTL_MS
  })
  return bytes
}

async function directorySizeBytes(dirPath: string): Promise<number | null> {
  try {
    const info = await stat(dirPath)
    if (!info.isDirectory()) {
      return info.size
    }

    let total = 0
    const stack = [dirPath]
    while (stack.length > 0) {
      const current = stack.pop()!
      const entries = await readdir(current, { withFileTypes: true })
      for (const entry of entries) {
        const full = path.join(current, entry.name)
        if (entry.isDirectory()) {
          stack.push(full)
        } else if (entry.isFile()) {
          const fileStat = await stat(full)
          total += fileStat.size
        }
      }
    }
    return total
  } catch {
    return null
  }
}

/** Live CPU/RAM + resolved MC version + world size for the dashboard. */
export async function getInstanceStats(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string
): Promise<InstanceStatsDto> {
  const [row] = await db.select().from(instances).where(eq(instances.id, id)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }

  const stats = await docker.getStats(row)
  const configured = row.version.trim()
  const installed = await readInstalledMcVersion(path.join(env.DATA_ROOT, id))
  const displayVersion =
    stats.resolvedVersion ||
    installed ||
    (isLatestVersion(configured) ? "—" : configured)

  const { properties } = await getProperties(db, env, id)
  const worldName = (properties["level-name"] || "world").trim() || "world"
  const worldPath = path.join(env.DATA_ROOT, id, worldName)
  const worldSizeBytes = await directorySizeBytesCached(
    `${id}:${worldName}`,
    worldPath
  )

  let tps: number | null = null
  let mspt: number | null = null
  if (stats.running && supportsTickMetrics(row.software)) {
    // One RCON probe only — saves CPU vs dual tps+mspt every poll.
    if (isPaperLikeSoftware(row.software)) {
      const tpsOut = await docker.execRcon(row, "tps").catch(() => "")
      ;({ tps, mspt } = parseTickMetrics(tpsOut))
      if (tps != null && mspt == null && tps > 0) {
        mspt = Math.round((1000 / Math.min(tps, 20)) * 10) / 10
      }
    } else {
      const tickOut = await docker.execRcon(row, "tick query").catch(() => "")
      ;({ tps, mspt } = parseTickMetrics(tickOut))
    }
  }

  return {
    running: stats.running,
    cpuPercent: stats.cpuPercent,
    memoryUsedBytes: stats.memoryUsedBytes,
    memoryLimitBytes: stats.memoryLimitBytes,
    memoryPercent: stats.memoryPercent,
    memoryLabel: stats.running
      ? [
          stats.memoryUsedBytes != null
            ? formatSizeShort(stats.memoryUsedBytes)
            : null,
          stats.memoryLimitBytes != null
            ? formatSizeShort(stats.memoryLimitBytes)
            : row.memory
        ]
          .filter(Boolean)
          .join(" / ")
      : row.memory,
    resolvedVersion: stats.resolvedVersion,
    displayVersion,
    software: row.software,
    mcPort: row.mcPort,
    onlinePlayers: null,
    worldName,
    worldSizeBytes,
    worldSizeLabel:
      worldSizeBytes != null ? formatSizeShort(worldSizeBytes) : "—",
    tps,
    mspt,
    connectHost: env.MC_CONNECT_HOST.trim(),
    startedAt: stats.startedAt
  }
}

/** Update instance runtime config; applied on next start (container recreate). */
export async function updateInstance(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string,
  body: Record<string, unknown>
): Promise<InstanceDto> {
  const [row] = await db.select().from(instances).where(eq(instances.id, id)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }

  const patch: Partial<InstanceRow> = { updatedAt: new Date() }

  if (typeof body.name === "string") {
    const name = body.name.trim()
    if (!name) {
      throw validation("Name is required")
    }
    await assertInstanceNameAvailable(db, name, id)
    patch.name = name
  }

  if (typeof body.software === "string") {
    const software = body.software.toUpperCase()
    if (!SOFTWARE.has(software)) {
      throw validation(`Unsupported software: ${software}`)
    }
    patch.software = software as InstanceRow["software"]
  }

  if (typeof body.version === "string" && body.version.trim()) {
    const version = body.version.trim()
    if (isLatestVersion(version)) {
      throw validation("Elige una versión concreta. LATEST no está permitido.")
    }
    patch.version = version
  }

  if (typeof body.memory === "string" && body.memory.trim()) {
    patch.memory = body.memory.trim()
  }

  if (typeof body.jvmArgs === "string") {
    patch.jvmArgs = body.jvmArgs.trim()
  }

  if (body.mcPort !== undefined) {
    const mcPort =
      typeof body.mcPort === "number" ? body.mcPort : Number(body.mcPort)
    if (!Number.isInteger(mcPort) || mcPort < 1 || mcPort > 65535) {
      throw validation("mcPort must be an integer between 1 and 65535")
    }
    await assertMcPortAvailable(db, mcPort, id)
    patch.mcPort = mcPort
  }

  const [updated] = await db
    .update(instances)
    .set(patch)
    .where(eq(instances.id, id))
    .returning()

  const live = await syncFromDocker(db, docker, updated!)
  if (!live) {
    throw notFound("Instance not found")
  }
  const pendingRestart = live.status === "running" || live.status === "starting"

  // Drop stopped container so next start picks up new env/ports/memory.
  if (!pendingRestart) {
    try {
      await docker.removeContainer(updated!)
      await db
        .update(instances)
        .set({ containerId: null, updatedAt: new Date() })
        .where(eq(instances.id, id))
      const refreshed = await getInstance(db, docker, env, id)
      return { ...refreshed, pendingRestart: false }
    } catch (error) {
      if (!(error instanceof ApiError && error.code === "DOCKER_UNAVAILABLE")) {
        // keep config saved even if docker cleanup fails
        return toDto(updated!, {
          dockerError: error instanceof Error ? error.message : "Docker cleanup failed",
          pendingRestart: false
        })
      }
    }
  }

  return { ...live, pendingRestart }
}

export async function startInstance(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string
): Promise<InstanceDto> {
  const [row] = await db.select().from(instances).where(eq(instances.id, id)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }

  const settings = await getSettings(db, env)
  const concrete = await persistConcreteVersion(db, env, row)

  // Fix mode 000 / root-only dirs before itzg tries to write eula.txt.
  await ensureInstanceDataDir(path.join(env.DATA_ROOT, id))

  await db
    .update(instances)
    .set({ status: "starting", updatedAt: new Date() })
    .where(eq(instances.id, id))

  try {
    const live = await docker.startInstance(concrete, { image: settings.mcImage })
    const [updated] = await db
      .update(instances)
      .set({
        status: live.status,
        containerId: live.containerId,
        updatedAt: new Date()
      })
      .where(eq(instances.id, id))
      .returning()

    return toDto(updated!)
  } catch (error) {
    await db
      .update(instances)
      .set({ status: "error", updatedAt: new Date() })
      .where(eq(instances.id, id))
    throw error
  }
}

export async function stopInstance(
  db: Db,
  docker: DockerService,
  id: string
): Promise<InstanceDto> {
  const [row] = await db.select().from(instances).where(eq(instances.id, id)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }

  await db
    .update(instances)
    .set({ status: "stopping", updatedAt: new Date() })
    .where(eq(instances.id, id))

  try {
    const live = await docker.stopInstance(row)
    const [updated] = await db
      .update(instances)
      .set({
        status: live.status,
        containerId: live.containerId,
        updatedAt: new Date()
      })
      .where(eq(instances.id, id))
      .returning()

    return toDto(updated!)
  } catch (error) {
    await db
      .update(instances)
      .set({ status: "error", updatedAt: new Date() })
      .where(eq(instances.id, id))
    throw error
  }
}

/** Stop then start; if already stopped, only start. Reuses stop/start for status coherence. */
export async function restartInstance(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string
): Promise<InstanceDto> {
  const [row] = await db.select().from(instances).where(eq(instances.id, id)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }

  let status = row.status
  try {
    const synced = await syncFromDocker(db, docker, row)
    if (!synced) {
      throw notFound("Instance not found")
    }
    status = synced.status
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "DOCKER_UNAVAILABLE")) {
      throw error
    }
    // Proceed with DB status; stop/start will surface docker errors
  }

  if (status !== "stopped") {
    await stopInstance(db, docker, id)
  }

  return startInstance(db, docker, env, id)
}

export async function deleteInstance(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string,
  wipe: boolean
): Promise<void> {
  const [row] = await db.select().from(instances).where(eq(instances.id, id)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }

  try {
    await docker.removeContainer(row)
  } catch {
    // Panel delete must succeed even if the MC container is already gone
    // or Docker returns a transient inspect/remove error.
  }

  // Clear dependents first — older NAS schemas may lack ON DELETE CASCADE.
  await db.delete(backups).where(eq(backups.instanceId, id))
  await db.delete(instanceMembers).where(eq(instanceMembers.instanceId, id))
  await db.delete(permissionGrants).where(eq(permissionGrants.instanceId, id))

  await db.delete(instances).where(eq(instances.id, id))

  const dataDir = path.join(env.DATA_ROOT, id)
  if (wipe) {
    try {
      await rm(dataDir, { recursive: true, force: true })
    } catch {
      // Row is gone; leftover files can be cleaned manually on the NAS.
    }
  } else {
    try {
      await writeFile(path.join(dataDir, ".marcternos-dismissed"), "1", "utf8")
    } catch {
      // Without the marker, the next list could reattach this folder.
    }
  }
}
