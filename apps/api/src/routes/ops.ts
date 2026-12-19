import type { FastifyInstance } from "fastify"
import { eq } from "drizzle-orm"
import { PERMISSIONS } from "@marcternos/shared"
import type { Auth } from "../auth/index.js"
import type { Db } from "../db/index.js"
import { instances } from "../db/schema.js"
import type { Env } from "../env.js"
import { requireSession } from "../middleware/session.js"
import { assertPermission } from "../services/permissions.js"
import type { DockerService } from "../services/docker.js"
import { getInstanceLogs, sendConsoleCommand } from "../services/console.js"
import { getInstanceStats } from "../services/instances.js"
import {
  banIpPlayer,
  banPlayer,
  deopPlayer,
  getPlayerDetail,
  kickPlayer,
  listPlayers,
  opPlayer,
  pardonIpPlayer,
  pardonPlayer,
  whitelistAdd,
  whitelistRemove
} from "../services/players.js"
import { listGamerules, setGamerule } from "../services/gamerules.js"
import { getProperties, updateProperties } from "../services/properties.js"
import { actorAudit, propertyChanges, writeAudit } from "../services/audit.js"

function bodyObject(request: { body: unknown }): Record<string, unknown> {
  return request.body && typeof request.body === "object"
    ? (request.body as Record<string, unknown>)
    : {}
}

