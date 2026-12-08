import path from "node:path"
import { validation } from "./errors.js"

/**
 * Resolve a user-supplied relative path under `rootDir`.
 * Rejects absolute paths, empty escapes, and any result outside root.
 */
export function resolveUnderRoot(rootDir: string, relativePath = ""): string {
  const root = path.resolve(rootDir)
  const normalizedInput = String(relativePath ?? "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")

  if (normalizedInput.includes("\0")) {
    throw validation("Invalid path")
  }

  const segments = normalizedInput.split("/").filter((part) => part.length > 0)
  for (const segment of segments) {
    if (segment === ".." || segment === ".") {
      throw validation("Path traversal is not allowed")
    }
    if (segment.includes(":") && process.platform === "win32") {
      throw validation("Invalid path segment")
    }
  }

  const resolved = path.resolve(root, ...segments)
  const relative = path.relative(root, resolved)

  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw validation("Path escapes instance root")
  }

  return resolved
}

export function toRelativePosix(rootDir: string, absolutePath: string): string {
  const root = path.resolve(rootDir)
  const relative = path.relative(root, path.resolve(absolutePath))
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw validation("Path escapes instance root")
  }
  return relative.split(path.sep).join("/")
}
