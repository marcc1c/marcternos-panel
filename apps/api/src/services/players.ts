import { readFile, writeFile, mkdir } from "node:fs/promises"
import path from "node:path"
import { eq } from "drizzle-orm"
import type { Db } from "../db/index.js"
import { instances, type InstanceRow } from "../db/schema.js"
import type { Env } from "../env.js"
import { ApiError, notFound, validation } from "../lib/errors.js"
import type { DockerService } from "./docker.js"

type PlayerListFile = Array<Record<string, unknown>>

async function requireInstance(db: Db, id: string) {
  const [row] = await db.select().from(instances).where(eq(instances.id, id)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }
  return row
}

function dataFile(env: Env, id: string, name: string) {
  return path.join(env.DATA_ROOT, id, name)
}

async function readNameList(
  env: Env,
  id: string,
  fileName: string,
  nameKey = "name"
): Promise<string[]> {
  try {
    const raw = await readFile(dataFile(env, id, fileName), "utf8")
    const parsed = JSON.parse(raw) as PlayerListFile
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed
      .map((entry) => {
        const value = entry[nameKey]
        return typeof value === "string" ? value : null
      })
      .filter((value): value is string => Boolean(value))
  } catch {
    return []
  }
}

async function writeNameList(
  env: Env,
  id: string,
  fileName: string,
  names: string[],
  extra: (name: string) => Record<string, unknown> = () => ({})
): Promise<void> {
  const filePath = dataFile(env, id, fileName)
  await mkdir(path.dirname(filePath), { recursive: true })
  const payload = names.map((name) => ({
    uuid: "00000000-0000-0000-0000-000000000000",
    name,
    ...extra(name)
  }))
  await writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8")
}

function parseOnlineFromList(output: string): string[] {
  // "There are 2 of a max of 20 players online: Steve, Alex"
  const match = /online:\s*(.*)$/i.exec(output.trim())
  if (!match) {
    if (/There are 0 /i.test(output)) {
      return []
    }
    return []
  }
  const rest = match[1].trim()
  if (!rest) {
    return []
  }
  return rest.split(",").map((part) => part.trim()).filter(Boolean)
}

async function isRunning(docker: DockerService, row: InstanceRow): Promise<boolean> {
  try {
    const live = await docker.inspectStatus(row)
    return live.status === "running"
  } catch {
    return false
  }
}

async function runOrMutate(
  docker: DockerService,
  row: InstanceRow,
  env: Env,
  rconCommand: string,
  offlineMutate: () => Promise<void>
): Promise<{ mode: "rcon" | "file"; output?: string }> {
  if (await isRunning(docker, row)) {
    try {
      const output = await docker.execRcon(row, rconCommand)
      return { mode: "rcon", output }
    } catch (error) {
      if (error instanceof ApiError && error.code === "DOCKER_UNAVAILABLE") {
        await offlineMutate()
        return { mode: "file" }
      }
      throw error
    }
  }

  await offlineMutate()
  return { mode: "file" }
}

function requireName(body: Record<string, unknown>): string {
  const name = typeof body.name === "string" ? body.name.trim() : ""
  if (!name) {
    throw validation("Player name is required")
  }
  return name
}

export async function listPlayers(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string
) {
  const row = await requireInstance(db, id)
  const [ops, whitelist, banned] = await Promise.all([
    readNameList(env, id, "ops.json"),
    readNameList(env, id, "whitelist.json"),
    readNameList(env, id, "banned-players.json")
  ])

  let online: string[] = []
  let onlineSource: "rcon" | "unavailable" = "unavailable"

  if (await isRunning(docker, row)) {
    try {
      const output = await docker.execRcon(row, "list")
      online = parseOnlineFromList(output)
      onlineSource = "rcon"
    } catch {
      onlineSource = "unavailable"
    }
  }

  return { online, ops, whitelist, banned, onlineSource }
}

