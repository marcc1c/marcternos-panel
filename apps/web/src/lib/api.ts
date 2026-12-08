import type { ApiErrorBody } from "./types"

/**
 * Empty / unset NEXT_PUBLIC_API_URL → same-origin (Next proxies /api/* to the API).
 * Set it only if you deliberately talk to the API on another origin.
 */
export function getApiBaseUrl() {
  const configured = process.env.NEXT_PUBLIC_API_URL
  if (configured === undefined || configured === null) {
    return ""
  }

  return configured.replace(/\/$/, "")
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.code = code
  }
}

interface ApiFetchOptions extends Omit<RequestInit, "body"> {
  body?: unknown
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {}
): Promise<T> {
  const { body, headers, ...rest } = options
  const base = getApiBaseUrl()
  const normalizedPath = path.startsWith("/") ? path : `/${path}`
  const url = `${base}${normalizedPath}`

  const response = await fetch(url, {
    ...rest,
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  })

  if (response.status === 204) {
    return undefined as T
  }

  const text = await response.text()
  let data: unknown = null
  if (text) {
    try {
      data = JSON.parse(text) as unknown
    } catch {
      data = { error: { code: "INTERNAL", message: text } }
    }
  }

  if (!response.ok) {
    const errorBody = data as ApiErrorBody | null
    const record =
      data && typeof data === "object" ? (data as Record<string, unknown>) : null
    const betterAuthMessage =
      typeof record?.message === "string" ? record.message : null
    const betterAuthCode =
      typeof record?.code === "string" ? record.code : null

    throw new ApiError(
      response.status,
      errorBody?.error?.code ?? betterAuthCode ?? "INTERNAL",
      errorBody?.error?.message ??
        betterAuthMessage ??
        `Error HTTP ${response.status}`
    )
  }

  return data as T
}
