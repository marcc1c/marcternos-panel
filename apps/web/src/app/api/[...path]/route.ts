import { type NextRequest, NextResponse } from "next/server"

function getInternalApiBase() {
  const raw = process.env.API_INTERNAL_URL?.trim().replace(/\/$/, "") || ""
  const fallback = "http://localhost:3848"

  if (!raw) {
    return fallback
  }

  try {
    const url = new URL(raw.includes("://") ? raw : `http://${raw}`)
    if (!url.hostname || url.hostname === "3848" || /^\d+$/.test(url.hostname)) {
      return fallback
    }
    return url.origin
  } catch {
    return fallback
  }
}

async function proxyRequest(
  request: NextRequest,
  pathSegments: string[]
): Promise<NextResponse> {
  const targetPath = pathSegments.join("/")
  const targetUrl = `${getInternalApiBase()}/api/${targetPath}${request.nextUrl.search}`

  const headers = new Headers()
  const forwardHeaders = [
    "accept",
    "accept-language",
    "content-type",
    "cookie",
    "authorization",
    "origin",
    "referer",
    "sec-fetch-site",
    "sec-fetch-mode",
    "sec-fetch-dest"
  ]

  for (const name of forwardHeaders) {
    const value = request.headers.get(name)
    if (value) {
      headers.set(name, value)
    }
  }

  // Better Auth rejects auth writes without Origin; synthesize from the panel URL.
  if (!headers.has("origin")) {
    headers.set("origin", request.nextUrl.origin)
  }

  const host = request.headers.get("host")
  if (host) {
    headers.set("x-forwarded-host", host)
  }
  headers.set(
    "x-forwarded-proto",
    request.nextUrl.protocol.replace(":", "") || "http"
  )
  const forwardedFor = request.headers.get("x-forwarded-for")
  const directIp =
    request.headers.get("x-real-ip") ||
    ("ip" in request && typeof request.ip === "string" ? request.ip : "")
  if (forwardedFor) {
    headers.set("x-forwarded-for", forwardedFor)
  } else if (directIp) {
    headers.set("x-forwarded-for", directIp)
  }

  const method = request.method.toUpperCase()
  // DELETE/GET/HEAD must not forward an empty body + content-type: Fastify
  // then 500s with "Body cannot be empty when content-type is set to application/json".
  const mayHaveBody =
    method !== "GET" && method !== "HEAD" && method !== "DELETE"

  let body: ArrayBuffer | undefined
  if (mayHaveBody) {
    body = await request.arrayBuffer()
  }

  const forwardBody =
    mayHaveBody && body && body.byteLength > 0 ? body.slice(0) : undefined

  if (!forwardBody) {
    headers.delete("content-type")
    headers.delete("content-length")
  }

  // Retry briefly — API often listens a few seconds after web on NAS boot
  // (schema ensure / slow disks), and a single fetch failed becomes a login 502.
  const maxAttempts = 5
  let upstream: Response | null = null
  let lastError: unknown = null
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      upstream = await fetch(targetUrl, {
        method,
        headers,
        body: forwardBody,
        redirect: "manual"
      })
      lastError = null
      break
    } catch (error) {
      lastError = error
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 200 * attempt))
      }
    }
  }

  if (!upstream) {
    const message =
      lastError instanceof Error ? lastError.message : "API upstream unreachable"
    return NextResponse.json(
      {
        error: {
          code: "API_UNREACHABLE",
          message: `Cannot reach API at ${getInternalApiBase()} (${message}). Is marcternos-api up? Check: docker compose logs --tail=80 api`
        }
      },
      { status: 502 }
    )
  }

  const responseHeaders = new Headers()
  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase()
    if (lower === "transfer-encoding" || lower === "connection") {
      return
    }
    if (lower === "set-cookie") {
      return
    }
    responseHeaders.set(key, value)
  })

  const setCookies =
    typeof upstream.headers.getSetCookie === "function"
      ? upstream.headers.getSetCookie()
      : []

  const payload = await upstream.arrayBuffer()
  const response = new NextResponse(payload, {
    status: upstream.status,
    headers: responseHeaders
  })

  for (const cookie of setCookies) {
    response.headers.append("set-cookie", cookie)
  }

  return response
}

type RouteContext = {
  params: Promise<{ path: string[] }>
}

async function handle(request: NextRequest, context: RouteContext) {
  const { path } = await context.params
  return proxyRequest(request, path)
}

export const GET = handle
export const POST = handle
export const PUT = handle
export const PATCH = handle
export const DELETE = handle
export const OPTIONS = handle
