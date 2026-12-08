import type { FastifyInstance } from "fastify"
import type { Auth } from "../auth/index.js"

/** Mount Better Auth under /api/auth/* using the Web Request bridge. */
export function registerAuthRoutes(app: FastifyInstance, auth: Auth): void {
  app.route({
    method: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    url: "/api/auth/*",
    config: {
      rawBody: true
    },
    handler: async (request, reply) => {
      const host = request.headers.host ?? "localhost"
      const protocol = request.protocol || "http"
      const url = `${protocol}://${host}${request.raw.url ?? request.url}`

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

      if (hasBody) {
        if (typeof request.body === "string") {
          body = request.body
        } else if (Buffer.isBuffer(request.body)) {
          body = new Uint8Array(request.body)
        } else if (request.body !== undefined && request.body !== null) {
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
