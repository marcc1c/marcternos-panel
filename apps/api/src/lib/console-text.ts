const DOCKER_FRAME_HEADER_SIZE = 8

/** CSI with ESC: ESC [ params intermediates final. */
const ANSI_CSI = /\u001b\[[\x30-\x3f]*[\x20-\x2f]*[\x40-\x7e]/g
/** OSC: ESC ] ... BEL or ST. */
const ANSI_OSC = /\u001b\][\s\S]*?(?:\u0007|\u001b\\)/g
/** Other 2-byte ESC sequences (ESC + one char). */
const ANSI_ESC_OTHER = /\u001b[@-Z\\-_]/g
/**
 * Leftover SGR after ESC was stripped (e.g. `[39m`, `[0;39m`).
 * Requires a digit so tags like `[main/INFO]` and `[mc-image-helper]` stay intact.
 * Timestamps `[00:09:51]` are safe because they contain colons, not a trailing `m`.
 */
const ANSI_ORPHAN_SGR = /\[[0-9]+(?:;[0-9]+)*m/g
/** C0 controls except TAB/LF/CR, plus DEL. ESC is removed after ANSI passes. */
const C0_EXCEPT_WHITESPACE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g

function isDockerFrameHeader(buffer: Buffer, offset: number): boolean {
  if (offset + DOCKER_FRAME_HEADER_SIZE > buffer.length) {
    return false
  }
  const streamType = buffer[offset]
  if (streamType !== 0 && streamType !== 1 && streamType !== 2) {
    return false
  }
  if (
    buffer[offset + 1] !== 0 ||
    buffer[offset + 2] !== 0 ||
    buffer[offset + 3] !== 0
  ) {
    return false
  }
  const size = buffer.readUInt32BE(offset + 4)
  return offset + DOCKER_FRAME_HEADER_SIZE + size <= buffer.length
}

function looksLikeDockerMultiplex(buffer: Buffer): boolean {
  return buffer.length >= DOCKER_FRAME_HEADER_SIZE && isDockerFrameHeader(buffer, 0)
}

/** Concatenate stdout/stderr payloads from a Docker multiplexed log/exec buffer. */
export function demuxDockerMultiplexedBuffer(raw: Buffer): Buffer {
  if (!looksLikeDockerMultiplex(raw)) {
    return raw
  }

  const parts: Buffer[] = []
  let offset = 0
  while (offset < raw.length) {
    if (!isDockerFrameHeader(raw, offset)) {
      // Truncated trailing header or non-frame remainder — keep printable remainder only if unframed.
      if (offset + DOCKER_FRAME_HEADER_SIZE > raw.length) {
        break
      }
      parts.push(raw.subarray(offset))
      break
    }
    const size = raw.readUInt32BE(offset + 4)
    parts.push(raw.subarray(offset + DOCKER_FRAME_HEADER_SIZE, offset + DOCKER_FRAME_HEADER_SIZE + size))
    offset += DOCKER_FRAME_HEADER_SIZE + size
  }
  return parts.length > 0 ? Buffer.concat(parts) : Buffer.alloc(0)
}

export function toLogBuffer(raw: unknown): Buffer {
  if (Buffer.isBuffer(raw)) {
    return raw
  }
  if (raw instanceof Uint8Array) {
    return Buffer.from(raw)
  }
  if (typeof raw === "string") {
    return Buffer.from(raw, "utf8")
  }
  return Buffer.alloc(0)
}

/** Strip ANSI/CSI (including orphan SGR) and leftover C0. Keeps UTF-8 and leading tabs. */
export function sanitizeConsoleText(text: string): string {
  return text
    .replace(/^\uFEFF/, "")
    .replace(ANSI_OSC, "")
    .replace(ANSI_CSI, "")
    .replace(ANSI_ESC_OTHER, "")
    .replace(ANSI_ORPHAN_SGR, "")
    .replace(C0_EXCEPT_WHITESPACE, "")
}

export function decodeDockerConsoleBuffer(raw: unknown): string {
  const buffer = toLogBuffer(raw)
  if (buffer.length === 0) {
    return ""
  }
  const payload = demuxDockerMultiplexedBuffer(buffer)
  return sanitizeConsoleText(payload.toString("utf8"))
}

export function splitConsoleLines(text: string): string[] {
  return sanitizeConsoleText(text)
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0)
}
