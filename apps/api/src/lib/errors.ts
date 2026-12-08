export type ErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "CONFLICT"
  | "DOCKER_UNAVAILABLE"
  | "INTERNAL"

const statusByCode: Record<ErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  DOCKER_UNAVAILABLE: 503,
  INTERNAL: 500
}

export class ApiError extends Error {
  readonly code: ErrorCode
  readonly statusCode: number

  constructor(code: ErrorCode, message: string) {
    super(message)
    this.name = "ApiError"
    this.code = code
    this.statusCode = statusByCode[code]
  }
}

export function errorBody(code: ErrorCode, message: string) {
  return {
    error: {
      code,
      message
    }
  }
}

export function unauthorized(message = "Authentication required"): ApiError {
  return new ApiError("UNAUTHORIZED", message)
}

export function forbidden(message = "Missing permission"): ApiError {
  return new ApiError("FORBIDDEN", message)
}

export function notFound(message = "Not found"): ApiError {
  return new ApiError("NOT_FOUND", message)
}

export function validation(message: string): ApiError {
  return new ApiError("VALIDATION", message)
}

export function conflict(message: string): ApiError {
  return new ApiError("CONFLICT", message)
}

export function dockerUnavailable(message = "Docker socket unavailable"): ApiError {
  return new ApiError("DOCKER_UNAVAILABLE", message)
}

export function internal(message = "Internal server error"): ApiError {
  return new ApiError("INTERNAL", message)
}
