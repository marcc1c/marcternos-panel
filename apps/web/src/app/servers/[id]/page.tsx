"use client"

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { ArrowLeft, RefreshCw, Send } from "lucide-react"
import { AppShell } from "@/components/app-shell"
import { InstanceFilesPanel } from "@/components/instance-files-panel"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { Field, Input } from "@/components/ui/field"
import { ApiError, apiFetch, getApiBaseUrl } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import {
  canManageBackups,
  canManageFiles,
  canManagePlayers,
  canReadConsole,
  canUpdateInstance,
  canViewBackups,
  canViewFiles,
  canViewPlayers,
  canWriteConsole
} from "@/lib/permissions"
import {
  INSTANCE_SOFTWARE_LABELS,
  type BackupItem,
  type BackupsResponse,
  type ConsoleCommandResponse,
  type Instance,
  type LogsResponse,
  type PlayersResponse,
  type PropertiesResponse
} from "@/lib/types"
import { cn } from "@/lib/utils"

type TabId = "console" | "players" | "properties" | "backups" | "files"

export default function InstanceDetailPage() {
  const params = useParams<{ id: string }>()
  const instanceId = params.id
  const { me, isLoading } = useAuth()

  const [tab, setTab] = useState<TabId>("console")
  const [instance, setInstance] = useState<Instance | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [logs, setLogs] = useState<string[]>([])
  const [logSource, setLogSource] = useState<string>("")
  const [command, setCommand] = useState("")
  const [commandOutput, setCommandOutput] = useState<string | null>(null)
  const [players, setPlayers] = useState<PlayersResponse | null>(null)
  const [playerName, setPlayerName] = useState("")
  const [properties, setProperties] = useState<Record<string, string>>({})
  const [propertiesText, setPropertiesText] = useState("")
  const [backupList, setBackupList] = useState<BackupItem[]>([])
  const [backupNote, setBackupNote] = useState("")
  const [busy, setBusy] = useState(false)

  const canRead = canReadConsole(me, instanceId)
  const canWrite = canWriteConsole(me, instanceId)
  const canSeePlayers = canViewPlayers(me, instanceId)
  const canEditPlayers = canManagePlayers(me, instanceId)
  const canEditProps = canUpdateInstance(me, instanceId)
  const canSeeBackups = canViewBackups(me, instanceId)
  const canEditBackups = canManageBackups(me, instanceId)
  const canSeeFiles = canViewFiles(me, instanceId)
  const canEditFiles = canManageFiles(me, instanceId)

  const tabs = useMemo(() => {
    const items: Array<{ id: TabId; label: string; visible: boolean }> = [
      { id: "console", label: "Consola", visible: canRead || canWrite },
      { id: "players", label: "Jugadores", visible: canSeePlayers },
      { id: "properties", label: "Propiedades", visible: true },
      { id: "files", label: "Archivos", visible: canSeeFiles },
      { id: "backups", label: "Backups", visible: canSeeBackups }
    ]
    return items.filter((item) => item.visible)
  }, [canRead, canWrite, canSeePlayers, canSeeBackups, canSeeFiles])

  const loadInstance = useCallback(async () => {
    try {
      const data = await apiFetch<Instance>(`/api/instances/${instanceId}`)
      setInstance(data)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return
      }
      setError(err instanceof Error ? err.message : "No se pudo cargar la instancia")
    }
  }, [instanceId])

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
      setError(err instanceof Error ? err.message : "No se pudieron cargar los logs")
    }
  }, [canRead, instanceId])

  const loadPlayers = useCallback(async () => {
    if (!canSeePlayers) {
      return
    }
    try {
      const data = await apiFetch<PlayersResponse>(
        `/api/instances/${instanceId}/players`
      )
      setPlayers(data)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudieron cargar los jugadores"
      )
    }
  }, [canSeePlayers, instanceId])

  const loadProperties = useCallback(async () => {
    try {
      const data = await apiFetch<PropertiesResponse>(
        `/api/instances/${instanceId}/properties`
      )
      setProperties(data.properties ?? {})
      setPropertiesText(
        Object.entries(data.properties ?? {})
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, value]) => `${key}=${value}`)
          .join("\n")
      )
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudieron cargar las propiedades"
      )
    }
  }, [instanceId])

  const loadBackups = useCallback(async () => {
    if (!canSeeBackups) {
      return
    }
    try {
      const data = await apiFetch<BackupsResponse>(
        `/api/instances/${instanceId}/backups`
      )
      setBackupList(data.backups ?? [])
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudieron cargar los backups"
      )
    }
  }, [canSeeBackups, instanceId])

  useEffect(() => {
    if (!isLoading && me && instanceId) {
      void loadInstance()
    }
  }, [isLoading, me, instanceId, loadInstance])

  useEffect(() => {
    if (!me || !instanceId) {
      return
    }
    if (tab === "console") {
      void loadLogs()
    }
    if (tab === "players") {
      void loadPlayers()
    }
    if (tab === "properties") {
      void loadProperties()
    }
    if (tab === "backups") {
      void loadBackups()
    }
  }, [tab, me, instanceId, loadLogs, loadPlayers, loadProperties, loadBackups])

  useEffect(() => {
    if (tabs.length === 0) {
      return
    }
    if (!tabs.some((item) => item.id === tab)) {
      setTab(tabs[0].id)
    }
  }, [tabs, tab])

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
      setCommandOutput(result.output || "(sin salida)")
      setCommand("")
      await loadLogs()
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo enviar el comando")
    } finally {
      setBusy(false)
    }
  }

  const runPlayerAction = async (
    path: string,
    body: Record<string, string>
  ) => {
    setBusy(true)
    setError(null)
    try {
      await apiFetch(`/api/instances/${instanceId}/players/${path}`, {
        method: "POST",
        body
      })
      setPlayerName("")
      await loadPlayers()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Acción de jugador fallida")
    } finally {
      setBusy(false)
    }
  }

  const handleSaveProperties = async (event: FormEvent) => {
    event.preventDefault()
    if (!canEditProps) {
      return
    }
    setBusy(true)
    setError(null)
    try {
      const next: Record<string, string> = {}
      for (const line of propertiesText.split(/\r?\n/)) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith("#")) {
          continue
        }
        const eq = trimmed.indexOf("=")
        if (eq === -1) {
          continue
        }
        next[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1)
      }
      const saved = await apiFetch<PropertiesResponse>(
        `/api/instances/${instanceId}/properties`,
        { method: "PUT", body: { properties: next } }
      )
      setProperties(saved.properties)
      setPropertiesText(
        Object.entries(saved.properties)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, value]) => `${key}=${value}`)
          .join("\n")
      )
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudieron guardar las propiedades"
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppShell
      title={instance?.name ?? "Instancia"}
      description="Consola, jugadores y propiedades del mundo."
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-emerald-800 hover:underline"
          >
            <ArrowLeft className="size-4" aria-hidden />
            Volver a servidores
          </Link>
          {instance ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-stone-600">
              <StatusBadge status={instance.status} />
              <span>
                {INSTANCE_SOFTWARE_LABELS[instance.software] ?? instance.software} ·{" "}
                {instance.version} · :{instance.mcPort}
              </span>
            </div>
          ) : null}
        </div>

        {error ? (
          <p
            className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200"
            role="alert"
          >
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Secciones">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={cn(
                "rounded-lg px-3 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40",
                tab === item.id
                  ? "bg-emerald-700 text-white"
                  : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-50"
              )}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === "console" ? (
          <section className="space-y-4" aria-label="Consola">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-stone-600">
                Logs ({logSource || "—"}) · últimos 200
              </p>
              {canRead ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void loadLogs()}
                  disabled={busy}
                >
                  <RefreshCw className="size-3.5" aria-hidden />
                  Actualizar
                </Button>
              ) : null}
            </div>
            <pre className="max-h-80 overflow-auto rounded-2xl bg-stone-900 p-4 font-mono text-xs leading-5 text-stone-100">
              {logs.length > 0 ? logs.join("\n") : "Sin logs todavía."}
            </pre>
            {canWrite ? (
              <form
                onSubmit={(event) => void handleSendCommand(event)}
                className="flex flex-col gap-3 sm:flex-row"
              >
                <Input
                  aria-label="Comando de consola"
                  placeholder="say Hola desde marcternos"
                  value={command}
                  onChange={(event) => setCommand(event.target.value)}
                  className="flex-1"
                />
                <Button type="submit" disabled={busy || !command.trim()}>
                  <Send className="size-4" aria-hidden />
                  Enviar
                </Button>
              </form>
            ) : (
              <p className="text-sm text-stone-500">Solo lectura de consola.</p>
            )}
            {commandOutput ? (
              <pre className="rounded-xl bg-white p-3 text-sm text-stone-700 ring-1 ring-stone-200">
                {commandOutput}
              </pre>
            ) : null}
          </section>
        ) : null}

        {tab === "players" ? (
          <section className="space-y-5" aria-label="Jugadores">
            {!players ? (
              <p className="rounded-xl bg-white/70 px-4 py-6 text-stone-600 ring-1 ring-stone-200">
                Cargando jugadores…
              </p>
            ) : null}
            {players ? (
              <>

            <div className="flex items-center justify-between">
              <p className="text-sm text-stone-600">
                Online vía {players.onlineSource}
              </p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void loadPlayers()}
                disabled={busy}
              >
                <RefreshCw className="size-3.5" aria-hidden />
                Actualizar
              </Button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  ["En línea", players.online],
                  ["Ops", players.ops],
                  ["Whitelist", players.whitelist],
                  ["Baneados", players.banned]
                ] as const
              ).map(([title, list]) => (
                <div
                  key={title}
                  className="rounded-2xl bg-white/85 p-4 ring-1 ring-stone-200"
                >
                  <h2 className="font-medium text-stone-900">{title}</h2>
                  <ul className="mt-2 space-y-1 text-sm text-stone-600">
                    {list.length === 0 ? <li>—</li> : null}
                    {list.map((name) => (
                      <li key={`${title}-${name}`}>{name}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            {canEditPlayers ? (
              <div className="space-y-3 rounded-2xl bg-white/85 p-4 ring-1 ring-stone-200">
                <Field label="Jugador" htmlFor="player-name">
                  <Input
                    id="player-name"
                    value={playerName}
                    onChange={(event) => setPlayerName(event.target.value)}
                    placeholder="Steve"
                  />
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={busy || !playerName.trim()}
                    onClick={() =>
                      void runPlayerAction("op", { name: playerName.trim() })
                    }
                  >
                    Op
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy || !playerName.trim()}
                    onClick={() =>
                      void runPlayerAction("deop", { name: playerName.trim() })
                    }
                  >
                    Deop
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy || !playerName.trim()}
                    onClick={() =>
                      void runPlayerAction("whitelist/add", {
                        name: playerName.trim()
                      })
                    }
                  >
                    WL +
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy || !playerName.trim()}
                    onClick={() =>
                      void runPlayerAction("whitelist/remove", {
                        name: playerName.trim()
                      })
                    }
                  >
                    WL −
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busy || !playerName.trim()}
                    onClick={() =>
                      void runPlayerAction("ban", { name: playerName.trim() })
                    }
                  >
                    Ban
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy || !playerName.trim()}
                    onClick={() =>
                      void runPlayerAction("pardon", { name: playerName.trim() })
                    }
                  >
                    Pardon
                  </Button>
                </div>
              </div>
            ) : null}
              </>
            ) : null}
          </section>
        ) : null}

        {tab === "properties" ? (
          <section className="space-y-4" aria-label="Propiedades">
            <p className="text-sm text-stone-600">
              Editor básico de `server.properties`. Muchos cambios requieren
              reiniciar el servidor.
            </p>
            <form onSubmit={(event) => void handleSaveProperties(event)} className="space-y-3">
              <textarea
                aria-label="server.properties"
                className="min-h-72 w-full rounded-2xl border border-stone-300 bg-white p-4 font-mono text-xs leading-5 text-stone-800 outline-none focus:ring-2 focus:ring-emerald-600/40"
                value={propertiesText}
                onChange={(event) => setPropertiesText(event.target.value)}
                readOnly={!canEditProps}
              />
              {canEditProps ? (
                <Button type="submit" disabled={busy}>
                  Guardar propiedades
                </Button>
              ) : (
                <p className="text-sm text-stone-500">Sin permiso de edición.</p>
              )}
            </form>
            {Object.keys(properties).length === 0 ? (
              <p className="text-sm text-stone-500">
                Aún no hay archivo (se crea al arrancar el mundo o al guardar).
              </p>
            ) : null}
          </section>
        ) : null}

        {tab === "files" && canSeeFiles ? (
          <InstanceFilesPanel
            instanceId={instanceId}
            canManage={canEditFiles}
            onError={setError}
          />
        ) : null}

        {tab === "backups" ? (
          <section className="space-y-4" aria-label="Backups">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-stone-600">
                Copias en la carpeta backups de la instancia. Mejor con el servidor
                parado.
              </p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void loadBackups()}
                disabled={busy}
              >
                <RefreshCw className="size-3.5" aria-hidden />
                Actualizar
              </Button>
            </div>

            {canEditBackups ? (
              <form
                className="flex flex-col gap-3 rounded-2xl bg-white/85 p-4 ring-1 ring-stone-200 sm:flex-row sm:items-end"
                onSubmit={(event) => {
                  event.preventDefault()
                  void (async () => {
                    setBusy(true)
                    setError(null)
                    try {
                      const created = await apiFetch<BackupItem>(
                        `/api/instances/${instanceId}/backups`,
                        {
                          method: "POST",
                          body: { note: backupNote.trim() || undefined }
                        }
                      )
                      setBackupNote("")
                      if (created.warning) {
                        setError(created.warning)
                      }
                      await loadBackups()
                    } catch (err) {
                      setError(
                        err instanceof Error
                          ? err.message
                          : "No se pudo crear el backup"
                      )
                    } finally {
                      setBusy(false)
                    }
                  })()
                }}
              >
                <Field label="Nota (opcional)" htmlFor="backup-note" className="flex-1">
                  <Input
                    id="backup-note"
                    value={backupNote}
                    onChange={(event) => setBackupNote(event.target.value)}
                    placeholder="Antes de actualizar mods"
                  />
                </Field>
                <Button type="submit" disabled={busy}>
                  Crear backup
                </Button>
              </form>
            ) : null}

            <ul className="space-y-3">
              {backupList.length === 0 ? (
                <li className="rounded-xl bg-white/70 px-4 py-6 text-stone-600 ring-1 ring-stone-200">
                  Todavía no hay backups.
                </li>
              ) : null}
              {backupList.map((backup) => (
                <li
                  key={backup.id}
                  className="flex flex-col gap-3 rounded-2xl bg-white/85 p-4 ring-1 ring-stone-200 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="text-sm text-stone-700">
                    <p className="font-medium text-stone-900">{backup.fileName}</p>
                    <p>
                      {(backup.sizeBytes / (1024 * 1024)).toFixed(1)} MB ·{" "}
                      {new Date(backup.createdAt).toLocaleString()}
                      {backup.createdByEmail
                        ? ` · ${backup.createdByEmail}`
                        : ""}
                    </p>
                    {backup.note ? (
                      <p className="text-stone-500">{backup.note}</p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      className="inline-flex items-center justify-center rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 ring-1 ring-stone-300 hover:bg-stone-50"
                      href={`${getApiBaseUrl()}/api/instances/${instanceId}/backups/${backup.id}/download`}
                    >
                      Descargar
                    </a>
                    {canEditBackups ? (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => {
                            if (
                              !window.confirm(
                                "¿Restaurar este backup? Se parará el servidor y se sobrescribirán los datos (excepto la carpeta backups)."
                              )
                            ) {
                              return
                            }
                            void (async () => {
                              setBusy(true)
                              setError(null)
                              try {
                                await apiFetch(
                                  `/api/instances/${instanceId}/backups/${backup.id}/restore`,
                                  { method: "POST", body: {} }
                                )
                                await loadInstance()
                                await loadBackups()
                              } catch (err) {
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : "Restore fallido"
                                )
                              } finally {
                                setBusy(false)
                              }
                            })()
                          }}
                        >
                          Restaurar
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={busy}
                          onClick={() => {
                            if (!window.confirm("¿Borrar este backup?")) {
                              return
                            }
                            void (async () => {
                              setBusy(true)
                              try {
                                await apiFetch(
                                  `/api/instances/${instanceId}/backups/${backup.id}`,
                                  { method: "DELETE" }
                                )
                                await loadBackups()
                              } catch (err) {
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : "No se pudo borrar"
                                )
                              } finally {
                                setBusy(false)
                              }
                            })()
                          }}
                        >
                          Borrar
                        </Button>
                      </>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </AppShell>
  )
}
