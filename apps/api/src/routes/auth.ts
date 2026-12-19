import type { FastifyInstance } from "fastify"
import type { Auth } from "../auth/index.js"
import type { Db } from "../db/index.js"
import type { Env } from "../env.js"
import { resolveApiBaseUrl } from "../env.js"
import { requestIp, writeAudit } from "../services/audit.js"

/** Mount Better Auth under /api/auth/* using the Web Request bridge. */
export function registerAuthRoutes(
  app: FastifyInstance,
  auth: Auth,
  db: Db,
  env: Env
): void {
  app.route({
    method: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    url: "/api/auth/*",
    config: {
      rawBody: true
    },
    handler: async (request, reply) => {
      // Prefer public panel origin (BASE_URL / API_BASE_URL). Behind the Next
      // proxy Host is often `api:3848`, which breaks Better Auth baseURL checks.
      const forwardedHost = request.headers["x-forwarded-host"]
      const forwardedProto = request.headers["x-forwarded-proto"]
      const publicBase = resolveApiBaseUrl(env)
      const path = request.raw.url ?? request.url
      const url =
        typeof forwardedHost === "string" && forwardedHost.length > 0
          ? `${typeof forwardedProto === "string" && forwardedProto.length > 0 ? forwardedProto : "http"}://${forwardedHost}${path}`
          : `${publicBase}${path.startsWith("/") ? path : `/${path}`}`

      const headers = new Headers()
      for (const [key, value] of Object.entries(request.headers)) {
        if (value === undefined) {
          continue
        }
        if (Array.isArray(value)) {
          for (const item of value) {
            headers.append(key, item)
          }
        } else {
          headers.set(key, value)
        }
      }

      const hasBody = request.method !== "GET" && request.method !== "HEAD"
      let body: BodyInit | undefined
      let parsedBody: Record<string, unknown> | null = null

      if (hasBody) {
        if (typeof request.body === "string") {
          body = request.body
          try {
            parsedBody = JSON.parse(request.body) as Record<string, unknown>
          } catch {
            parsedBody = null
          }
        } else if (Buffer.isBuffer(request.body)) {
          body = new Uint8Array(request.body)
        } else if (request.body !== undefined && request.body !== null) {
          parsedBody = request.body as Record<string, unknown>
          body = JSON.stringify(request.body)
          if (!headers.has("content-type")) {
            headers.set("content-type", "application/json")
          }
        }
      }

      const response = await auth.handler(
        new Request(url, {
          method: request.method,
          headers,
          body
        })
      )

      const isSignIn =
        request.method === "POST" &&
        String(request.raw.url ?? request.url).includes("/sign-in")

      if (isSignIn && response.status >= 400) {
        const email =
          typeof parsedBody?.email === "string" ? parsedBody.email : null
        await writeAudit(db, {
          action: "auth.login_failed",
          userEmail: email,
          ip: requestIp(request),
          meta: { status: response.status }
        })
      }

      reply.status(response.status)

      const setCookies =
        typeof response.headers.getSetCookie === "function"
          ? response.headers.getSetCookie()
          : []

      if (setCookies.length > 0) {
        reply.header("set-cookie", setCookies)
      }

      response.headers.forEach((value, key) => {
        const lower = key.toLowerCase()
        if (lower === "set-cookie" || lower === "transfer-encoding") {
          return
        }
        reply.header(key, value)
      })

      const buffer = Buffer.from(await response.arrayBuffer())
      return reply.send(buffer.length > 0 ? buffer : null)
    }
  })
}