export function registerOpsRoutes(
  app: FastifyInstance,
  deps: { auth: Auth; db: Db; env: Env; docker: DockerService }
): void {
  app.get("/api/instances/:id/stats", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_VIEW, id)
    return getInstanceStats(deps.db, deps.docker, deps.env, id)
  })

  app.get("/api/instances/:id/logs", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.CONSOLE_READ, id)
    const tailRaw = (request.query as { tail?: string }).tail
    const tail = tailRaw ? Number(tailRaw) : 200
    return getInstanceLogs(deps.db, deps.docker, deps.env, id, tail)
  })

  app.post("/api/instances/:id/console", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.CONSOLE_WRITE, id)
    const body = bodyObject(request)
    const result = await sendConsoleCommand(deps.db, deps.docker, id, body.command)
    const command =
      typeof body.command === "string" ? body.command.trim().slice(0, 240) : ""
    await writeAudit(deps.db, {
      action: "console.command",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { command }
    })
    return result
  })

  app.get("/api/instances/:id/players", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.PLAYERS_VIEW, id)
    return listPlayers(deps.db, deps.docker, deps.env, id)
  })

  app.get("/api/instances/:id/players/:name", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id, name } = request.params as { id: string; name: string }
    assertPermission(session.grants, PERMISSIONS.PLAYERS_VIEW, id)
    return getPlayerDetail(
      deps.db,
      deps.docker,
      deps.env,
      id,
      decodeURIComponent(name)
    )
  })

  app.post("/api/instances/:id/players/op", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.PLAYERS_MANAGE, id)
    const body = bodyObject(request)
    const result = await opPlayer(deps.db, deps.docker, deps.env, id, body)
    await writeAudit(deps.db, {
      action: "players.op",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { name: body.name }
    })
    return result
  })

  app.post("/api/instances/:id/players/deop", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.PLAYERS_MANAGE, id)
    const body = bodyObject(request)
    const result = await deopPlayer(deps.db, deps.docker, deps.env, id, body)
    await writeAudit(deps.db, {
      action: "players.deop",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { name: body.name }
    })
    return result
  })

  app.post("/api/instances/:id/players/whitelist/add", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.PLAYERS_MANAGE, id)
    const body = bodyObject(request)
    const result = await whitelistAdd(deps.db, deps.docker, deps.env, id, body)
    await writeAudit(deps.db, {
      action: "players.whitelist_add",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { name: body.name }
    })
    return result
  })

  app.post("/api/instances/:id/players/whitelist/remove", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.PLAYERS_MANAGE, id)
    const body = bodyObject(request)
    const result = await whitelistRemove(deps.db, deps.docker, deps.env, id, body)
    await writeAudit(deps.db, {
      action: "players.whitelist_remove",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { name: body.name }
    })
    return result
  })

  app.post("/api/instances/:id/players/ban", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.PLAYERS_MANAGE, id)
    const body = bodyObject(request)
    const result = await banPlayer(deps.db, deps.docker, deps.env, id, body)
    await writeAudit(deps.db, {
      action: "players.ban",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { name: body.name, reason: body.reason }
    })
    return result
  })

  app.post("/api/instances/:id/players/pardon", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.PLAYERS_MANAGE, id)
    const body = bodyObject(request)
    const result = await pardonPlayer(deps.db, deps.docker, deps.env, id, body)
    await writeAudit(deps.db, {
      action: "players.pardon",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { name: body.name }
    })
    return result
  })

  app.post("/api/instances/:id/players/kick", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.PLAYERS_MANAGE, id)
    const body = bodyObject(request)
    const result = await kickPlayer(deps.db, deps.docker, deps.env, id, body)
    await writeAudit(deps.db, {
      action: "players.kick",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { name: body.name, reason: body.reason }
    })
    return result
  })

  app.post("/api/instances/:id/players/ban-ip", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.PLAYERS_MANAGE, id)
    const body = bodyObject(request)
    const result = await banIpPlayer(deps.db, deps.docker, deps.env, id, body)
    await writeAudit(deps.db, {
      action: "players.ban_ip",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { ip: result.ip, name: result.name }
    })
    return result
  })

  app.post("/api/instances/:id/players/pardon-ip", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.PLAYERS_MANAGE, id)
    const body = bodyObject(request)
    const result = await pardonIpPlayer(deps.db, deps.docker, deps.env, id, body)
    await writeAudit(deps.db, {
      action: "players.pardon_ip",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { ip: result.ip, name: result.name }
    })
    return result
  })

  app.get("/api/instances/:id/properties", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_VIEW, id)
    return getProperties(deps.db, deps.env, id)
  })

  app.put("/api/instances/:id/properties", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_UPDATE, id)
    const body = bodyObject(request)
    const before = await getProperties(deps.db, deps.env, id)
    const saved = await updateProperties(deps.db, deps.env, id, body)

    // Live toggle: file alone often needs restart; RCON applies immediately.
    const prev =
      before.properties["white-list"] ?? before.properties.whitelist
    const next =
      saved.properties["white-list"] ?? saved.properties.whitelist
    if (next !== undefined && next !== prev) {
      const enabled = String(next).toLowerCase() === "true"
      try {
        const [instance] = await deps.db
          .select()
          .from(instances)
          .where(eq(instances.id, id))
          .limit(1)
        if (instance) {
          await deps.docker.execRcon(
            instance,
            enabled ? "whitelist on" : "whitelist off"
          )
        }
      } catch {
        // Server stopped or RCON unavailable — file change still saved.
      }
    }

    const changes = propertyChanges(before.properties, saved.properties)
    if (changes.length > 0) {
      await writeAudit(deps.db, {
        action: "properties.update",
        ...actorAudit(request, session),
        instanceId: id,
        meta: { changes }
      })
    }

    return saved
  })

  app.get("/api/instances/:id/gamerules", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_VIEW, id)
    return listGamerules(deps.db, deps.env, deps.docker, id)
  })

  app.put("/api/instances/:id/gamerules/:name", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id, name } = request.params as { id: string; name: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_UPDATE, id)
    const body = bodyObject(request)
    const result = await setGamerule(
      deps.db,
      deps.env,
      deps.docker,
      id,
      decodeURIComponent(name),
      body.value
    )
    await writeAudit(deps.db, {
      action: "gamerule.set",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { name: result.name, value: result.value }
    })
    return result
  })
}
