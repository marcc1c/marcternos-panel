import { spawn } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const currentDir = path.dirname(fileURLToPath(import.meta.url))

interface DbPushLog {
  info: (obj: unknown, msg?: string) => void
  warn: (obj: unknown, msg?: string) => void
  error: (obj: unknown, msg?: string) => void
}

/** API package root (`apps/api`) for both `src/` and `dist/` layouts. */
function resolveApiRoot(): string {
  return path.resolve(currentDir, "../..")
}

/** Prefer the hoisted or local drizzle-kit CLI so Docker does not need pnpm. */
function resolveDrizzleKitBin(apiRoot: string): string {
  const candidates = [
    path.resolve(apiRoot, "../../node_modules/drizzle-kit/bin.cjs"),
    path.resolve(apiRoot, "node_modules/drizzle-kit/bin.cjs")
  ]

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate
    }
  }

  throw new Error(
    "drizzle-kit binary not found — ensure drizzle-kit is installed (dependency of @marcternos/api)"
  )
}

/**
 * Run `drizzle-kit push` once (non-interactive). Safe changes apply without
 * `--force`; destructive prompts fail closed with a clear log instead of hanging.
 */
export async function runDbPush(log: DbPushLog): Promise<void> {
  const apiRoot = resolveApiRoot()
  const configPath = path.join(apiRoot, "drizzle.config.ts")
  const drizzleKitBin = resolveDrizzleKitBin(apiRoot)

  log.info(
    { apiRoot, configPath, drizzleKitBin },
    "RUN_DB_PUSH=true — syncing schema with drizzle-kit push"
  )

  const { exitCode, stdout, stderr } = await new Promise<{
    exitCode: number
    stdout: string
    stderr: string
  }>((resolve, reject) => {
    const child = spawn(process.execPath, [drizzleKitBin, "push", "--config", configPath], {
      cwd: apiRoot,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"]
    })

    let stdout = ""
    let stderr = ""

    child.stdout?.on("data", (chunk: Buffer) => {
      const text = chunk.toString()
      stdout += text
      const line = text.trimEnd()
      if (line) {
        log.info({ drizzleKit: line }, "drizzle-kit push")
      }
    })

    child.stderr?.on("data", (chunk: Buffer) => {
      const text = chunk.toString()
      stderr += text
      const line = text.trimEnd()
      if (line) {
        log.warn({ drizzleKit: line }, "drizzle-kit push")
      }
    })

    child.on("error", (error) => {
      reject(error)
    })

    child.on("close", (code) => {
      resolve({
        exitCode: code ?? 1,
        stdout: stdout.trim(),
        stderr: stderr.trim()
      })
    })
  })

  if (exitCode !== 0) {
    log.error(
      { exitCode, stdout, stderr },
      "drizzle-kit push failed — check DATABASE_URL and schema, or run manually: pnpm --filter @marcternos/api db:push"
    )
    throw new Error(`drizzle-kit push exited with code ${exitCode}`)
  }

  log.info("drizzle-kit push completed")
}
