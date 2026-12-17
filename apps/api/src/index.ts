import Fastify from "fastify"
import cors from "@fastify/cors"
import cookie from "@fastify/cookie"
import { PANEL_VERSION } from "@marcternos/shared"
import { createAuth } from "./auth/index.js"
import { seedOwnerIfNeeded } from "./auth/seed.js"
import { ensureSchema } from "./db/ensure-schema.js"
import { createDb } from "./db/index.js"
import { runDbPush } from "./db/run-db-push.js"
import { waitForDb } from "./db/wait-for-db.js"
import { loadEnv, resolveApiBaseUrl } from "./env.js"
import { ApiError, errorBody } from "./lib/errors.js"
import { registerAddonRoutes } from "./routes/addons.js"
import { registerAuditRoutes } from "./routes/audit.js"
import { registerAuthRoutes } from "./routes/auth.js"
import { registerBackupRoutes } from "./routes/backups.js"
import { registerCatalogRoutes } from "./routes/catalog.js"
import { registerFileRoutes } from "./routes/files.js"
import { registerInstanceRoutes } from "./routes/instances.js"
import { registerMeRoutes } from "./routes/me.js"
import { registerOpsRoutes } from "./routes/ops.js"
import { registerSettingsRoutes } from "./routes/settings.js"
import { registerMemberRoutes } from "./routes/members.js"
import { registerUserRoutes } from "./routes/users.js"
import { createDockerService } from "./services/docker.js"
import { startBackupScheduler } from "./services/backups.js"

async function main() {
  const env = loadEnv()
  const { db, sql } = createDb(env)
  const auth = createAuth(db, env)
  const docker = createDockerService(env)

  const app = Fastify({
    logger: { level: env.LOG_LEVEL },
    trustProxy: env.TRUST_PROXY
  })

  const corsOrigins = new Set<string>([env.BASE_URL.replace(/\/$/, "")])
  try {
    const base = new URL(env.BASE_URL)
    const altHost =
      base.hostname === "localhost"
        ? "127.0.0.1"
        : base.hostname === "127.0.0.1"
          ? "localhost"
          : null
    if (altHost) {
      corsOrigins.add(
        `${base.protocol}//${altHost}${base.port ? `:${base.port}` : ""}`
      )
    }
  } catch {
    // keep BASE_URL only
  }
  corsOrigins.add(resolveApiBaseUrl(env))

  await app.register(cors, {
    origin: [...corsOrigins],
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Cookie"]
  })

  await app.register(cookie)

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ApiError) {
      return reply.status(error.statusCode).send(errorBody(error.code, error.message))
    }

    if (error && typeof error === "object" && "validation" in error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : "Validation failed"
      return reply.status(400).send(errorBody("VALIDATION", message))
    }

    app.log.error(error)
    const message =
      error instanceof Error ? error.message : "Internal server error"
    return reply.status(500).send(errorBody("INTERNAL", message))
  })

  app.get("/health", async () => ({
    ok: true,
    service: "marcternos-api"
  }))

  app.get("/version", async () => ({
    name: "marcternos",
    version: PANEL_VERSION
  }))

  registerAuthRoutes(app, auth, db, env)
  registerMeRoutes(app, { auth, db })
  registerUserRoutes(app, { auth, db })
  registerMemberRoutes(app, { auth, db })
  registerInstanceRoutes(app, { auth, db, env, docker })
  registerOpsRoutes(app, { auth, db, env, docker })
  registerBackupRoutes(app, { auth, db, env, docker })
  registerAuditRoutes(app, { auth, db })
  await registerFileRoutes(app, { auth, db, env })
  registerAddonRoutes(app, { auth, db, env })
  registerCatalogRoutes(app, { auth, db })
  registerSettingsRoutes(app, { auth, db, env })

  // Fast path before listen: Postgres up + additive DDL (backups, etc.).
  // Do NOT block listen on drizzle-kit push — on NAS that can take minutes and
  // makes web proxy fail with "Cannot reach API at http://api:3848".
  await waitForDb(sql, app.log)
  await ensureSchema(db, sql, app.log)
  await seedOwnerIfNeeded(db, env, app.log)
  if (env.AUTH_DISABLED) {
    app.log.warn("AUTH_DISABLED=true — panel login bypassed as owner")
  }
  startBackupScheduler(db, docker, env, app.log)

  await app.listen({
    port: env.API_PORT,
    host: env.API_HOST
  })

  if (env.RUN_DB_PUSH) {
    void runDbPush(app.log).catch((error) => {
      app.log.error(
        { err: error },
        "RUN_DB_PUSH failed after listen — panel stays up; check schema if features break"
      )
    })
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
