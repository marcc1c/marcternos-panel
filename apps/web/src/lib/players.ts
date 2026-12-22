import type { PlayerDetail, PlayerSummary, PlayersResponse } from "./types"

function nameKey(name: string) {
  return name.trim().toLowerCase()
}

/** Connected first, then OP, then case-insensitive name. */
export function comparePlayerSummaries(
  a: Pick<PlayerSummary, "name" | "op" | "online">,
  b: Pick<PlayerSummary, "name" | "op" | "online">
) {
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
>(players: T[]) {
  return [...players].sort(comparePlayerSummaries)
}

function setHas(list: string[] | undefined, name: string) {
  if (!list?.length) {
    return false
  }
  const key = nameKey(name)
  return list.some((entry) => nameKey(entry) === key)
}

/** Prefer API `players[]`; otherwise merge legacy name arrays into card summaries. */
export function resolvePlayerSummaries(
  response: PlayersResponse | null | undefined
): PlayerSummary[] {
  if (!response) {
    return []
  }

  if (Array.isArray(response.players)) {
    return sortPlayerSummaries(
      response.players.map((player) => ({
        name: player.name,
        online: Boolean(player.online),
        op: Boolean(player.op),
        whitelisted: Boolean(player.whitelisted),
        bannedUuid: Boolean(player.bannedUuid),
        bannedIp: Boolean(player.bannedIp),
        ip: player.ip ?? null,
        dimension: player.dimension ?? null,
        location: player.location ?? null
      }))
    )
  }

  const names = new Set<string>()
  for (const list of [
    response.online,
    response.ops,
    response.whitelist,
    response.banned
  ]) {
    for (const name of list ?? []) {
      if (typeof name === "string" && name.trim()) {
        names.add(name.trim())
      }
    }
  }

  return sortPlayerSummaries(
    Array.from(names).map((name) => ({
      name,
      online: setHas(response.online, name),
      op: setHas(response.ops, name),
      whitelisted: setHas(response.whitelist, name),
      bannedUuid: setHas(response.banned, name),
      // Legacy API has no per-player IP bans; keep false until enriched payload lands.
      bannedIp: false,
      ip: null,
      dimension: null,
      location: null
    }))
  )
}

export function findPlayerSummary(
  response: PlayersResponse | null | undefined,
  name: string
): PlayerSummary | null {
  const key = nameKey(name)
  return (
    resolvePlayerSummaries(response).find(
      (player) => nameKey(player.name) === key
    ) ?? null
  )
}

export function playerAvatarUrl(name: string, size: 96 | 128 = 96) {
  return `https://mc-heads.net/avatar/${encodeURIComponent(name)}/${size}`
}

export function formatPlayerCoords(
  location: PlayerSummary["location"] | undefined
): string | null {
  if (!location) {
    return null
  }
  if (
    typeof location.x !== "number" ||
    typeof location.y !== "number" ||
    typeof location.z !== "number"
  ) {
    return null
  }
  return `${Math.floor(location.x)} ${Math.floor(location.y)} ${Math.floor(location.z)}`
}

export function formatPlayerDimension(dimension: string | null | undefined) {
  if (!dimension) {
    return null
  }
  const lower = dimension.toLowerCase()
  if (lower.includes("nether")) {
    return "Nether"
  }
  if (lower.includes("end")) {
    return "End"
  }
  if (lower.includes("overworld")) {
    return "Overworld"
  }
  const leaf = dimension.split(":").pop() ?? dimension
  return leaf.replace(/_/g, " ")
}

export type PlayersFilter = "all" | "whitelist" | "ban-ip" | "ban-uuid"

export function filterPlayerSummaries(
  players: PlayerSummary[],
  filter: PlayersFilter
) {
  if (filter === "whitelist") {
    return sortPlayerSummaries(players.filter((player) => player.whitelisted))
  }
  if (filter === "ban-ip") {
    return sortPlayerSummaries(players.filter((player) => player.bannedIp))
  }
  if (filter === "ban-uuid") {
    return sortPlayerSummaries(players.filter((player) => player.bannedUuid))
  }
  return sortPlayerSummaries(players)
}

export function mergeDetailOntoSummary(
  summary: PlayerSummary | null,
  detail: PlayerDetail | null,
  fallbackName: string
): PlayerDetail {
  if (detail) {
    return {
      name: detail.name || fallbackName,
      online: Boolean(detail.online ?? summary?.online),
      op: Boolean(detail.op ?? summary?.op),
      whitelisted: Boolean(detail.whitelisted ?? summary?.whitelisted),
      bannedUuid: Boolean(detail.bannedUuid ?? summary?.bannedUuid),
      bannedIp: Boolean(detail.bannedIp ?? summary?.bannedIp),
      ip: detail.ip ?? summary?.ip ?? null,
      dimension: detail.dimension ?? summary?.dimension ?? null,
      location: detail.location ?? summary?.location ?? null,
      uuid: detail.uuid ?? null
    }
  }

  if (summary) {
    return { ...summary, uuid: null }
  }

  return {
    name: fallbackName,
    online: false,
    op: false,
    whitelisted: false,
    bannedUuid: false,
    bannedIp: false,
    ip: null,
    dimension: null,
    location: null,
    uuid: null
  }
}
