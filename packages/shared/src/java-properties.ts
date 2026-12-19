const JAVA_SIMPLE_ESCAPES: Record<string, string> = {
  t: "\t",
  n: "\n",
  r: "\r",
  f: "\f"
}

/** Decode server.properties bytes: UTF-8 when valid, otherwise ISO-8859-1. */
export function decodePropertiesBytes(bytes: Uint8Array): string {
  let offset = 0
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
  ) {
    offset = 3
  }

  const slice = offset === 0 ? bytes : bytes.subarray(offset)
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(slice)
  } catch {
    return new TextDecoder("iso-8859-1").decode(slice)
  }
}

/** Java Properties unescape: \\uXXXX, \\n, \\t, and a lone backslash before any other char. */
export function unescapeJavaPropertiesValue(input: string): string {
  let out = ""
  for (let index = 0; index < input.length; index += 1) {
    const current = input[index]
    if (current !== "\\") {
      out += current
      continue
    }

    const next = input[index + 1]
    if (next === undefined) {
      out += "\\"
      break
    }

    if (next === "u") {
      let hexStart = index + 1
      while (input[hexStart] === "u") {
        hexStart += 1
      }
      const hex = input.slice(hexStart, hexStart + 4)
      if (/^[0-9a-fA-F]{4}$/.test(hex)) {
        out += String.fromCharCode(Number.parseInt(hex, 16))
        index = hexStart + 3
        continue
      }
    }

    const mapped = JAVA_SIMPLE_ESCAPES[next]
    if (mapped !== undefined) {
      out += mapped
      index += 1
      continue
    }

    out += next
    index += 1
  }
  return out
}

/** Keep values on one line and preserve Unicode as UTF-8. */
export function escapeJavaPropertiesValue(input: string): string {
  let out = ""
  for (const current of input) {
    if (current === "\\") {
      out += "\\\\"
      continue
    }
    if (current === "\n") {
      out += "\\n"
      continue
    }
    if (current === "\r") {
      out += "\\r"
      continue
    }
    if (current === "\t") {
      out += "\\t"
      continue
    }
    if (current === "\f") {
      out += "\\f"
      continue
    }
    const code = current.charCodeAt(0)
    if (code < 0x20) {
      out += `\\u${code.toString(16).padStart(4, "0")}`
      continue
    }
    out += current
  }
  return out
}

export function parseJavaProperties(raw: string): Record<string, string> {
  const result: Record<string, string> = {}
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("!")) {
      continue
    }
    const eqIndex = trimmed.indexOf("=")
    if (eqIndex === -1) {
      continue
    }
    const key = unescapeJavaPropertiesValue(trimmed.slice(0, eqIndex).trim())
    const value = unescapeJavaPropertiesValue(trimmed.slice(eqIndex + 1))
    if (key) {
      result[key] = value
    }
  }
  return result
}

export function serializeJavaProperties(
  properties: Record<string, string>,
  trailingNewline = true
): string {
  const lines = Object.entries(properties)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(
      ([key, value]) =>
        `${escapeJavaPropertiesValue(key)}=${escapeJavaPropertiesValue(value)}`
    )
  const body = lines.join("\n")
  if (!trailingNewline) {
    return body
  }
  return `${body}\n`
}

/**
 * Repair UTF-8 text that was decoded as Latin-1 (`Â§`, `âš¡`).
 * Leaves U+FFFD untouched: those bytes are already lost.
 */
export function repairUtf8Mojibake(value: string): string {
  if (!value || value.includes("\uFFFD")) {
    return value
  }

  let hasHighLatin1 = false
  const codes: number[] = []
  for (const current of value) {
    const code = current.charCodeAt(0)
    if (code > 255) {
      return value
    }
    if (code >= 128) {
      hasHighLatin1 = true
    }
    codes.push(code)
  }

  if (!hasHighLatin1) {
    return value
  }

  try {
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(
      Uint8Array.from(codes)
    )
    return decoded === value ? value : decoded
  } catch {
    return value
  }
}

function unescapeUnicodeEscapesOnly(value: string): string {
  return value.replace(/\\u+([0-9a-fA-F]{4})/g, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16))
  )
}

function repairAuditString(value: string, fullJavaUnescape: boolean): string {
  const repaired = unescapeUnicodeEscapesOnly(repairUtf8Mojibake(value))
  if (!fullJavaUnescape) {
    return repaired
  }
  return unescapeJavaPropertiesValue(repaired)
}

/** Repair audit meta in place-copy form. Does not invent glyphs for U+FFFD. */
export function repairAuditMeta(meta: unknown): unknown {
  if (typeof meta === "string") {
    return repairAuditString(meta, false)
  }
  if (Array.isArray(meta)) {
    return meta.map((item) => repairAuditMeta(item))
  }
  if (!meta || typeof meta !== "object") {
    return meta
  }

  const record = meta as Record<string, unknown>
  const isMotdChange = record.key === "motd"
  const next: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(record)) {
    if (typeof value === "string" && (key === "from" || key === "to" || key === "motd")) {
      next[key] = repairAuditString(value, isMotdChange || key === "motd")
      continue
    }
    next[key] = repairAuditMeta(value)
  }
  return next
}
