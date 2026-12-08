import { mkdir, rm } from "node:fs/promises"
import path from "node:path"
import { eq, inArray } from "drizzle-orm"
import type { Env } from "../env.js"
import type { Db } from "../db/index.js"
import { instances, type InstanceRow } from "../db/schema.js"
import { createId } from "../lib/ids.js"
import { ApiError, notFound, validation } from "../lib/errors.js"
import type { DockerService } from "./docker.js"
import { getSettings } from "./settings.js"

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
  status: InstanceRow["status"]
  containerId: string | null
  createdAt: string
  updatedAt: string
  dockerError?: string
}

function toDto(row: InstanceRow, extra?: { dockerError?: string }): InstanceDto {
  return {
    id: row.id,
    name: row.name,
    software: row.software,
    version: row.version,
    mcPort: row.mcPort,
    memory: row.memory,
    status: row.status,
    containerId: row.containerId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(extra?.dockerError ? { dockerError: extra.dockerError } : {})
  }
}

async function syncFromDocker(
  db: Db,
  docker: DockerService,
  row: InstanceRow
): Promise<InstanceDto> {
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

/** List instances, optionally filtered to visible ids. */
export async function listInstances(
  db: Db,
  docker: DockerService,
  filter: string[] | "all"
): Promise<InstanceDto[]> {
  const rows =
    filter === "all"
      ? await db.select().from(instances)
      : filter.length === 0
        ? []
        : await db.select().from(instances).where(inArray(instances.id, filter))

  const result: InstanceDto[] = []
  for (const row of rows) {
    try {
      result.push(await syncFromDocker(db, docker, row))
    } catch (error) {
      if (error instanceof ApiError && error.code === "DOCKER_UNAVAILABLE") {
        result.push(toDto(row, { dockerError: error.message }))
        continue
      }
      throw error
    }
  }

  return result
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
  const version = typeof body.version === "string" ? body.version : "LATEST"
  const memory =
    typeof body.memory === "string" && body.memory.trim()
      ? body.memory.trim()
      : settings.defaultMemory
  const mcPort =
    typeof body.mcPort === "number"
      ? body.mcPort
      : Number(body.mcPort ?? settings.defaultMcPort)
  const shouldStart = body.start === true

  if (!name) {
    throw validation("Name is required")
  }

  if (!SOFTWARE.has(software)) {
    throw validation(`Unsupported software: ${software}`)
  }

  if (!Number.isInteger(mcPort) || mcPort < 1 || mcPort > 65535) {
    throw validation("mcPort must be an integer between 1 and 65535")
  }

  const id = createId("inst")
  const now = new Date()
  const dataDir = path.join(env.DATA_ROOT, id)
  await mkdir(dataDir, { recursive: true })

  const [row] = await db
    .insert(instances)
    .values({
      id,
      name,
      software: software as InstanceRow["software"],
      version,
      memory,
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
  id: string
): Promise<InstanceDto> {
  const [row] = await db.select().from(instances).where(eq(instances.id, id)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }

  try {
    return await syncFromDocker(db, docker, row)
  } catch (error) {
    if (error instanceof ApiError && error.code === "DOCKER_UNAVAILABLE") {
      return toDto(row, { dockerError: error.message })
    }
    throw error
  }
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

  await db
    .update(instances)
    .set({ status: "starting", updatedAt: new Date() })
    .where(eq(instances.id, id))

  try {
    const live = await docker.startInstance(row, { image: settings.mcImage })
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
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "DOCKER_UNAVAILABLE")) {
      throw error
    }
  }

  await db.delete(instances).where(eq(instances.id, id))

  if (wipe) {
    await rm(path.join(env.DATA_ROOT, id), { recursive: true, force: true })
  }
}
