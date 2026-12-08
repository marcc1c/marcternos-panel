import { createRequire } from "node:module"
import type { Archiver, ArchiverOptions } from "archiver"

type ArchiverFactory = (format: string, options?: ArchiverOptions) => Archiver
type ZipArchiveCtor = new (options?: ArchiverOptions) => Archiver

interface ArchiverModule {
  default?: unknown
  ZipArchive?: ZipArchiveCtor
}

const require = createRequire(import.meta.url)
const mod = require("archiver") as ArchiverModule | ArchiverFactory

function resolveArchiver(): ArchiverFactory {
  if (typeof mod === "function") {
    return mod
  }

  if (typeof mod?.default === "function") {
    return mod.default as ArchiverFactory
  }

  // archiver v8+: ESM named exports, no factory — wrap ZipArchive
  const ZipArchive = mod?.ZipArchive
  if (typeof ZipArchive === "function") {
    return (format: string, options?: ArchiverOptions) => {
      if (format !== "zip") {
        throw new Error(`Unsupported archive format: ${format}`)
      }
      return new ZipArchive(options)
    }
  }

  throw new Error("archiver load failed")
}

export const archiver = resolveArchiver()
