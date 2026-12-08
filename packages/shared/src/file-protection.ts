/** Root files/folders that must not be deleted or renamed from the file manager. */
export const PROTECTED_ROOT_ENTRIES = [
  "server.jar",
  "eula.txt",
  "server.properties",
  "server-icon.png",
  "ops.json",
  "whitelist.json",
  "banned-players.json",
  "banned-ips.json",
  "usercache.json",
  "bukkit.yml",
  "spigot.yml",
  "paper.yml",
  "paper-global.yml",
  "paper-world-defaults.yml",
  "commands.yml",
  "help.yml",
  "permissions.yml",
  "logs",
  "libraries",
  "versions",
  "cache",
  "crash-reports",
  "world",
  "world_nether",
  "world_the_end",
  "backups",
  ".creating"
] as const

/** Entire trees locked for delete/rename/upload overwrite. */
export const PROTECTED_ROOT_FOLDERS = [
  "logs",
  "libraries",
  "versions",
  "cache",
  "crash-reports",
  "world",
  "world_nether",
  "world_the_end",
  "backups"
] as const

/** User-managed trees — never treated as protected. */
export const USER_MANAGED_DIRS = ["mods", "plugins", "config"] as const

const protectedRootSet = new Set(
  PROTECTED_ROOT_ENTRIES.map((name) => name.toLowerCase())
)
const protectedFolderSet = new Set(
  PROTECTED_ROOT_FOLDERS.map((name) => name.toLowerCase())
)
const userManagedSet = new Set(
  USER_MANAGED_DIRS.map((name) => name.toLowerCase())
)

export function normalizeRelativePath(relativePath: string): string {
  return (relativePath || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\/+$/, "")
}

/**
 * Same rules as Marcternos v1: system jars/configs and world/log trees are
 * protected; mods/plugins/config stay editable/deletable.
 */
export function isPathProtected(relativePath: string): boolean {
  const normalized = normalizeRelativePath(relativePath)
  if (!normalized) {
    return true
  }

  const segments = normalized.split("/").filter(Boolean)
  const topDir = segments[0]?.toLowerCase() ?? ""

  if (userManagedSet.has(topDir)) {
    return false
  }

  if (segments.length === 1) {
    return protectedRootSet.has(topDir)
  }

  return protectedFolderSet.has(topDir)
}
