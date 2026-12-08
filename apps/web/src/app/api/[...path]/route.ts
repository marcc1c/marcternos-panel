import { type NextRequest, NextResponse } from "next/server"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

function getInternalApiBase() {
  return (
    process.env.API_INTERNAL_URL?.replace(/\/$/, "") ||
    "http://localhost:3848"
  )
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
    "authorization"
  ]

  for (const name of forwardHeaders) {
    const value = request.headers.get(name)
    if (value) {
      headers.set(name, value)
    }
  }

  const method = request.method.toUpperCase()
  const hasBody = method !== "GET" && method !== "HEAD"

  let body: ArrayBuffer | undefined
  if (hasBody) {
    body = await request.arrayBuffer()
  }

  const upstream = await fetch(targetUrl, {
    method,
    headers,
    body: hasBody ? body : undefined,
    redirect: "manual"
  })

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
