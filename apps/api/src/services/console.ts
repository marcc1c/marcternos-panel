import { readFile } from "node:fs/promises"
import path from "node:path"
import { eq } from "drizzle-orm"
import type { Db } from "../db/index.js"
import { instances } from "../db/schema.js"
import type { Env } from "../env.js"
import { ApiError, conflict, notFound, validation } from "../lib/errors.js"
import type { DockerService } from "./docker.js"

async function requireInstance(db: Db, id: string) {
  const [row] = await db.select().from(instances).where(eq(instances.id, id)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }
  return row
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

  try {
    const fromDocker = await docker.getLogs(row, safeTail)
    if (fromDocker.lines.length > 0) {
      return fromDocker
    }
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "DOCKER_UNAVAILABLE")) {
      // fall through to file
    }
  }

  const logPath = path.join(env.DATA_ROOT, id, "logs", "latest.log")
  try {
    const raw = await readFile(logPath, "utf8")
    const lines = raw
      .split(/\r?\n/)
      .filter((line) => line.length > 0)
      .slice(-safeTail)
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
