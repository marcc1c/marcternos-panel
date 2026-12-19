"use client"

import { FormEvent, useEffect, useRef, useState } from "react"
import {
  Activity,
  Boxes,
  Check,
  Copy,
  Cpu,
  Eraser,
  Gauge,
  HardDrive,
  MemoryStick,
  RefreshCw,
  Send,
  Server,
  Users
} from "lucide-react"
import {
  LOGS_POLL_MS,
  useInstance
} from "@/components/instance-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { apiFetch } from "@/lib/api"
import {
  formatTpsDisplay,
  getMsptColor,
  msptBadMarkPercent,
  msptBarPercent,
  tpsBarPercent
} from "@/lib/tick-colors"
import {
  INSTANCE_SOFTWARE_LABELS,
  type ConsoleCommandResponse,
  type InstanceSoftware
} from "@/lib/types"
import { copyToClipboard } from "@/lib/utils"

function formatUptime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m`
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m ${String(seconds).padStart(2, "0")}s`
  }
  if (minutes > 0) {
    return `${minutes}m ${String(seconds).padStart(2, "0")}s`
  }
  return `${seconds}s`
}

export default function InstanceDashboardPage() {
  const { t } = useI18n()
  const {
    instanceId,
    instance,
    busy,
    setBusy,
    setError,
    logs,
    onlineCount,
    stats,
    canRead,
    canWrite,
    canSeePlayers,
    loadLogs
  } = useInstance()

  const [command, setCommand] = useState("")
  const [commandOutput, setCommandOutput] = useState<string | null>(null)
  const [addressCopied, setAddressCopied] = useState(false)
  const [consoleCopied, setConsoleCopied] = useState(false)
  const [copyStatus, setCopyStatus] = useState<string | null>(null)
  const [consoleNote, setConsoleNote] = useState<string | null>(null)
  const [consolePaused, setConsolePaused] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [clearedView, setClearedView] = useState(false)
  const [host, setHost] = useState("")
  const consoleRef = useRef<HTMLPreElement>(null)
  const stickToBottom = useRef(true)
  const addressCopyTimer = useRef<number | null>(null)
  const consoleCopyTimer = useRef<number | null>(null)
  const copyStatusTimer = useRef<number | null>(null)

  const COPY_FEEDBACK_MS = 1500

  const clearTimer = (timerRef: { current: number | null }) => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  const flashCopied = (
    setCopied: (value: boolean) => void,
    timerRef: { current: number | null }
  ) => {
    setCopied(true)
    clearTimer(timerRef)
    timerRef.current = window.setTimeout(() => {
      setCopied(false)
      timerRef.current = null
    }, COPY_FEEDBACK_MS)
  }

  const flashCopyStatus = (message: string) => {
    setCopyStatus(message)
    clearTimer(copyStatusTimer)
    copyStatusTimer.current = window.setTimeout(() => {
      setCopyStatus(null)
      copyStatusTimer.current = null
    }, COPY_FEEDBACK_MS)
  }

  useEffect(() => {
    if (!stats?.running || !stats.startedAt) {
      return
    }
    setNowMs(Date.now())
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => {
      window.clearInterval(timer)
    }
  }, [stats?.running, stats?.startedAt])

  useEffect(() => {
    return () => {
      clearTimer(addressCopyTimer)
      clearTimer(consoleCopyTimer)
      clearTimer(copyStatusTimer)
    }
  }, [])

  useEffect(() => {
    if (stats?.connectHost) {
      setHost(stats.connectHost)
    }
  }, [stats?.connectHost])

  useEffect(() => {
    if (!canRead || consolePaused) {
      return
    }
    void loadLogs()
    const timer = window.setInterval(() => {
      void loadLogs()
    }, LOGS_POLL_MS)
    return () => window.clearInterval(timer)
  }, [canRead, consolePaused, loadLogs])

  useEffect(() => {
    if (clearedView || !stickToBottom.current || !consoleRef.current) {
      return
    }
    consoleRef.current.scrollTop = consoleRef.current.scrollHeight
  }, [logs, clearedView])

  if (!instance) {
    return null
  }

  const address = host ? `${host}:${instance.mcPort}` : `:${instance.mcPort}`
  const cpuPercent = stats?.running ? (stats.cpuPercent ?? 0) : 0
  const cpuLabel =
    stats?.running && stats.cpuPercent != null
      ? `${stats.cpuPercent}%`
      : t("common.emDash")
  const ramLabel =
    stats?.memoryLabel && stats.running
      ? stats.memoryLabel
      : instance.memory
  const ramPercent = stats?.running ? (stats.memoryPercent ?? 0) : 0
  const playersLabel =
    canSeePlayers && onlineCount !== null
      ? String(onlineCount)
      : t("instance.playersUnavailable")
  const softwareKey = (stats?.software || instance.software) as InstanceSoftware
  const softwareLabel =
    INSTANCE_SOFTWARE_LABELS[softwareKey] ?? softwareKey
  const versionLabel =
    stats?.displayVersion && stats.displayVersion !== "—"
      ? stats.displayVersion
      : instance.version && instance.version.toUpperCase() !== "LATEST"
        ? instance.version
        : t("common.emDash")
  const worldSizeLabel = stats?.worldSizeLabel ?? t("common.emDash")
  const liveTps = stats?.running ? (stats.tps ?? null) : null
  const liveMspt = stats?.running ? (stats.mspt ?? null) : null
  const tpsLabel = formatTpsDisplay(liveTps)
  const msptLabel =
    liveMspt != null ? `${liveMspt.toFixed(1)} ms` : t("common.emDash")
  const msptColor = getMsptColor(liveMspt)
  const tpsPct = tpsBarPercent(liveTps)
  const msptPct = msptBarPercent(liveMspt)
  const msptMarkPct = msptBadMarkPercent()
  const startedAtMs = stats?.startedAt ? Date.parse(stats.startedAt) : Number.NaN
  const uptimeLabel =
    stats?.running && Number.isFinite(startedAtMs)
      ? t("instance.uptimeActive", {
          uptime: formatUptime(nowMs - startedAtMs)
        })
      : t("status.stopped")
  const visibleLogs = clearedView ? [] : logs
  const consoleText =
    visibleLogs.length > 0 ? visibleLogs.join("\n") : t("instance.noLogs")

  const handleConsoleScroll = () => {
    const el = consoleRef.current
    if (!el) {
      return
    }
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight
    stickToBottom.current = distance < 48
  }

  const flashConsoleNote = (message: string) => {
    setConsoleNote(message)
    window.setTimeout(() => setConsoleNote(null), 1600)
  }

  const handleCopyAddress = async () => {
    try {
      await copyToClipboard(address)
      flashCopied(setAddressCopied, addressCopyTimer)
      flashCopyStatus(t("instance.copied"))
    } catch {
      setAddressCopied(false)
      clearTimer(addressCopyTimer)
      flashCopyStatus(t("instance.copyFailed"))
    }
  }

  const handleCopyConsole = async () => {
    try {
      await copyToClipboard(
        visibleLogs.length > 0 ? visibleLogs.join("\n") : ""
      )
      flashCopied(setConsoleCopied, consoleCopyTimer)
      flashCopyStatus(t("instance.consoleCopied"))
    } catch {
      setConsoleCopied(false)
      clearTimer(consoleCopyTimer)
      flashCopyStatus(t("instance.copyFailed"))
    }
  }

  const handleClearConsole = () => {
    setClearedView(true)
    setConsolePaused(true)
    stickToBottom.current = true
    flashConsoleNote(t("instance.consoleCleared"))
  }

  const handleRefreshConsole = async () => {
    setClearedView(false)
    setConsolePaused(false)
    await loadLogs()
  }

  const handleSendCommand = async (event: FormEvent) => {
    event.preventDefault()
    if (!canWrite || !command.trim()) {
      return
    }
    setBusy(true)
    setError(null)
    setCommandOutput(null)
    setClearedView(false)
    setConsolePaused(false)
    try {
      const result = await apiFetch<ConsoleCommandResponse>(
        `/api/instances/${instanceId}/console`,
        { method: "POST", body: { command: command.trim() } }
      )
      setCommandOutput(result.output || t("instance.noOutput"))
      setCommand("")
      await loadLogs()
    } catch (err) {
      setError(err instanceof Error ? err.message : t("instance.commandError"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <span className="sr-only" role="status" aria-live="polite">
        {copyStatus ?? ""}
      </span>
      <section className="space-y-3" aria-label={t("instance.resourcesAria")}>
        <div className="grid gap-3 sm:grid-cols-3">
          <article className="glass-card rounded-2xl border-l-4 border-l-accent p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-xl bg-accent-soft">
                  <Cpu className="size-4 text-accent" aria-hidden />
                </div>
                <p className="text-xs font-bold tracking-wide text-muted uppercase">
                  {t("instance.cardCpu")}
                </p>
              </div>
              <p className="font-[family-name:var(--font-display)] text-xl font-bold text-foreground">
                {cpuLabel}
              </p>
            </div>
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full max-w-full rounded-full bg-accent transition-[width]"
                style={{ width: `${Math.min(100, Math.max(0, cpuPercent))}%` }}
              />
            </div>
          </article>

          <article className="glass-card rounded-2xl border-l-4 border-l-emerald-500 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10">
                  <MemoryStick className="size-4 text-emerald-500" aria-hidden />
                </div>
                <p className="text-xs font-bold tracking-wide text-muted uppercase">
                  {t("instance.cardMemory")}
                </p>
              </div>
              <p className="truncate font-[family-name:var(--font-display)] text-lg font-bold text-foreground">
                {ramLabel}
              </p>
            </div>
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full max-w-full rounded-full bg-emerald-500 transition-[width]"
                style={{ width: `${Math.min(100, Math.max(0, ramPercent))}%` }}
              />
            </div>
          </article>

          <article className="glass-card rounded-2xl border-l-4 border-l-amber-500 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-xl bg-amber-500/10">
                  <HardDrive className="size-4 text-amber-500" aria-hidden />
                </div>
                <p className="text-xs font-bold tracking-wide text-muted uppercase">
                  {t("instance.cardWorldSize")}
                </p>
              </div>
              <p className="font-[family-name:var(--font-display)] text-xl font-bold text-foreground">
                {worldSizeLabel}
              </p>
            </div>
          </article>
        </div>
      </section>

      <section className="space-y-3" aria-label={t("instance.identityAria")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <article className="glass-card rounded-2xl border-l-4 border-l-orange-500 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-xl bg-orange-500/10">
                  <Boxes className="size-4 text-orange-400" aria-hidden />
                </div>
                <p className="text-xs font-bold tracking-wide text-muted uppercase">
                  {t("instance.cardSoftware")}
                </p>
              </div>
              <div className="text-right">
                <p className="font-[family-name:var(--font-display)] text-lg font-bold text-foreground">
                  {softwareLabel}
                </p>
                <p className="font-mono text-sm text-muted">{versionLabel}</p>
              </div>
            </div>
          </article>

          <article className="glass-card rounded-2xl border-l-4 border-l-sky-500 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/10">
                  <Server className="size-4 text-sky-400" aria-hidden />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold tracking-wide text-muted uppercase">
                    {t("instance.cardAddress")}
                  </p>
                  <p className="truncate font-mono text-base font-bold text-foreground">
                    {address}
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void handleCopyAddress()}
                aria-label={
                  addressCopied
                    ? t("instance.copied")
                    : t("instance.copyAddress")
                }
              >
                {addressCopied ? (
                  <Check className="size-3.5 text-emerald-500" aria-hidden />
                ) : (
                  <Copy className="size-3.5" aria-hidden />
                )}
              </Button>
            </div>
          </article>
        </div>
      </section>

      <section className="space-y-3" aria-label={t("instance.performanceAria")}>
        <div className="grid gap-3 sm:grid-cols-3">
          <article className="glass-card rounded-2xl border-l-4 border-l-amber-500 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-xl bg-amber-500/10">
                  <Gauge className="size-4 text-amber-500" aria-hidden />
                </div>
                <p className="text-xs font-bold tracking-wide text-muted uppercase">
                  {t("instance.cardTps")}
                </p>
              </div>
              <p
                className={`font-[family-name:var(--font-display)] text-xl font-bold ${
                  liveTps != null ? "text-foreground" : "text-muted"
                }`}
              >
                {tpsLabel}
              </p>
            </div>
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full max-w-full rounded-full transition-[width,background-color]"
                style={{
                  width: `${tpsPct}%`,
                  backgroundColor: msptColor
                }}
              />
            </div>
          </article>

          <article className="glass-card rounded-2xl border-l-4 border-l-rose-500 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-xl bg-rose-500/10">
                  <Activity className="size-4 text-rose-400" aria-hidden />
                </div>
                <p className="text-xs font-bold tracking-wide text-muted uppercase">
                  {t("instance.cardMspt")}
                </p>
              </div>
              <p
                className={`font-[family-name:var(--font-display)] text-xl font-bold ${
                  liveMspt != null ? "text-foreground" : "text-muted"
                }`}
              >
                {msptLabel}
              </p>
            </div>
            <div className="relative mt-3 h-1 overflow-visible rounded-full bg-surface-muted">
              <div
                className="h-full max-w-full rounded-full transition-[width,background-color]"
                style={{
                  width: `${msptPct}%`,
                  backgroundColor: msptColor
                }}
              />
              <span
                className="absolute top-1/2 h-2.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500"
                style={{ left: `${msptMarkPct}%` }}
                aria-hidden
              />
            </div>
          </article>

          <article className="glass-card rounded-2xl border-l-4 border-l-violet-500 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-xl bg-violet-500/10">
                  <Users className="size-4 text-violet-400" aria-hidden />
                </div>
                <p className="text-xs font-bold tracking-wide text-muted uppercase">
                  {t("instance.cardPlayers")}
                </p>
              </div>
              <p className="font-[family-name:var(--font-display)] text-xl font-bold text-foreground">
                {playersLabel}
              </p>
            </div>
          </article>
        </div>
      </section>

      <section
        className="glass-card overflow-hidden rounded-[28px]"
        aria-label={t("instance.liveConsole")}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-muted/30 px-5 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className="size-2.5 rounded-full bg-emerald-500 shadow-[0_0_10px_rgba(34,197,94,0.5)]"
              aria-hidden
            />
            <h2 className="text-base font-bold text-foreground">
              {t("instance.liveConsole")}
            </h2>
            <p
              className={
                stats?.running
                  ? "rounded-full bg-emerald-500/15 px-3 py-1 text-base font-bold tracking-wide text-emerald-400 ring-1 ring-emerald-500/40"
                  : "text-sm font-medium text-muted"
              }
            >
              {uptimeLabel}
            </p>
            {consoleNote ? (
              <p className="text-xs text-accent-fg" role="status">
                {consoleNote}
              </p>
            ) : null}
          </div>
          {canRead ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void handleCopyConsole()}
                aria-label={
                  consoleCopied
                    ? t("instance.consoleCopied")
                    : t("instance.copyConsoleAria")
                }
              >
                {consoleCopied ? (
                  <Check className="size-3.5 text-emerald-500" aria-hidden />
                ) : (
                  <Copy className="size-3.5" aria-hidden />
                )}
                {t("instance.copyConsole")}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={handleClearConsole}
                aria-label={t("instance.clearConsoleAria")}
              >
                <Eraser className="size-3.5" aria-hidden />
                {t("instance.clearConsole")}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void handleRefreshConsole()}
                disabled={busy}
                aria-label={t("common.refresh")}
              >
                <RefreshCw className="size-3.5" aria-hidden />
                {t("common.refresh")}
              </Button>
            </div>
          ) : null}
        </div>

        <pre
          ref={consoleRef}
          onScroll={handleConsoleScroll}
          className="glass-console max-h-[min(60vh,520px)] min-h-72 overflow-auto p-5 text-[11px] leading-relaxed sm:p-6"
        >
          {consoleText}
        </pre>

        <div className="border-t border-border bg-background/40 px-4 py-4 sm:px-5">
          {canWrite ? (
            <form
              onSubmit={(event) => void handleSendCommand(event)}
              className="flex flex-col gap-3 sm:flex-row"
            >
              <Input
                aria-label={t("instance.commandAria")}
                placeholder={t("instance.commandPlaceholder")}
                value={command}
                onChange={(event) => setCommand(event.target.value)}
                className="flex-1 font-mono"
              />
              <Button type="submit" disabled={busy || !command.trim()}>
                <Send className="size-4" aria-hidden />
                {t("instance.send")}
              </Button>
            </form>
          ) : (
            <p className="text-sm text-muted">{t("instance.consoleReadOnly")}</p>
          )}
          {commandOutput ? (
            <pre className="mt-3 rounded-xl bg-surface p-3 font-mono text-sm text-foreground ring-1 ring-border">
              {commandOutput}
            </pre>
          ) : null}
        </div>
      </section>
    </div>
  )
}
