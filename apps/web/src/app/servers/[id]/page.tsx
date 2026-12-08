"use client"

import { FormEvent, useEffect, useRef, useState } from "react"
import { Copy, RefreshCw, Send, Server, Users } from "lucide-react"
import {
  LOGS_POLL_MS,
  useInstance
} from "@/components/instance-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { apiFetch } from "@/lib/api"
import {
  INSTANCE_SOFTWARE_LABELS,
  type ConsoleCommandResponse
} from "@/lib/types"

export default function InstanceDashboardPage() {
  const { t } = useI18n()
  const {
    instanceId,
    instance,
    busy,
    setBusy,
    setError,
    logs,
    logSource,
    onlineCount,
    canRead,
    canWrite,
    canSeePlayers,
    loadLogs
  } = useInstance()

  const [command, setCommand] = useState("")
  const [commandOutput, setCommandOutput] = useState<string | null>(null)
  const [copyNote, setCopyNote] = useState<string | null>(null)
  const [host, setHost] = useState("localhost")
  const consoleRef = useRef<HTMLPreElement>(null)
  const stickToBottom = useRef(true)

  useEffect(() => {
    if (typeof window !== "undefined") {
      setHost(window.location.hostname || "localhost")
    }
  }, [])

  useEffect(() => {
    if (!canRead) {
      return
    }
    void loadLogs()
    const timer = window.setInterval(() => {
      void loadLogs()
    }, LOGS_POLL_MS)
    return () => window.clearInterval(timer)
  }, [canRead, loadLogs])

  useEffect(() => {
    if (!stickToBottom.current || !consoleRef.current) {
      return
    }
    consoleRef.current.scrollTop = consoleRef.current.scrollHeight
  }, [logs])

  if (!instance) {
    return null
  }

  const address = `${host}:${instance.mcPort}`
  const softwareLabel =
    INSTANCE_SOFTWARE_LABELS[instance.software] ?? instance.software

  const handleConsoleScroll = () => {
    const el = consoleRef.current
    if (!el) {
      return
    }
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight
    stickToBottom.current = distance < 48
  }

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(address)
      setCopyNote(t("instance.copied"))
      window.setTimeout(() => setCopyNote(null), 1600)
    } catch {
      setCopyNote(t("instance.copyFailed"))
      window.setTimeout(() => setCopyNote(null), 1600)
    }
  }

  const handleSendCommand = async (event: FormEvent) => {
    event.preventDefault()
    if (!canWrite || !command.trim()) {
      return
    }
    setBusy(true)
    setError(null)
    setCommandOutput(null)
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

  const playersLabel =
    canSeePlayers && onlineCount !== null
      ? String(onlineCount)
      : t("instance.playersUnavailable")

  return (
    <div className="space-y-6">
      <section
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        aria-label={t("instance.tabDashboard")}
      >
        <article className="glass-card rounded-2xl border-l-4 border-l-violet-500 p-5">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-accent-soft">
              <Users className="size-5 text-accent" aria-hidden />
            </div>
            <p className="font-[family-name:var(--font-display)] text-2xl font-bold text-foreground">
              {playersLabel}
            </p>
          </div>
          <p className="text-xs font-bold tracking-wide text-muted uppercase">
            {t("instance.cardPlayers")}
          </p>
        </article>

        <article className="glass-card rounded-2xl border-l-4 border-l-accent p-5">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-accent-soft">
              <Server className="size-5 text-accent" aria-hidden />
            </div>
            <div className="text-right">
              <p className="font-[family-name:var(--font-display)] text-lg font-bold text-foreground">
                {softwareLabel}
              </p>
              <p className="font-mono text-sm text-muted">{instance.version}</p>
            </div>
          </div>
          <p className="text-xs font-bold tracking-wide text-muted uppercase">
            {t("instance.cardSoftware")}
          </p>
        </article>

        <article className="glass-card rounded-2xl border-l-4 border-l-emerald-500 p-5">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-mono text-lg font-bold text-foreground">
                {address}
              </p>
              {copyNote ? (
                <p className="mt-1 text-xs text-accent-fg" role="status">
                  {copyNote}
                </p>
              ) : null}
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void handleCopyAddress()}
              aria-label={t("instance.copyAddress")}
            >
              <Copy className="size-3.5" aria-hidden />
            </Button>
          </div>
          <p className="text-xs font-bold tracking-wide text-muted uppercase">
            {t("instance.cardAddress")}
          </p>
        </article>

        <article className="glass-card rounded-2xl border-l-4 border-l-amber-500 p-5">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <p className="font-[family-name:var(--font-display)] text-lg font-bold text-foreground">
                {instance.memory}
              </p>
              <p className="mt-1 text-sm text-muted">
                {t("instance.uptimeUnavailable")}
              </p>
            </div>
          </div>
          <p className="text-xs font-bold tracking-wide text-muted uppercase">
            {t("instance.cardMemory")}
          </p>
        </article>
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
            <p className="text-sm text-muted">
              {t("instance.logsMeta", {
                source: logSource || t("common.emDash")
              })}
            </p>
          </div>
          {canRead ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void loadLogs()}
              disabled={busy}
            >
              <RefreshCw className="size-3.5" aria-hidden />
              {t("common.refresh")}
            </Button>
          ) : null}
        </div>

        <pre
          ref={consoleRef}
          onScroll={handleConsoleScroll}
          className="glass-console max-h-[min(60vh,520px)] min-h-72 overflow-auto p-5 text-[11px] leading-relaxed sm:p-6"
        >
          {logs.length > 0 ? logs.join("\n") : t("instance.noLogs")}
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
