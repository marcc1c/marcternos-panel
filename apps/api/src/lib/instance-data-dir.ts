import { chmod, chown, mkdir, stat } from "node:fs/promises"
import path from "node:path"

/** itzg/minecraft-server default process user */
export const MC_PROCESS_UID = 1000
export const MC_PROCESS_GID = 1000

/** Prefer group-writable so NAS shared-folder GIDs can still help. */
export const INSTANCE_DIR_MODE = 0o775
export const INSTANCE_FILE_MODE = 0o664

/**
 * Ensure an instance data directory exists with a writable mode for uid 1000.
 * Never leave mode 000 (seen on some NAS bind mounts).
 *
 * `chown(1000,1000)` is best-effort: it works when the API runs as root on Linux
 * Docker/NAS; on Windows or without CAP_CHOWN it is skipped after chmod.
 */
export async function ensureInstanceDataDir(dirPath: string): Promise<void> {
  const normalized = path.resolve(dirPath)
  await mkdir(normalized, { recursive: true, mode: INSTANCE_DIR_MODE })
  // mkdir mode is umask-affected and may only apply to the leaf — always force.
  await chmod(normalized, INSTANCE_DIR_MODE)
  try {
    await chown(normalized, MC_PROCESS_UID, MC_PROCESS_GID)
  } catch {
    // Expected on Windows / non-root API process.
  }
}

/**
 * After the API creates or overwrites a path under instance data, make it
 * usable by the Minecraft container (uid/gid 1000). Avoids root-owned files
 * that itzg cannot overwrite (eula.txt, server.properties, JSON lists, …).
 */
export async function ensureMcWritable(targetPath: string): Promise<void> {
  const normalized = path.resolve(targetPath)
  let info
  try {
    info = await stat(normalized)
  } catch {
    return
  }

  const mode = info.isDirectory() ? INSTANCE_DIR_MODE : INSTANCE_FILE_MODE
  try {
    await chmod(normalized, mode)
  } catch {
    // Ignore chmod failures on exotic mounts; caller still has the file.
  }

  try {
    await chown(normalized, MC_PROCESS_UID, MC_PROCESS_GID)
  } catch {
    // Expected on Windows / non-root API process.
  }
}
