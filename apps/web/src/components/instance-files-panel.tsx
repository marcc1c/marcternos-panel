"use client"

import {
  type ChangeEvent,
  type FormEvent,
  useCallback,
  useEffect,
  useState
} from "react"
import { Folder, FileText, RefreshCw, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field, Input } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { apiFetch, getApiBaseUrl } from "@/lib/api"
import type { FileContentResponse, FileEntry, FilesListResponse } from "@/lib/types"

interface InstanceFilesPanelProps {
  instanceId: string
  canManage: boolean
  onError: (message: string | null) => void
}

export function InstanceFilesPanel({
  instanceId,
  canManage,
  onError
}: InstanceFilesPanelProps) {
  const { t } = useI18n()
  const [currentPath, setCurrentPath] = useState("")
  const [entries, setEntries] = useState<FileEntry[]>([])
  const [busy, setBusy] = useState(false)
  const [editorPath, setEditorPath] = useState<string | null>(null)
  const [editorContent, setEditorContent] = useState("")
  const [newFolder, setNewFolder] = useState("")

  const load = useCallback(
    async (pathToLoad: string) => {
      setBusy(true)
      onError(null)
      try {
        const query = pathToLoad
          ? `?path=${encodeURIComponent(pathToLoad)}`
          : ""
        const data = await apiFetch<FilesListResponse>(
          `/api/instances/${instanceId}/files${query}`
        )
        setEntries(data.entries ?? [])
      } catch (err) {
        onError(err instanceof Error ? err.message : t("files.listError"))
      } finally {
        setBusy(false)
      }
    },
    [instanceId, onError, t]
  )

  useEffect(() => {
    void load(currentPath)
  }, [currentPath, load])

  const openDir = (name: string) => {
    const next = currentPath ? `${currentPath}/${name}` : name
    setEditorPath(null)
    setCurrentPath(next)
  }

  const goUp = () => {
    if (!currentPath) {
      return
    }
    const parts = currentPath.split("/").filter(Boolean)
    parts.pop()
    setEditorPath(null)
    setCurrentPath(parts.join("/"))
  }

  const openFile = async (name: string) => {
    const filePath = currentPath ? `${currentPath}/${name}` : name
    setBusy(true)
    onError(null)
    try {
      const data = await apiFetch<FileContentResponse>(
        `/api/instances/${instanceId}/files/content?path=${encodeURIComponent(filePath)}`
      )
      setEditorPath(data.path)
      setEditorContent(data.content)
    } catch (err) {
      onError(err instanceof Error ? err.message : t("files.openError"))
    } finally {
      setBusy(false)
    }
  }

  const saveFile = async (event: FormEvent) => {
    event.preventDefault()
    if (!editorPath || !canManage) {
      return
    }
    setBusy(true)
    onError(null)
    try {
      await apiFetch(`/api/instances/${instanceId}/files/content`, {
        method: "PUT",
        body: { path: editorPath, content: editorContent }
      })
    } catch (err) {
      onError(err instanceof Error ? err.message : t("files.saveError"))
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (name: string) => {
    if (!canManage) {
      return
    }
    const target = currentPath ? `${currentPath}/${name}` : name
    if (!window.confirm(t("files.confirmDelete", { path: target }))) {
      return
    }
    setBusy(true)
    try {
      await apiFetch(
        `/api/instances/${instanceId}/files?path=${encodeURIComponent(target)}`,
        { method: "DELETE" }
      )
      if (editorPath === target) {
        setEditorPath(null)
        setEditorContent("")
      }
      await load(currentPath)
    } catch (err) {
      onError(err instanceof Error ? err.message : t("files.deleteError"))
    } finally {
      setBusy(false)
    }
  }

  const handleMkdir = async (event: FormEvent) => {
    event.preventDefault()
    if (!canManage || !newFolder.trim()) {
      return
    }
    const target = currentPath
      ? `${currentPath}/${newFolder.trim()}`
      : newFolder.trim()
    setBusy(true)
    try {
      await apiFetch(`/api/instances/${instanceId}/files/mkdir`, {
        method: "POST",
        body: { path: target }
      })
      setNewFolder("")
      await load(currentPath)
    } catch (err) {
      onError(err instanceof Error ? err.message : t("files.mkdirError"))
    } finally {
      setBusy(false)
    }
  }

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file || !canManage) {
      return
    }
    setBusy(true)
    onError(null)
    try {
      const form = new FormData()
      form.append("file", file)
      const query = currentPath
        ? `?path=${encodeURIComponent(currentPath)}`
        : ""
      const response = await fetch(
        `${getApiBaseUrl()}/api/instances/${instanceId}/files/upload${query}`,
        { method: "POST", body: form, credentials: "include" }
      )
      if (!response.ok) {
        const text = await response.text()
        throw new Error(text || `HTTP ${response.status}`)
      }
      await load(currentPath)
    } catch (err) {
      onError(err instanceof Error ? err.message : t("files.uploadError"))
    } finally {
      setBusy(false)
      event.target.value = ""
    }
  }

  return (
    <section className="space-y-4" aria-label={t("files.aria")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-stone-600">
          /{currentPath || t("files.root")}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={goUp}
            disabled={!currentPath || busy}
          >
            {t("files.up")}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void load(currentPath)}
            disabled={busy}
          >
            <RefreshCw className="size-3.5" aria-hidden />
            {t("common.refresh")}
          </Button>
        </div>
      </div>

      {canManage ? (
        <div className="flex flex-wrap gap-3">
          <form onSubmit={(event) => void handleMkdir(event)} className="flex gap-2">
            <Input
              aria-label={t("files.newFolderAria")}
              placeholder={t("files.newFolderPlaceholder")}
              value={newFolder}
              onChange={(event) => setNewFolder(event.target.value)}
            />
            <Button type="submit" size="sm" disabled={busy || !newFolder.trim()}>
              {t("files.createFolder")}
            </Button>
          </form>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-medium text-stone-800 ring-1 ring-stone-300 hover:bg-stone-50">
            <Upload className="size-4" aria-hidden />
            {t("files.uploadFile")}
            <input
              type="file"
              className="hidden"
              onChange={(event) => void handleUpload(event)}
            />
          </label>
        </div>
      ) : null}

      <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl bg-white/85 ring-1 ring-stone-200">
        {entries.length === 0 ? (
          <li className="px-4 py-6 text-sm text-stone-500">{t("files.empty")}</li>
        ) : null}
        {entries.map((entry) => (
          <li
            key={entry.name}
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
          >
            <button
              type="button"
              className="inline-flex items-center gap-2 text-left text-sm font-medium text-stone-800 hover:underline"
              onClick={() =>
                entry.type === "dir"
                  ? openDir(entry.name)
                  : void openFile(entry.name)
              }
            >
              {entry.type === "dir" ? (
                <Folder className="size-4 text-amber-700" aria-hidden />
              ) : (
                <FileText className="size-4 text-stone-500" aria-hidden />
              )}
              {entry.name}
            </button>
            <div className="flex items-center gap-2 text-xs text-stone-500">
              {entry.type === "file" ? (
                <a
                  className="font-medium text-emerald-800 hover:underline"
                  href={`${getApiBaseUrl()}/api/instances/${instanceId}/files/download?path=${encodeURIComponent(
                    currentPath ? `${currentPath}/${entry.name}` : entry.name
                  )}`}
                >
                  {t("files.download")}
                </a>
              ) : null}
              {canManage ? (
                <button
                  type="button"
                  className="font-medium text-rose-700 hover:underline"
                  onClick={() => void handleDelete(entry.name)}
                >
                  {t("files.delete")}
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      {editorPath ? (
        <form
          onSubmit={(event) => void saveFile(event)}
          className="space-y-3 rounded-2xl bg-white/85 p-4 ring-1 ring-stone-200"
        >
          <Field
            label={t("files.editLabel", { path: editorPath })}
            htmlFor="file-editor"
          >
            <textarea
              id="file-editor"
              className="min-h-56 w-full rounded-xl border border-stone-300 bg-white p-3 font-mono text-xs leading-5 text-stone-800 outline-none focus:ring-2 focus:ring-emerald-600/40"
              value={editorContent}
              onChange={(event) => setEditorContent(event.target.value)}
              readOnly={!canManage}
            />
          </Field>
          {canManage ? (
            <Button type="submit" disabled={busy}>
              {t("files.saveFile")}
            </Button>
          ) : null}
        </form>
      ) : null}
    </section>
  )
}