export async function opPlayer(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string,
  body: Record<string, unknown>
) {
  const row = await requireInstance(db, id)
  const name = requireName(body)
  const result = await runOrMutate(docker, row, env, `op ${name}`, async () => {
    const current = await readNameList(env, id, "ops.json")
    if (!current.includes(name)) {
      await writeNameList(env, id, "ops.json", [...current, name], () => ({
        level: 4,
        bypassesPlayerLimit: false
      }))
    }
  })
  return { ok: true, ...result }
}

export async function deopPlayer(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string,
  body: Record<string, unknown>
) {
  const row = await requireInstance(db, id)
  const name = requireName(body)
  const result = await runOrMutate(docker, row, env, `deop ${name}`, async () => {
    const current = await readNameList(env, id, "ops.json")
    await writeNameList(
      env,
      id,
      "ops.json",
      current.filter((item) => item.toLowerCase() !== name.toLowerCase()),
      () => ({ level: 4, bypassesPlayerLimit: false })
    )
  })
  return { ok: true, ...result }
}

export async function whitelistAdd(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string,
  body: Record<string, unknown>
) {
  const row = await requireInstance(db, id)
  const name = requireName(body)
  const result = await runOrMutate(
    docker,
    row,
    env,
    `whitelist add ${name}`,
    async () => {
      const current = await readNameList(env, id, "whitelist.json")
      if (!current.includes(name)) {
        await writeNameList(env, id, "whitelist.json", [...current, name])
      }
    }
  )
  return { ok: true, ...result }
}

export async function whitelistRemove(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string,
  body: Record<string, unknown>
) {
  const row = await requireInstance(db, id)
  const name = requireName(body)
  const result = await runOrMutate(
    docker,
    row,
    env,
    `whitelist remove ${name}`,
    async () => {
      const current = await readNameList(env, id, "whitelist.json")
      await writeNameList(
        env,
        id,
        "whitelist.json",
        current.filter((item) => item.toLowerCase() !== name.toLowerCase())
      )
    }
  )
  return { ok: true, ...result }
}

export async function banPlayer(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string,
  body: Record<string, unknown>
) {
  const row = await requireInstance(db, id)
  const name = requireName(body)
  const reason =
    typeof body.reason === "string" && body.reason.trim()
      ? body.reason.trim()
      : "Banned by marcternos"
  const result = await runOrMutate(
    docker,
    row,
    env,
    `ban ${name} ${reason}`,
    async () => {
      const current = await readNameList(env, id, "banned-players.json")
      if (!current.map((n) => n.toLowerCase()).includes(name.toLowerCase())) {
        const filePath = dataFile(env, id, "banned-players.json")
        let existing: PlayerListFile = []
        try {
          existing = JSON.parse(await readFile(filePath, "utf8")) as PlayerListFile
          if (!Array.isArray(existing)) {
            existing = []
          }
        } catch {
          existing = []
        }
        existing.push({
          uuid: "00000000-0000-0000-0000-000000000000",
          name,
          created: new Date().toISOString(),
          source: "marcternos",
          expires: "forever",
          reason
        })
        await mkdir(path.dirname(filePath), { recursive: true })
        await writeFile(filePath, `${JSON.stringify(existing, null, 2)}\n`, "utf8")
      }
    }
  )
  return { ok: true, ...result }
}

export async function pardonPlayer(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string,
  body: Record<string, unknown>
) {
  const row = await requireInstance(db, id)
  const name = requireName(body)
  const result = await runOrMutate(docker, row, env, `pardon ${name}`, async () => {
    const filePath = dataFile(env, id, "banned-players.json")
    let existing: PlayerListFile = []
    try {
      existing = JSON.parse(await readFile(filePath, "utf8")) as PlayerListFile
      if (!Array.isArray(existing)) {
        existing = []
      }
    } catch {
      existing = []
    }
    const filtered = existing.filter((entry) => {
      const value = entry.name
      return !(typeof value === "string" && value.toLowerCase() === name.toLowerCase())
    })
    await mkdir(path.dirname(filePath), { recursive: true })
    await writeFile(filePath, `${JSON.stringify(filtered, null, 2)}\n`, "utf8")
  })
  return { ok: true, ...result }
}
