/**
 * MSPT color thresholds from Marcternos v1:
 * <=10 blue, <=50 green, <=100 amber, else red.
 */
export function getMsptColor(mspt: number | null | undefined): string {
  if (mspt == null) {
    return "#64748b"
  }
  const value = Number(mspt)
  if (!Number.isFinite(value)) {
    return "#64748b"
  }
  if (value <= 10) {
    return "#3b82f6"
  }
  if (value <= 50) {
    return "#22c55e"
  }
  if (value <= 100) {
    return "#f59e0b"
  }
  return "#ef4444"
}

export function formatTpsDisplay(tps: number | null | undefined): string {
  if (tps == null) {
    return "—"
  }
  return Number(tps).toFixed(1)
}

export function tpsBarPercent(tps: number | null | undefined): number {
  if (tps == null) {
    return 0
  }
  return Math.min(100, Math.max(0, (Number(tps) / 20) * 100))
}

/** MSPT bar scale: 0 ms fills the bar, 75 ms empties it. From 50 ms the tick is considered bad. */
export const MSPT_BAR_MAX = 75
export const MSPT_BAD_AT = 50

export function msptBarPercent(mspt: number | null | undefined): number {
  if (mspt == null) {
    return 0
  }
  const value = Number(mspt)
  if (!Number.isFinite(value)) {
    return 0
  }
  const remaining = ((MSPT_BAR_MAX - value) / MSPT_BAR_MAX) * 100
  return Math.min(100, Math.max(0, remaining))
}

export function msptBadMarkPercent(): number {
  return ((MSPT_BAR_MAX - MSPT_BAD_AT) / MSPT_BAR_MAX) * 100
}
