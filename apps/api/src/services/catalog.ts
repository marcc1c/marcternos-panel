import { eq } from "drizzle-orm"
import type { Db } from "../db/index.js"
import { versionCatalogCache } from "../db/schema.js"
import { validation } from "../lib/errors.js"

const TTL_MS = 6 * 60 * 60 * 1000

const SOFTWARE = new Set([
  "VANILLA",
  "PAPER",
  "PURPUR",
  "FABRIC",
  "FORGE",
  "QUILT",
  "SPIGOT"
])

export interface VersionCatalogDto {
  software: string
  versions: string[]
  cachedAt: string
  stale: boolean
  source: string
}

function withLatest(versions: string[]): string[] {
  return Array.from(
    new Set(
      versions.filter((version) => version && version.toUpperCase() !== "LATEST")
    )
  )
}

async function fetchMojangReleases(): Promise<string[]> {
  const res = await fetch(
    "https://launchermeta.mojang.com/mc/game/version_manifest_v2.json",
    { signal: AbortSignal.timeout(15_000) }
  )
  if (!res.ok) {
    throw new Error(`Mojang manifest HTTP ${res.status}`)
  }
  const data = (await res.json()) as {
    versions?: Array<{ id: string; type: string }>
  }
  return (data.versions ?? [])
    .filter((v) => v.type === "release")
    .map((v) => v.id)
}

const PAPER_PRERELEASE = /-(?:pre|rc)(?:-?\d+)?$/i

interface FillProjectResponse {
  versions?: Record<string, unknown>
}

function flattenFillVersions(
  groups: Record<string, unknown> | undefined
): string[] {
  const flattened: string[] = []
  if (!groups) {
    return flattened
  }
  // Fill group keys and each group's list are already newest-first.
  for (const group of Object.values(groups)) {
    if (!Array.isArray(group)) {
      continue
    }
    for (const version of group) {
      if (typeof version === "string" && version) {
        flattened.push(version)
      }
    }
  }
  return flattened
}

function preferStablePaperVersions(versions: string[]): string[] {
  const stable = versions.filter((version) => !PAPER_PRERELEASE.test(version))
  return stable.length > 0 ? stable : versions
}

async function fetchPaperVersions(): Promise<string[]> {
  const res = await fetch("https://fill.papermc.io/v3/projects/paper", {
    signal: AbortSignal.timeout(15_000)
  })
  if (!res.ok) {
    throw new Error(`Paper Fill API HTTP ${res.status}`)
  }
  const data = (await res.json()) as FillProjectResponse
  const versions = preferStablePaperVersions(flattenFillVersions(data.versions))
  if (versions.length === 0) {
    throw new Error("Paper Fill API returned no versions")
  }
  return versions
}

async function fetchPurpurVersions(): Promise<string[]> {
  const res = await fetch("https://api.purpurmc.org/v2/purpur", {
    signal: AbortSignal.timeout(15_000)
  })
  if (!res.ok) {
    throw new Error(`Purpur API HTTP ${res.status}`)
  }
  const data = (await res.json()) as { versions?: string[] }
  return [...(data.versions ?? [])].reverse()
}

async function fetchFabricVersions(): Promise<string[]> {
  const res = await fetch("https://meta.fabricmc.net/v2/versions/game", {
    signal: AbortSignal.timeout(15_000)
  })
  if (!res.ok) {
    throw new Error(`Fabric meta HTTP ${res.status}`)
  }
  const data = (await res.json()) as Array<{ version: string; stable?: boolean }>
  return data.filter((v) => v.stable !== false).map((v) => v.version)
}

async function fetchRemoteVersions(software: string): Promise<{
  versions: string[]
  source: string
}> {
  switch (software) {
    case "PAPER":
      return { versions: await fetchPaperVersions(), source: "papermc-fill" }
    case "PURPUR":
      return { versions: await fetchPurpurVersions(), source: "purpurmc" }
    case "FABRIC":
      return { versions: await fetchFabricVersions(), source: "fabricmeta" }
    case "VANILLA":
    case "SPIGOT":
    case "FORGE":
    case "QUILT":
      return {
        versions: await fetchMojangReleases(),
        source: "mojang"
      }
    default:
      throw validation(`Unsupported software: ${software}`)
  }
}

async function readCache(db: Db, software: string) {
  const [row] = await db
    .select()
    .from(versionCatalogCache)
    .where(eq(versionCatalogCache.software, software))
    .limit(1)
  if (!row) {
    return null
  }
  let versions: string[] = []
  try {
    const parsed = JSON.parse(row.versionsJson) as unknown
    if (Array.isArray(parsed)) {
      versions = parsed.filter((v): v is string => typeof v === "string")
    }
  } catch {
    return null
  }
  return {
    versions: withLatest(versions),
    fetchedAt: row.fetchedAt,
    source: row.source
  }
}

async function writeCache(
  db: Db,
  software: string,
  versions: string[],
  source: string
) {
  const now = new Date()
  const payload = {
    software,
    versionsJson: JSON.stringify(versions),
    source,
    fetchedAt: now
  }
  await db
    .insert(versionCatalogCache)
    .values(payload)
    .onConflictDoUpdate({
      target: versionCatalogCache.software,
      set: {
        versionsJson: payload.versionsJson,
        source: payload.source,
        fetchedAt: payload.fetchedAt
      }
    })
  return now
}

/** Cached Minecraft version list for a software type (itzg TYPE). */
export async function getVersionCatalog(
  db: Db,
  softwareRaw: string
): Promise<VersionCatalogDto> {
  const software = softwareRaw.trim().toUpperCase()
  if (!SOFTWARE.has(software)) {
    throw validation(`Unsupported software: ${software}`)
  }

  const cached = await readCache(db, software)
  const ageMs = cached ? Date.now() - cached.fetchedAt.getTime() : Infinity
  if (cached && ageMs < TTL_MS) {
    return {
      software,
      versions: cached.versions,
      cachedAt: cached.fetchedAt.toISOString(),
      stale: false,
      source: cached.source
    }
  }

  try {
    const remote = await fetchRemoteVersions(software)
    const versions = withLatest(remote.versions)
    const fetchedAt = await writeCache(db, software, remote.versions, remote.source)
    return {
      software,
      versions,
      cachedAt: fetchedAt.toISOString(),
      stale: false,
      source: remote.source
    }
  } catch (error) {
    if (cached) {
      return {
        software,
        versions: cached.versions,
        cachedAt: cached.fetchedAt.toISOString(),
        stale: true,
        source: cached.source
      }
    }
    const message = error instanceof Error ? error.message : "Catalog fetch failed"
    // Fallback minimal list so create UI still works offline
    return {
      software,
      versions: withLatest(["1.21.4", "1.21.3", "1.21.1", "1.20.6", "1.20.4"]),
      cachedAt: new Date(0).toISOString(),
      stale: true,
      source: `fallback:${message}`
    }
  }
}
