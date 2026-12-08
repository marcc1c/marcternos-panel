import {
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile
} from "node:fs/promises"
import { createReadStream, createWriteStream } from "node:fs"
import path from "node:path"
import { pipeline } from "node:stream/promises"
import { eq } from "drizzle-orm"
import type { Db } from "../db/index.js"
import { instances } from "../db/schema.js"
import type { Env } from "../env.js"
import { notFound, validation } from "../lib/errors.js"
import { resolveUnderRoot, toRelativePosix } from "../lib/safe-path.js"

const TEXT_MAX_BYTES = 1_000_000

async function requireInstance(db: Db, id: string) {
  const [row] = await db.select().from(instances).where(eq(instances.id, id)).limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }
  return row
}

function rootFor(env: Env, instanceId: string) {
  return path.join(env.DATA_ROOT, instanceId)
}

export async function listFiles(
  db: Db,
  env: Env,
  instanceId: string,
  relativePath = ""
) {
  await requireInstance(db, instanceId)
  const root = rootFor(env, instanceId)
  await mkdir(root, { recursive: true })
  const target = resolveUnderRoot(root, relativePath)
  const info = await stat(target).catch(() => null)
  if (!info) {
    throw notFound("Path not found")
  }
  if (!info.isDirectory()) {
    throw validation("Path is not a directory")
  }

  const names = await readdir(target)
  const entries = []
  for (const name of names) {
    const full = path.join(target, name)
    const entryStat = await stat(full)
    entries.push({
      name,
      type: entryStat.isDirectory() ? ("dir" as const) : ("file" as const),
      size: entryStat.isFile() ? entryStat.size : 0,
      mtime: entryStat.mtime.toISOString()
    })
  }

  entries.sort((a, b) => {
    if (a.type !== b.type) {
      return a.type === "dir" ? -1 : 1
    }
    return a.name.localeCompare(b.name)
  })

  return {
    path: toRelativePosix(root, target),
    entries
  }
}

export async function readTextFile(
  db: Db,
  env: Env,
  instanceId: string,
  relativePath: string
) {
  await requireInstance(db, instanceId)
  const root = rootFor(env, instanceId)
  const target = resolveUnderRoot(root, relativePath)
  const info = await stat(target).catch(() => null)
  if (!info || !info.isFile()) {
    throw notFound("File not found")
  }
  if (info.size > TEXT_MAX_BYTES) {
    throw validation("File too large to edit as text (max 1MB)")
  }
  const content = await readFile(target, "utf8")
  return {
    path: toRelativePosix(root, target),
    content,
    size: info.size
  }
}

export async function writeTextFile(
  db: Db,
  env: Env,
  instanceId: string,
  relativePath: string,
  content: string
) {
  await requireInstance(db, instanceId)
  if (typeof content !== "string") {
    throw validation("content must be a string")
  }
  if (Buffer.byteLength(content, "utf8") > TEXT_MAX_BYTES) {
    throw validation("Content exceeds 1MB limit")
  }
  const root = rootFor(env, instanceId)
  const target = resolveUnderRoot(root, relativePath)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, content, "utf8")
  return { path: toRelativePosix(root, target), ok: true as const }
}

export async function createDirectory(
  db: Db,
  env: Env,
  instanceId: string,
  relativePath: string
) {
  await requireInstance(db, instanceId)
  const root = rootFor(env, instanceId)
  const target = resolveUnderRoot(root, relativePath)
  await mkdir(target, { recursive: true })
  return { path: toRelativePosix(root, target), ok: true as const }
}

export async function deletePath(
  db: Db,
  env: Env,
  instanceId: string,
  relativePath: string
) {
  await requireInstance(db, instanceId)
  if (!relativePath || relativePath === "." || relativePath === "/") {
    throw validation("Cannot delete instance root")
  }
  const root = rootFor(env, instanceId)
  const target = resolveUnderRoot(root, relativePath)
  await rm(target, { recursive: true, force: true })
  return { ok: true as const }
}

export async function openDownloadStream(
  db: Db,
  env: Env,
  instanceId: string,
  relativePath: string
) {
  await requireInstance(db, instanceId)
  const root = rootFor(env, instanceId)
  const target = resolveUnderRoot(root, relativePath)
  const info = await stat(target).catch(() => null)
  if (!info || !info.isFile()) {
    throw notFound("File not found")
  }
  return {
    stream: createReadStream(target),
    fileName: path.basename(target),
    size: info.size
  }
}

export async function saveUpload(
  db: Db,
  env: Env,
  instanceId: string,
  directoryRelative: string,
  fileName: string,
  fileStream: NodeJS.ReadableStream
) {
  await requireInstance(db, instanceId)
  const safeName = path.basename(fileName)
  if (!safeName || safeName === "." || safeName === "..") {
    throw validation("Invalid file name")
  }
  const root = rootFor(env, instanceId)
  const dir = resolveUnderRoot(root, directoryRelative || "")
  await mkdir(dir, { recursive: true })
  const target = resolveUnderRoot(root, path.posix.join(
    toRelativePosix(root, dir),
    safeName
  ))
  await pipeline(fileStream, createWriteStream(target))
  const info = await stat(target)
  return {
    path: toRelativePosix(root, target),
    size: info.size
  }
}
