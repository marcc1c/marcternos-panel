"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react"
import { useI18n } from "@/i18n/locale-provider"
import { ApiError, apiFetch } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import {
  canManageBackups,
  canManageFiles,
  canManagePlayers,
  canReadConsole,
  canRestartInstance,
  canStartInstance,
  canStopInstance,
  canUpdateInstance,
  canViewBackups,
  canViewFiles,
  canViewPlayers,
  canWriteConsole
} from "@/lib/permissions"
import type {
  Instance,
  InstanceStats,
  LogsResponse,
  PlayersResponse
} from "@/lib/types"

/** Slower polls on low-RAM/CPU hosts — fewer RCON + Docker API hits. */
const STATUS_POLL_MS = 15000
const PLAYERS_POLL_MS = 15000
const LOGS_POLL_MS = 10000
const STATS_POLL_MS = 15000

interface InstanceContextValue {
  instanceId: string
  instance: Instance | null
  error: string | null
  setError: (value: string | null) => void
  busy: boolean
  setBusy: (value: boolean) => void
  logs: string[]
  logSource: string
  players: PlayersResponse | null
  onlineCount: number | null
  stats: InstanceStats | null
  canRead: boolean
  canWrite: boolean
  canSeePlayers: boolean
  canEditPlayers: boolean
  canEditProps: boolean
  canSeeBackups: boolean
  canEditBackups: boolean
  canSeeFiles: boolean
  canEditFiles: boolean
  canStart: boolean
  canStop: boolean
  canRestart: boolean
  loadInstance: () => Promise<void>
  loadLogs: () => Promise<void>
  loadPlayers: () => Promise<void>
  loadStats: () => Promise<void>
  handleStart: () => Promise<void>
  handleStop: () => Promise<void>
  handleRestart: () => Promise<void>
  refreshStatus: () => Promise<void>
}

const InstanceContext = createContext<InstanceContextValue | null>(null)

interface InstanceProviderProps {
  instanceId: string
  children: ReactNode
}

