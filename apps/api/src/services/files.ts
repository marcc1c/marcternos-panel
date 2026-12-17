import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile
} from "node:fs/promises"
import { createReadStream, createWriteStream } from "node:fs"
import path from "node:path"
import { PassThrough } from "node:stream"
import { pipeline } from "node:stream/promises"
import { isPathProtected } from "@marcternos/shared"
import { eq } from "drizzle-orm"
import type { Db } from "../db/index.js"
import { instances } from "../db/schema.js"
import type { Env } from "../env.js"
import { archiver } from "../lib/archiver.js"
import {
  ensureInstanceDataDir,
  ensureMcWritable
} from "../lib/instance-data-dir.js"
import { forbidden, notFound, validation } from "../lib/errors.js"
import { resolveUnderRoot, toRelativePosix } from "../lib/safe-path.js"

function assertMutablePath(relativePath: string, action: string) {
  if (isPathProtected(relativePath)) {
    throw forbidden(`Protected system path — cannot ${action}`)
  }
}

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
  await ensureInstanceDataDir(root)
  const target = resolveUnderRoot(root, relativePath)
  const info = await stat(target).catch(() => null)
  if (!info) {
    throw notFound("Path not found")
  }
  if (!info.isDirectory()) {
    throw validation("Path is not a directory")
  }

  const names = await readdir(target)
  const parentRel = toRelativePosix(root, target)
  const entries = []
  for (const name of names) {
    const full = path.join(target, name)
    const entryStat = await stat(full)
    const entryRel = parentRel ? `${parentRel}/${name}` : name
    entries.push({
      name,
      type: entryStat.isDirectory() ? ("dir" as const) : ("file" as const),
      size: entryStat.isFile() ? entryStat.size : 0,
      mtime: entryStat.mtime.toISOString(),
      protected: isPathProtected(entryRel)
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
  await ensureInstanceDataDir(root)
  const target = resolveUnderRoot(root, relativePath)
  await mkdir(path.dirname(target), { recursive: true })
  await ensureMcWritable(path.dirname(target))
  await writeFile(target, content, "utf8")
  await ensureMcWritable(target)
  return { path: toRelativePosix(root, target), ok: true as const }
}

export async function createDirectory(
  db: Db,
  env: Env,
  instanceId: string,
  relativePath: string
) {
  await requireInstance(db, instanceId)
  assertMutablePath(relativePath, "create here")
  const root = rootFor(env, instanceId)
  await ensureInstanceDataDir(root)
  const target = resolveUnderRoot(root, relativePath)
  await mkdir(target, { recursive: true })
  await ensureMcWritable(target)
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
  assertMutablePath(relativePath, "delete")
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

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** Minecraft server-list image. Always `server-icon.png` at the instance root. */
export async function saveServerIcon(
  db: Db,
  env: Env,
  instanceId: string,
  fileStream: NodeJS.ReadableStream
) {
  await requireInstance(db, instanceId)
  const chunks: Buffer[] = []
  for await (const chunk of fileStream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    if (chunks.reduce((sum, part) => sum + part.length, 0) > 512_000) {
      throw validation("La imagen pasa de 512 KB")
    }
  }
  const body = Buffer.concat(chunks)
  if (body.length < PNG_MAGIC.length || !body.subarray(0, 8).equals(PNG_MAGIC)) {
    throw validation("La foto tiene que ser un PNG")
  }
  const root = rootFor(env, instanceId)
  await ensureInstanceDataDir(root)
  const target = path.join(root, "server-icon.png")
  await writeFile(target, body)
  await ensureMcWritable(target)
  return { path: "server-icon.png", size: body.length }
}

export async function readServerIcon(db: Db, env: Env, instanceId: string) {
  await requireInstance(db, instanceId)
  const target = path.join(rootFor(env, instanceId), "server-icon.png")
  try {
    const info = await stat(target)
    if (!info.isFile()) {
      throw notFound("No server icon")
    }
    return {
      stream: createReadStream(target),
      size: info.size
    }
  } catch (error) {
    if (error instanceof Error && "statusCode" in error) {
      throw error
    }
    throw notFound("No server icon")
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
  await ensureInstanceDataDir(root)
  const dir = resolveUnderRoot(root, directoryRelative || "")
  const dirRel = toRelativePosix(root, dir)
  const targetRel = dirRel ? `${dirRel}/${safeName}` : safeName
  assertMutablePath(targetRel, "upload here")
  await mkdir(dir, { recursive: true })
  await ensureMcWritable(dir)
  const target = resolveUnderRoot(root, targetRel)
  await pipeline(fileStream, createWriteStream(target))
  await ensureMcWritable(target)
  const info = await stat(target)
  return {
    path: toRelativePosix(root, target),
    size: info.size
  }
}

function assertSafeBaseName(name: string): string {
  const safe = path.basename(name.trim())
  if (!safe || safe === "." || safe === "..") {
    throw validation("Invalid file name")
  }
  if (safe.includes("/") || safe.includes("\\")) {
    throw validation("Invalid file name")
  }
  return safe
}

/** Rename a file or folder under the instance root (no path traversal). */
export async function renamePath(
  db: Db,
  env: Env,
  instanceId: string,
  fromRelative: string,
  toName: string
) {
  await requireInstance(db, instanceId)
  if (!fromRelative || fromRelative === "." || fromRelative === "/") {
    throw validation("Cannot rename instance root")
  }
  assertMutablePath(fromRelative, "rename")

  const root = rootFor(env, instanceId)
  const fromAbs = resolveUnderRoot(root, fromRelative)
  const fromInfo = await stat(fromAbs).catch(() => null)
  if (!fromInfo) {
    throw notFound("Path not found")
  }

  const newBase = assertSafeBaseName(toName)
  const parentRel = toRelativePosix(root, path.dirname(fromAbs))
  const toRel = parentRel ? `${parentRel}/${newBase}` : newBase
  assertMutablePath(toRel, "rename to")
  const toAbs = resolveUnderRoot(root, toRel)

  if (fromAbs === toAbs) {
    return { path: toRelativePosix(root, toAbs), ok: true as const }
  }

  const exists = await stat(toAbs).catch(() => null)
  if (exists) {
    throw validation("A file or folder with that name already exists")
  }

  await rename(fromAbs, toAbs)
  return { path: toRelativePosix(root, toAbs), ok: true as const }
}

/** Stream a directory (or single file) as a zip under the instance root. */
export async function openZipDownloadStream(
  db: Db,
  env: Env,
  instanceId: string,
  relativePath: string
) {
  await requireInstance(db, instanceId)
  const root = rootFor(env, instanceId)
  const target = resolveUnderRoot(root, relativePath || "")
  const info = await stat(target).catch(() => null)
  if (!info) {
    throw notFound("Path not found")
  }

  const baseName = path.basename(target) || instanceId
  const fileName = info.isDirectory()
    ? `${baseName}.zip`
    : `${baseName}.zip`
  const pass = new PassThrough()
  const archive = archiver("zip", { zlib: { level: 6 } })

  archive.on("error", (error: Error) => {
    pass.destroy(error)
  })
  archive.pipe(pass)

  if (info.isDirectory()) {
    archive.directory(target, baseName)
  } else {
    archive.file(target, { name: baseName })
  }

  void archive.finalize()

  return {
    stream: pass,
    fileName
  }
}
