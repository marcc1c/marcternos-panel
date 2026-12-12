/**
 * Parse itzg-style memory labels (512M, 2G, 4G) into bytes.
 * Returns null if the label is missing or invalid.
 */
export function parseMemoryLabel(label: string): number | null {
  const trimmed = label.trim()
  if (!trimmed) {
    return null
  }

  const match = /^(\d+(?:\.\d+)?)\s*([kmgt]?i?b?)?$/i.exec(trimmed)
  if (!match) {
    return null
  }

  const amount = Number(match[1])
  if (!Number.isFinite(amount) || amount <= 0) {
    return null
  }

  const unit = (match[2] ?? "b").toLowerCase()
  const multipliers: Record<string, number> = {
    "": 1,
    b: 1,
    k: 1024,
    kb: 1024,
    kib: 1024,
    m: 1024 ** 2,
    mb: 1024 ** 2,
    mib: 1024 ** 2,
    g: 1024 ** 3,
    gb: 1024 ** 3,
    gib: 1024 ** 3,
    t: 1024 ** 4,
    tb: 1024 ** 4,
    tib: 1024 ** 4
  }

  const factor = multipliers[unit]
  if (factor == null) {
    return null
  }

  return Math.floor(amount * factor)
}

/** Format bytes as a compact itzg MEMORY label (e.g. 1536M, 2G). */
export function formatMemoryLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0M"
  }

  const gib = 1024 ** 3
  const mib = 1024 ** 2

  if (bytes % gib === 0) {
    return `${bytes / gib}G`
  }

  const asM = Math.max(1, Math.floor(bytes / mib))
  if (asM % 1024 === 0) {
    return `${asM / 1024}G`
  }

  return `${asM}M`
}

export interface McMemoryBudget {
  /** Docker HostConfig.Memory hard cap (bytes). */
  containerLimitBytes: number
  /** JVM heap passed to itzg MEMORY= (clamped under the hard cap). */
  heapBytes: number
  heapLabel: string
}

/**
 * Hard-cap each MC container at `limitLabel` (default 4G).
 * JVM heap is clamped below that so native/OS overhead still fits.
 */
export function resolveMcMemoryBudget(
  requestedHeapLabel: string,
  limitLabel: string,
  nativeHeadroomRatio = 0.25
): McMemoryBudget | null {
  const containerLimitBytes = parseMemoryLabel(limitLabel)
  if (containerLimitBytes == null || containerLimitBytes <= 0) {
    return null
  }

  const requestedHeap = parseMemoryLabel(requestedHeapLabel)
  if (requestedHeap == null || requestedHeap <= 0) {
    return null
  }

  const headroom = Math.min(
    Math.max(256 * 1024 * 1024, Math.floor(containerLimitBytes * nativeHeadroomRatio)),
    Math.floor(containerLimitBytes * 0.5)
  )
  const maxHeap = Math.max(64 * 1024 * 1024, containerLimitBytes - headroom)
  const heapBytes = Math.min(requestedHeap, maxHeap)

  return {
    containerLimitBytes,
    heapBytes,
    heapLabel: formatMemoryLabel(heapBytes)
  }
}
