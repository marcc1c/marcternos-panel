/** Softwares that usually expose `/tps` (and often `/mspt`) over RCON. */
const PAPER_LIKE = new Set(["PAPER", "PURPUR", "SPIGOT"])

export function isPaperLikeSoftware(software: string): boolean {
  return PAPER_LIKE.has(software.trim().toUpperCase())
}

export function supportsTickMetrics(software: string): boolean {
  // Paper-like: `/tps` + `/mspt`. Others: try Vanilla `/tick query`.
  return software.trim().length > 0
}

function stripMinecraftNoise(raw: string): string {
  return raw
    .replace(/\u00a7./g, "")
    .replace(/\x1b\[[0-9;]*m/g, "")
    .replace(/\[[^\]]+\]/g, " ")
    .replace(/\*/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

export interface TickMetrics {
  tps: number | null
  mspt: number | null
}

/**
 * Parse Paper/Purpur/Spigot `/tps` and `/mspt`, or Vanilla `/tick query`.
 * Mirrors Marcternos v1 log parsing (1m TPS, MSPT, average time per tick).
 */
export function parseTickMetrics(...outputs: string[]): TickMetrics {
  let tps: number | null = null
  let mspt: number | null = null

  for (const output of outputs) {
    const text = stripMinecraftNoise(output)
    if (!text) {
      continue
    }

    const paperTps = text.match(/TPS from last[^:]*:\s*([0-9]+(?:\.[0-9]+)?)/i)
    if (paperTps) {
      tps = clampTps(Number(paperTps[1]))
    } else {
      const triple = text.match(
        /([0-9]+(?:\.[0-9]+)?)\s*,\s*([0-9]+(?:\.[0-9]+)?)\s*,\s*([0-9]+(?:\.[0-9]+)?)/
      )
      if (triple && /tps/i.test(text)) {
        tps = clampTps(Number(triple[1]))
      }
    }

    const paperMspt = text.match(/MSPT from last[^:]*:\s*([0-9]+(?:\.[0-9]+)?)/i)
    if (paperMspt) {
      mspt = clampMspt(Number(paperMspt[1]))
      continue
    }

    const avgTick = text.match(
      /Average time per tick:\s*([0-9]+(?:\.[0-9]+)?)\s*ms/i
    )
    if (avgTick) {
      mspt = clampMspt(Number(avgTick[1]))
      if (tps == null && mspt != null) {
        tps = clampTps(1000 / Math.max(mspt, 0.001))
      }
      continue
    }

    const slashMs = text.match(
      /([0-9]+(?:\.[0-9]+)?)\s*\/\s*([0-9]+(?:\.[0-9]+)?)\s*\/\s*([0-9]+(?:\.[0-9]+)?)\s*ms/i
    )
    if (slashMs) {
      mspt = clampMspt(Number(slashMs[1]))
      continue
    }

    const mean = text.match(
      /(?:mean|avg|average|median)[:\s]+([0-9]+(?:\.[0-9]+)?)/i
    )
    if (mean) {
      mspt = clampMspt(Number(mean[1]))
    }
  }

  return { tps, mspt }
}

/** @deprecated Prefer parseTickMetrics — kept for tests / callers. */
export function parseTpsFromOutput(output: string): number | null {
  return parseTickMetrics(output).tps
}

/** @deprecated Prefer parseTickMetrics — kept for tests / callers. */
export function parseMsptFromOutput(output: string): number | null {
  return parseTickMetrics(output).mspt
}

function clampTps(value: number): number | null {
  if (!Number.isFinite(value) || value < 0) {
    return null
  }
  return Math.min(20, Math.round(value * 100) / 100)
}

function clampMspt(value: number): number | null {
  if (!Number.isFinite(value) || value < 0) {
    return null
  }
  return Math.round(value * 10) / 10
}