export function InstanceProvider({
  instanceId,
  children
}: InstanceProviderProps) {
  const { me, isLoading } = useAuth()
  const { t } = useI18n()

  const [instance, setInstance] = useState<Instance | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [logs, setLogs] = useState<string[]>([])
  const [logSource, setLogSource] = useState("")
  const [players, setPlayers] = useState<PlayersResponse | null>(null)
  const [stats, setStats] = useState<InstanceStats | null>(null)

  const canRead = canReadConsole(me, instanceId)
  const canWrite = canWriteConsole(me, instanceId)
  const canSeePlayers = canViewPlayers(me, instanceId)
  const canEditPlayers = canManagePlayers(me, instanceId)
  const canEditProps = canUpdateInstance(me, instanceId)
  const canSeeBackups = canViewBackups(me, instanceId)
  const canEditBackups = canManageBackups(me, instanceId)
  const canSeeFiles = canViewFiles(me, instanceId)
  const canEditFiles = canManageFiles(me, instanceId)
  const canStart = canStartInstance(me, instanceId)
  const canStop = canStopInstance(me, instanceId)
  const canRestart = canRestartInstance(me, instanceId)

  const loadInstance = useCallback(async () => {
    try {
      const data = await apiFetch<Instance>(`/api/instances/${instanceId}`)
      setInstance(data)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return
      }
      setError(err instanceof Error ? err.message : t("instance.loadError"))
    }
  }, [instanceId, t])

  const loadLogs = useCallback(async () => {
    if (!canRead) {
      return
    }
    try {
      const data = await apiFetch<LogsResponse>(
        `/api/instances/${instanceId}/logs?tail=200`
      )
      setLogs(data.lines ?? [])
      setLogSource(data.source)
    } catch (err) {
      setError(err instanceof Error ? err.message : t("instance.logsError"))
    }
  }, [canRead, instanceId, t])

  const loadPlayers = useCallback(async () => {
    if (!canSeePlayers) {
      return
    }
    try {
      const data = await apiFetch<PlayersResponse>(
        `/api/instances/${instanceId}/players`
      )
      setPlayers(data)
    } catch {
      // Keep last known players; dashboard shows unavailable cleanly
    }
  }, [canSeePlayers, instanceId])

  const loadStats = useCallback(async () => {
    try {
      const data = await apiFetch<InstanceStats>(
        `/api/instances/${instanceId}/stats`
      )
      setStats(data)
    } catch {
      // Keep last known stats
    }
  }, [instanceId])

  const refreshStatus = useCallback(async () => {
    await loadInstance()
    await loadStats()
  }, [loadInstance, loadStats])

  const handleStart = useCallback(async () => {
    if (!canStart) {
      return
    }
    setBusy(true)
    setError(null)
    try {
      const updated = await apiFetch<Instance>(
        `/api/instances/${instanceId}/start`,
        { method: "POST", body: {} }
      )
      setInstance(updated)
      await loadInstance()
    } catch (err) {
      setError(err instanceof Error ? err.message : t("instance.startError"))
    } finally {
      setBusy(false)
    }
  }, [canStart, instanceId, loadInstance, t])

  const handleStop = useCallback(async () => {
    if (!canStop) {
      return
    }
    setBusy(true)
    setError(null)
    try {
      const updated = await apiFetch<Instance>(
        `/api/instances/${instanceId}/stop`,
        { method: "POST", body: {} }
      )
      setInstance(updated)
      await loadInstance()
    } catch (err) {
      setError(err instanceof Error ? err.message : t("instance.stopError"))
    } finally {
      setBusy(false)
    }
  }, [canStop, instanceId, loadInstance, t])

  const handleRestart = useCallback(async () => {
    if (!canRestart) {
      return
    }
    setBusy(true)
    setError(null)
    try {
      const updated = await apiFetch<Instance>(
        `/api/instances/${instanceId}/restart`,
        { method: "POST", body: {} }
      )
      setInstance(updated)
      await loadInstance()
    } catch (err) {
      setError(err instanceof Error ? err.message : t("instance.restartError"))
    } finally {
      setBusy(false)
    }
  }, [canRestart, instanceId, loadInstance, t])

  useEffect(() => {
    if (!isLoading && me && instanceId) {
      void loadInstance()
    }
  }, [isLoading, me, instanceId, loadInstance])

  useEffect(() => {
    if (!me || !instanceId) {
      return
    }
    const timer = window.setInterval(() => {
      void loadInstance()
    }, STATUS_POLL_MS)
    return () => window.clearInterval(timer)
  }, [me, instanceId, loadInstance])

  useEffect(() => {
    if (!me || !instanceId || !canSeePlayers) {
      return
    }
    void loadPlayers()
    const timer = window.setInterval(() => {
      void loadPlayers()
    }, PLAYERS_POLL_MS)
    return () => window.clearInterval(timer)
  }, [me, instanceId, canSeePlayers, loadPlayers])

  useEffect(() => {
    if (!me || !instanceId) {
      return
    }
    void loadStats()
    const timer = window.setInterval(() => {
      void loadStats()
    }, STATS_POLL_MS)
    return () => window.clearInterval(timer)
  }, [me, instanceId, loadStats])

  const onlineCount = useMemo(() => {
    if (!canSeePlayers || !players) {
      return null
    }
    return players.online.length
  }, [canSeePlayers, players])

  const value = useMemo<InstanceContextValue>(
    () => ({
      instanceId,
      instance,
      error,
      setError,
      busy,
      setBusy,
      logs,
      logSource,
      players,
      onlineCount,
      stats,
      canRead,
      canWrite,
      canSeePlayers,
      canEditPlayers,
      canEditProps,
      canSeeBackups,
      canEditBackups,
      canSeeFiles,
      canEditFiles,
      canStart,
      canStop,
      canRestart,
      loadInstance,
      loadLogs,
      loadPlayers,
      loadStats,
      handleStart,
      handleStop,
      handleRestart,
      refreshStatus
    }),
    [
      instanceId,
      instance,
      error,
      busy,
      logs,
      logSource,
      players,
      onlineCount,
      stats,
      canRead,
      canWrite,
      canSeePlayers,
      canEditPlayers,
      canEditProps,
      canSeeBackups,
      canEditBackups,
      canSeeFiles,
      canEditFiles,
      canStart,
      canStop,
      canRestart,
      loadInstance,
      loadLogs,
      loadPlayers,
      loadStats,
      handleStart,
      handleStop,
      handleRestart,
      refreshStatus
    ]
  )

  return (
    <InstanceContext.Provider value={value}>{children}</InstanceContext.Provider>
  )
}

export function useInstance() {
  const ctx = useContext(InstanceContext)
  if (!ctx) {
    throw new Error("useInstance must be used within InstanceProvider")
  }
  return ctx
}

export { LOGS_POLL_MS }
