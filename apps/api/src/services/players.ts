import { access, readFile, writeFile, mkdir } from "node:fs/promises"
import path from "node:path"
import { eq } from "drizzle-orm"
import nbt from "prismarine-nbt"
import type { Db } from "../db/index.js"
import { instances, type InstanceRow } from "../db/schema.js"
import type { Env } from "../env.js"
import { ensureMcWritable } from "../lib/instance-data-dir.js"
import { ApiError, notFound, validation } from "../lib/errors.js"
import type { DockerService } from "./docker.js"

type PlayerListFile = Array<Record<string, unknown>>

const BAN_IP_CACHE_FILENAME = "ban-ip-cache.json"

/** Unified player card summary for list + detail endpoints. */
export interface PlayerSummary {
  name: string
  online: boolean
  op: boolean
  whitelisted: boolean
  bannedUuid: boolean
  bannedIp: boolean
}

/** Connected first, then OP, then case-insensitive name. */
export function comparePlayerSummaries(
  a: Pick<PlayerSummary, "name" | "op" | "online">,
  b: Pick<PlayerSummary, "name" | "op" | "online">
): number {
  if (a.online !== b.online) {
    return a.online ? -1 : 1
  }
  if (a.op !== b.op) {
    return a.op ? -1 : 1
  }
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
}

export function sortPlayerSummaries<
  T extends Pick<PlayerSummary, "name" | "op" | "online">
>(players: T[]): T[] {
  return [...players].sort(comparePlayerSummaries)
}

/** Player detail including optional NBT location. */
export interface PlayerDetail extends PlayerSummary {
  uuid: string | null
  location: { x: number; y: number; z: number } | null
  dimension: string | null
}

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

/** Write under DATA_ROOT/<id> with mode/owner usable by itzg (uid 1000). */
async function writeInstanceJson(filePath: string, payload: unknown): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true })
  await writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8")
  await ensureMcWritable(path.dirname(filePath))
  await ensureMcWritable(filePath)
}

function nameKey(name: string): string {
  return name.toLowerCase()
}

async function readJsonArray(env: Env, id: string, fileName: string): Promise<PlayerListFile> {
  try {
    const raw = await readFile(dataFile(env, id, fileName), "utf8")
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as PlayerListFile) : []
  } catch {
    return []
  }
}

async function readNameList(
  env: Env,
  id: string,
  fileName: string,
  key = "name"
): Promise<string[]> {
  const parsed = await readJsonArray(env, id, fileName)
  return parsed
    .map((entry) => {
      const value = entry[key]
      return typeof value === "string" ? value : null
    })
    .filter((value): value is string => Boolean(value))
}

async function writeNameList(
  env: Env,
  id: string,
  fileName: string,
  names: string[],
  extra: (name: string) => Record<string, unknown> = () => ({})
): Promise<void> {
  const filePath = dataFile(env, id, fileName)
  const payload = names.map((name) => ({
    uuid: "00000000-0000-0000-0000-000000000000",
    name,
    ...extra(name)
  }))
  await writeInstanceJson(filePath, payload)
}

function parseOnlineFromList(output: string): string[] {
  const match = /online:\s*(.*)$/i.exec(output.trim())
  if (!match) {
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

function optionalReason(body: Record<string, unknown>, fallback: string): string {
  return typeof body.reason === "string" && body.reason.trim()
    ? body.reason.trim()
    : fallback
}

function looksLikeIp(value: string): boolean {
  return value.includes(".")
}

async function readBanIpCache(env: Env, id: string): Promise<Record<string, string>> {
  try {
    const raw = await readFile(dataFile(env, id, BAN_IP_CACHE_FILENAME), "utf8")
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {}
    }
    const result: Record<string, string> = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "string" && value) {
        result[nameKey(key)] = value
      }
    }
    return result
  } catch {
    return {}
  }
}

async function writeBanIpCache(
  env: Env,
  id: string,
  cache: Record<string, string>
): Promise<void> {
  const filePath = dataFile(env, id, BAN_IP_CACHE_FILENAME)
  await writeInstanceJson(filePath, cache)
}

async function setBanIpCacheEntry(
  env: Env,
  id: string,
  name: string,
  ip: string
): Promise<void> {
  const cache = await readBanIpCache(env, id)
  cache[nameKey(name)] = ip
  await writeBanIpCache(env, id, cache)
}

