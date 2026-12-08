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
  if (forwardedFor) {
    headers.set("x-forwarded-for", forwardedFor)
  }

  const method = request.method.toUpperCase()
  const hasBody = method !== "GET" && method !== "HEAD"

  let body: ArrayBuffer | undefined
  if (hasBody) {
    body = await request.arrayBuffer()
  }

  let upstream: Response
  try {
    upstream = await fetch(targetUrl, {
      method,
      headers,
      body: hasBody ? body : undefined,
      redirect: "manual"
    })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "API upstream unreachable"
    return NextResponse.json(
      {
        error: {
          code: "API_UNREACHABLE",
          message: `Cannot reach API at ${getInternalApiBase()} (${message}). Check api container logs and schema migrate/db:push.`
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
