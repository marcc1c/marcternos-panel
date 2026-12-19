import { readFile } from "node:fs/promises"
import path from "node:path"
import { eq } from "drizzle-orm"
import type { Db } from "../db/index.js"
import { instances } from "../db/schema.js"
import type { Env } from "../env.js"
import { ApiError, conflict, notFound, validation } from "../lib/errors.js"
import { splitConsoleLines } from "../lib/console-text.js"
import type { DockerService } from "./docker.js"

async function requireInstance(db: Db, id: string) {
  const [row] = await db.select().from(instances).where(eq(instances.id, id)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }
  return row
}

/**
 * Panel poll opens rcon-cli every few seconds; Vanilla logs each connect/disconnect.
 * Hide that noise in the live console — keep real gameplay / errors visible.
 */
function isNoisyRconLogLine(line: string): boolean {
  if (!/RCON/i.test(line)) {
    return false
  }
  return (
    /Thread RCON Client .+ (started|shutting down)/i.test(line) ||
    /RCON Client .+ shutting down/i.test(line) ||
    /RCON Listener .+: Thread RCON Client .+ started/i.test(line)
  )
}

/** Hide panel tick probes (/tps, /mspt, /tick query) like Marcternos v1. */
function isInternalTickProbeLine(line: string): boolean {
  if (/issued server command:\s*\/(tick query|tps|mspt)\b/i.test(line)) {
    return true
  }
  const clean = line
    .replace(/\[[^\]]+\]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^:\s*/, "")
    .trim()
  return (
    /The game is running normally/i.test(clean) ||
    /Target tick rate:/i.test(clean) ||
    /Average time per tick:/i.test(clean) ||
    /Percentiles:/i.test(clean) ||
    /TPS from last/i.test(clean) ||
    /MSPT from last/i.test(clean)
  )
}

function filterConsoleLines(lines: string[], tail: number): string[] {
  return lines
    .filter((line) => !isNoisyRconLogLine(line) && !isInternalTickProbeLine(line))
    .slice(-tail)
}

export async function getInstanceLogs(
  db: Db,
  docker: DockerService,
  env: Env,
  id: string,
  tail = 200
): Promise<{ lines: string[]; source: "docker" | "file" | "empty" }> {
  const row = await requireInstance(db, id)
  const safeTail = Math.min(Math.max(tail, 1), 2000)
  // Pull extra raw lines so after RCON-noise filter we still fill the console.
  const fetchTail = Math.min(safeTail * 3, 2000)

  try {
    const fromDocker = await docker.getLogs(row, fetchTail)
    if (fromDocker.lines.length > 0) {
      const lines = filterConsoleLines(fromDocker.lines, safeTail)
      return {
        lines,
        source: "docker"
      }
    }
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "DOCKER_UNAVAILABLE")) {
      // fall through to file
    }
  }

  const logPath = path.join(env.DATA_ROOT, id, "logs", "latest.log")
  try {
    const raw = await readFile(logPath, "utf8")
    const lines = filterConsoleLines(splitConsoleLines(raw), safeTail)
    return {
      lines,
      source: lines.length > 0 ? "file" : "empty"
    }
  } catch {
    return { lines: [], source: "empty" }
  }
}

export async function sendConsoleCommand(
  db: Db,
  docker: DockerService,
  id: string,
  commandRaw: unknown
): Promise<{ ok: true; output: string }> {
  const row = await requireInstance(db, id)
  const command =
    typeof commandRaw === "string" ? commandRaw.trim().replace(/^\//, "") : ""

  if (!command) {
    throw validation("Command is required")
  }

  if (row.status !== "running" && row.status !== "starting") {
    // still try if docker says running
  }

  try {
    const live = await docker.inspectStatus(row)
    if (live.status !== "running") {
      throw conflict("Instance must be running to send console commands")
    }
  } catch (error) {
    if (error instanceof ApiError) {
      throw error
    }
    throw conflict("Instance must be running to send console commands")
  }

  const output = await docker.execRcon(row, command)
  return { ok: true, output }
}