async function clearBanIpCacheForIp(env: Env, id: string, ip: string, name?: string): Promise<void> {
  const cache = await readBanIpCache(env, id)
  for (const key of Object.keys(cache)) {
    if (cache[key] === ip) {
      delete cache[key]
    }
  }
  if (name) {
    delete cache[nameKey(name)]
  }
  await writeBanIpCache(env, id, cache)
}

async function readBannedIps(env: Env, id: string): Promise<string[]> {
  const entries = await readJsonArray(env, id, "banned-ips.json")
  return entries
    .map((entry) => (typeof entry.ip === "string" ? entry.ip : null))
    .filter((value): value is string => Boolean(value))
}

function namesFromBannedIps(
  entries: PlayerListFile,
  cache: Record<string, string>
): string[] {
  const names: string[] = []
  for (const entry of entries) {
    if (typeof entry.name === "string" && entry.name) {
      names.push(entry.name)
      continue
    }
    const ip = typeof entry.ip === "string" ? entry.ip : null
    if (!ip) {
      continue
    }
    for (const [name, mappedIp] of Object.entries(cache)) {
      if (mappedIp === ip) {
        names.push(name)
      }
    }
  }
  return names
}

export function buildPlayerSummaries(input: {
  online: string[]
  ops: string[]
  whitelist: string[]
  banned: string[]
  bannedIpNames: string[]
  /** Names from usercache.json — players who have joined before. */
  known: string[]
}): PlayerSummary[] {
  const byKey = new Map<string, string>()
  const addName = (name: string) => {
    const key = nameKey(name)
    if (!byKey.has(key)) {
      byKey.set(key, name)
    }
  }

  for (const name of input.online) addName(name)
  for (const name of input.known) addName(name)
  for (const name of input.ops) addName(name)
  for (const name of input.whitelist) addName(name)
  for (const name of input.banned) addName(name)
  for (const name of input.bannedIpNames) addName(name)

  const onlineSet = new Set(input.online.map(nameKey))
  const opSet = new Set(input.ops.map(nameKey))
  const wlSet = new Set(input.whitelist.map(nameKey))
  const bannedSet = new Set(input.banned.map(nameKey))
  const bannedIpSet = new Set(input.bannedIpNames.map(nameKey))

  const players = [...byKey.entries()].map(([key, name]) => ({
    name,
    online: onlineSet.has(key),
    op: opSet.has(key),
    whitelisted: wlSet.has(key),
    bannedUuid: bannedSet.has(key),
    bannedIp: bannedIpSet.has(key)
  }))

  return sortPlayerSummaries(players)
}

async function resolveUuid(env: Env, id: string, playerName: string): Promise<string | null> {
  const cache = await readJsonArray(env, id, "usercache.json")
  const entry = cache.find((item) => {
    const value = item.name
    return typeof value === "string" && nameKey(value) === nameKey(playerName)
  })
  return typeof entry?.uuid === "string" ? entry.uuid : null
}

async function readLevelName(env: Env, id: string): Promise<string> {
  try {
    const raw = await readFile(dataFile(env, id, "server.properties"), "utf8")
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
      if (key === "level-name") {
        const value = trimmed.slice(eqIndex + 1).trim()
        return value || "world"
      }
    }
  } catch {
    // default below
  }
  return "world"
}

function toNum(value: unknown): number {
  if (value && typeof value === "object" && "value" in value) {
    return Number((value as { value: unknown }).value)
  }
  return Number(value)
}

function toStr(value: unknown): string {
  if (value && typeof value === "object" && "value" in value) {
    return String((value as { value: unknown }).value)
  }
  return String(value)
}

