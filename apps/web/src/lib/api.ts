import type { ApiErrorBody } from "./types"

const DEFAULT_API_URL = "http://localhost:3848"

export function getApiBaseUrl() {
  return process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || DEFAULT_API_URL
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
  const url = `${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`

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
  const data = text ? (JSON.parse(text) as unknown) : null

  if (!response.ok) {
    const errorBody = data as ApiErrorBody | null
    throw new ApiError(
      response.status,
      errorBody?.error?.code ?? "INTERNAL",
      errorBody?.error?.message ?? `Error HTTP ${response.status}`
    )
  }

  return data as T
}