function normalizeDimension(raw: string): string {
  const val = raw.toLowerCase()
  if (val.includes("nether") || val === "-1") {
    return "minecraft:the_nether"
  }
  if (val.includes("end") || val === "1") {
    return "minecraft:the_end"
  }
  if (val.includes("overworld") || val === "0") {
    return "minecraft:overworld"
  }
  return raw
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

async function findPlayerdataPath(
  env: Env,
  id: string,
  uuid: string
): Promise<string | null> {
  const undashed = uuid.replace(/-/g, "")
  const files = [`${uuid}.dat`, `${undashed}.dat`]
  const levelName = await readLevelName(env, id)
  const dirs = [
    path.join(env.DATA_ROOT, id, levelName, "playerdata"),
    path.join(env.DATA_ROOT, id, "world", "playerdata")
  ]

  for (const dir of dirs) {
    for (const file of files) {
      const fullPath = path.join(dir, file)
      if (await fileExists(fullPath)) {
        return fullPath
      }
    }
  }
  return null
}

async function readLocationFromNbt(
  env: Env,
  id: string,
  playerName: string
): Promise<{ location: { x: number; y: number; z: number }; dimension: string } | null> {
  try {
    const uuid = await resolveUuid(env, id, playerName)
    if (!uuid) {
      return null
    }
    const playerdataPath = await findPlayerdataPath(env, id, uuid)
    if (!playerdataPath) {
      return null
    }

    const buf = await readFile(playerdataPath)
    const { parsed } = await nbt.parse(buf)
    const simple = nbt.simplify(parsed) as Record<string, unknown>

    const pos = simple.Pos
    if (!Array.isArray(pos) || pos.length < 3) {
      return null
    }

    const location = {
      x: Math.floor(toNum(pos[0])),
      y: Math.floor(toNum(pos[1])),
      z: Math.floor(toNum(pos[2]))
    }

    let dimension = "minecraft:overworld"
    const dimKeys = ["Dimension", "dimension", "World", "world", "Dim", "dim"]
    for (const key of dimKeys) {
      if (simple[key] !== undefined) {
        dimension = normalizeDimension(toStr(simple[key]))
        break
      }
    }

    return { location, dimension }
  } catch {
    return null
  }
}

function findSummary(players: PlayerSummary[], name: string): PlayerSummary | null {
  return players.find((player) => nameKey(player.name) === nameKey(name)) ?? null
}

/**
 * List players with legacy arrays plus unified PlayerSummary cards.
 */
export async function listPlayers(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string
) {
  const row = await requireInstance(db, id)
  const [ops, whitelist, banned, bannedIpEntries, banIpCache, known] =
    await Promise.all([
      readNameList(env, id, "ops.json"),
      readNameList(env, id, "whitelist.json"),
      readNameList(env, id, "banned-players.json"),
      readJsonArray(env, id, "banned-ips.json"),
      readBanIpCache(env, id),
      readNameList(env, id, "usercache.json")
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

  const bannedIpNames = namesFromBannedIps(bannedIpEntries, banIpCache)
  const players = buildPlayerSummaries({
    online,
    known,
    ops,
    whitelist,
    banned,
    bannedIpNames
  })

  return { online, ops, whitelist, banned, onlineSource, players }
}

/**
 * Player detail with flags and optional NBT location.
 */
export async function getPlayerDetail(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string,
  nameParam: string
): Promise<PlayerDetail> {
  const name = nameParam.trim()
  if (!name) {
    throw validation("Player name is required")
  }

  const listed = await listPlayers(db, docker, env, id)
  const summary =
    findSummary(listed.players, name) ??
    ({
      name,
      online: false,
      op: false,
      whitelisted: false,
      bannedUuid: false,
      bannedIp: false
    } satisfies PlayerSummary)

  const uuid = await resolveUuid(env, id, summary.name)
  const nbtInfo = await readLocationFromNbt(env, id, summary.name)

  return {
    ...summary,
    uuid,
    location: nbtInfo?.location ?? null,
    dimension: nbtInfo?.dimension ?? null
  }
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
      current.filter((item) => nameKey(item) !== nameKey(name)),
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
        current.filter((item) => nameKey(item) !== nameKey(name))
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
  const reason = optionalReason(body, "Banned by marcternos")
  const result = await runOrMutate(
    docker,
    row,
    env,
    `ban ${name} ${reason}`,
    async () => {
      const current = await readNameList(env, id, "banned-players.json")
      if (current.map(nameKey).includes(nameKey(name))) {
        return
      }
      const filePath = dataFile(env, id, "banned-players.json")
      const existing = await readJsonArray(env, id, "banned-players.json")
      // TODO(improve): offline ban writes a placeholder UUID; resolve real UUID
      // from usercache/playerdata when available so banned-players.json is accurate.
      existing.push({
        uuid: "00000000-0000-0000-0000-000000000000",
        name,
        created: new Date().toISOString(),
        source: "marcternos",
        expires: "forever",
        reason
      })
      await writeInstanceJson(filePath, existing)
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
    const existing = await readJsonArray(env, id, "banned-players.json")
    const filtered = existing.filter((entry) => {
      const value = entry.name
      return !(typeof value === "string" && nameKey(value) === nameKey(name))
    })
    await writeInstanceJson(filePath, filtered)
  })
  return { ok: true, ...result }
}

/**
 * Kick a player via RCON. Fails if the instance is stopped.
 */
export async function kickPlayer(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string,
  body: Record<string, unknown>
) {
  const row = await requireInstance(db, id)
  const name = requireName(body)
  const reason = optionalReason(body, "Kicked by marcternos")

  if (!(await isRunning(docker, row))) {
    throw validation("Instance must be running to kick a player")
  }

  const output = await docker.execRcon(row, `kick ${name} ${reason}`)
  return { ok: true, mode: "rcon" as const, output }
}

async function resolveBanIpTarget(
  env: Env,
  id: string,
  body: Record<string, unknown>
): Promise<{ ip: string; name?: string }> {
  const ipRaw = typeof body.ip === "string" ? body.ip.trim() : ""
  const nameRaw = typeof body.name === "string" ? body.name.trim() : ""

  if (ipRaw) {
    if (!looksLikeIp(ipRaw)) {
      throw validation("ip must look like an IPv4 address")
    }
    return { ip: ipRaw, name: nameRaw || undefined }
  }

  if (!nameRaw) {
    throw validation("Provide ip, or name with a cached IP mapping")
  }

  const cache = await readBanIpCache(env, id)
  const cached = cache[nameKey(nameRaw)]
  if (!cached) {
    throw validation(
      "IP not found for that name. Provide ip explicitly, or ban-ip after a prior mapped ban."
    )
  }
  return { ip: cached, name: nameRaw }
}

async function resolvePardonIpTarget(
  env: Env,
  id: string,
  body: Record<string, unknown>
): Promise<{ ip: string; name?: string }> {
  const ipRaw = typeof body.ip === "string" ? body.ip.trim() : ""
  const nameRaw = typeof body.name === "string" ? body.name.trim() : ""

  if (ipRaw) {
    if (!looksLikeIp(ipRaw)) {
      throw validation("ip must look like an IPv4 address")
    }
    return { ip: ipRaw, name: nameRaw || undefined }
  }

  if (!nameRaw) {
    throw validation("Provide ip or name")
  }

  if (looksLikeIp(nameRaw)) {
    return { ip: nameRaw }
  }

  const cache = await readBanIpCache(env, id)
  const cached = cache[nameKey(nameRaw)]
  if (!cached) {
    throw validation("No IP mapping found for that name; provide ip")
  }
  return { ip: cached, name: nameRaw }
}

async function mutateBannedIpsAdd(
  env: Env,
  id: string,
  ip: string,
  reason: string
): Promise<void> {
  const filePath = dataFile(env, id, "banned-ips.json")
  const existing = await readJsonArray(env, id, "banned-ips.json")
  if (existing.some((entry) => entry.ip === ip)) {
    return
  }
  existing.push({
    ip,
    created: new Date().toISOString(),
    source: "marcternos",
    expires: "forever",
    reason
  })
  await writeInstanceJson(filePath, existing)
}

async function mutateBannedIpsRemove(env: Env, id: string, ip: string): Promise<void> {
  const filePath = dataFile(env, id, "banned-ips.json")
  const existing = await readJsonArray(env, id, "banned-ips.json")
  const filtered = existing.filter((entry) => entry.ip !== ip)
  await writeInstanceJson(filePath, filtered)
}

/**
 * Ban an IP via RCON or banned-ips.json. Updates ban-ip-cache when name given.
 */
export async function banIpPlayer(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string,
  body: Record<string, unknown>
) {
  const row = await requireInstance(db, id)
  const { ip, name } = await resolveBanIpTarget(env, id, body)
  const reason = optionalReason(body, "Banned by marcternos")

  const result = await runOrMutate(
    docker,
    row,
    env,
    `ban-ip ${ip} ${reason}`,
    async () => {
      await mutateBannedIpsAdd(env, id, ip, reason)
    }
  )

  if (name) {
    await setBanIpCacheEntry(env, id, name, ip)
  }

  return { ok: true, ip, name: name ?? null, ...result }
}

/**
 * Pardon an IP via RCON or banned-ips.json.
 */
export async function pardonIpPlayer(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string,
  body: Record<string, unknown>
) {
  const row = await requireInstance(db, id)
  const { ip, name } = await resolvePardonIpTarget(env, id, body)

  const result = await runOrMutate(docker, row, env, `pardon-ip ${ip}`, async () => {
    await mutateBannedIpsRemove(env, id, ip)
  })

  await clearBanIpCacheForIp(env, id, ip, name)

  return { ok: true, ip, name: name ?? null, ...result }
}
