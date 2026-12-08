"use client"

import {
  type ChangeEvent,
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState
} from "react"
import { isPathProtected } from "@marcternos/shared"
import {
  Archive,
  ChevronRight,
  FileText,
  Folder,
  Lock,
  Pencil,
  RefreshCw,
  Upload
} from "lucide-react"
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

function joinPath(base: string, name: string): string {
  return base ? `${base}/${name}` : name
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
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState("")

  const crumbs = useMemo(() => {
    if (!currentPath) {
      return [] as string[]
    }
    return currentPath.split("/").filter(Boolean)
  }, [currentPath])

  const currentPathProtected = currentPath
    ? isPathProtected(currentPath)
    : false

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

  const navigateTo = (path: string) => {
    setEditorPath(null)
    setRenaming(null)
    setCurrentPath(path)
  }

  const openDir = (name: string) => {
    navigateTo(joinPath(currentPath, name))
  }

  const openFile = async (name: string) => {
    const filePath = joinPath(currentPath, name)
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
    const target = joinPath(currentPath, name)
    if (isPathProtected(target)) {
      onError(t("files.protectedDelete"))
      return
    }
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
    const target = joinPath(currentPath, newFolder.trim())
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

  const startRename = (name: string) => {
    const target = joinPath(currentPath, name)
    if (isPathProtected(target)) {
      onError(t("files.protectedRename"))
      return
    }
    setRenaming(name)
    setRenameValue(name)
  }

  const submitRename = async (event: FormEvent) => {
    event.preventDefault()
    if (!canManage || !renaming || !renameValue.trim()) {
      return
    }
    const fromPath = joinPath(currentPath, renaming)
    if (isPathProtected(fromPath)) {
      onError(t("files.protectedRename"))
      return
    }
    setBusy(true)
    onError(null)
    try {
      const result = await apiFetch<{ path: string }>(
        `/api/instances/${instanceId}/files/rename`,
        {
          method: "POST",
          body: { path: fromPath, newName: renameValue.trim() }
        }
      )
      if (editorPath === fromPath) {
        setEditorPath(result.path)
      }
      setRenaming(null)
      setRenameValue("")
      await load(currentPath)
    } catch (err) {
      onError(err instanceof Error ? err.message : t("files.renameError"))
    } finally {
      setBusy(false)
    }
  }

  const zipHref = (relative: string) =>
    `${getApiBaseUrl()}/api/instances/${instanceId}/files/zip?path=${encodeURIComponent(relative)}`

  return (
    <section className="space-y-4" aria-label={t("files.aria")}>
      <nav
        className="flex flex-wrap items-center gap-1 text-sm"
        aria-label={t("files.breadcrumbsAria")}
      >
        <button
          type="button"
          className="rounded-md px-1.5 py-0.5 font-medium text-accent-fg hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          onClick={() => navigateTo("")}
        >
          {t("files.rootShort")}
        </button>
        {crumbs.map((part, index) => {
          const path = crumbs.slice(0, index + 1).join("/")
          const isLast = index === crumbs.length - 1
          return (
            <span key={path} className="inline-flex items-center gap-1">
              <ChevronRight className="size-3.5 text-muted" aria-hidden />
              {isLast ? (
                <span className="px-1.5 py-0.5 font-medium text-foreground">
                  {part}
                </span>
              ) : (
                <button
                  type="button"
                  className="rounded-md px-1.5 py-0.5 font-medium text-accent-fg hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                  onClick={() => navigateTo(path)}
                >
                  {part}
                </button>
              )}
            </span>
          )
        })}
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          /{currentPath || t("files.root")}
        </p>
        <div className="flex flex-wrap gap-2">
          {currentPath ? (
            <a
              className="inline-flex items-center gap-1.5 rounded-lg bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground ring-1 ring-border hover:bg-surface-muted"
              href={zipHref(currentPath)}
            >
              <Archive className="size-3.5" aria-hidden />
              {t("files.zipFolder")}
            </a>
          ) : null}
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

      {canManage && !currentPathProtected ? (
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
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-surface px-3 py-2 text-sm font-medium text-foreground ring-1 ring-border hover:bg-surface-muted">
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

      {canManage && currentPathProtected ? (
        <p className="rounded-xl bg-surface-muted/50 px-3 py-2 text-sm text-muted ring-1 ring-border">
          {t("files.protectedFolderHint")}
        </p>
      ) : null}

      {renaming ? (
        <form
          onSubmit={(event) => void submitRename(event)}
          className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-surface/60 p-3"
        >
          <Field
            label={t("files.renameLabel", { name: renaming })}
            htmlFor="file-rename"
            className="min-w-[12rem] flex-1"
          >
            <Input
              id="file-rename"
              value={renameValue}
              onChange={(event) => setRenameValue(event.target.value)}
              autoFocus
            />
          </Field>
          <Button type="submit" size="sm" disabled={busy || !renameValue.trim()}>
            {t("files.renameSave")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setRenaming(null)}
          >
            {t("common.cancel")}
          </Button>
        </form>
      ) : null}

      <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-surface/85 ring-1 ring-border">
        {entries.length === 0 ? (
          <li className="px-4 py-6 text-sm text-muted">{t("files.empty")}</li>
        ) : null}
        {entries.map((entry) => {
          const entryPath = joinPath(currentPath, entry.name)
          const protectedEntry =
            entry.protected === true || isPathProtected(entryPath)
          return (
            <li
              key={entry.name}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
            >
              <button
                type="button"
                className="inline-flex items-center gap-2 text-left text-sm font-medium text-foreground hover:underline"
                onClick={() =>
                  entry.type === "dir"
                    ? openDir(entry.name)
                    : void openFile(entry.name)
                }
              >
                {entry.type === "dir" ? (
                  <Folder className="size-4 text-accent-fg" aria-hidden />
                ) : (
                  <FileText className="size-4 text-muted" aria-hidden />
                )}
                {entry.name}
                {protectedEntry ? (
                  <Lock
                    className="size-3.5 text-muted"
                    aria-label={t("files.protectedBadge")}
                  />
                ) : null}
              </button>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                {entry.type === "file" ? (
                  <a
                    className="font-medium text-accent-fg hover:underline"
                    href={`${getApiBaseUrl()}/api/instances/${instanceId}/files/download?path=${encodeURIComponent(entryPath)}`}
                  >
                    {t("files.download")}
                  </a>
                ) : (
                  <a
                    className="inline-flex items-center gap-1 font-medium text-accent-fg hover:underline"
                    href={zipHref(entryPath)}
                    title={t("files.zipFolder")}
                  >
                    <Archive className="size-3.5" aria-hidden />
                    {t("files.zip")}
                  </a>
                )}
                {canManage && !protectedEntry ? (
                  <>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
                      onClick={() => startRename(entry.name)}
                    >
                      <Pencil className="size-3" aria-hidden />
                      {t("files.rename")}
                    </button>
                    <button
                      type="button"
                      className="font-medium text-danger-fg hover:underline"
                      onClick={() => void handleDelete(entry.name)}
                    >
                      {t("files.delete")}
                    </button>
                  </>
                ) : null}
                {canManage && protectedEntry ? (
                  <span
                    className="inline-flex items-center gap-1 text-muted"
                    title={t("files.protectedBadge")}
                  >
                    <Lock className="size-3.5" aria-hidden />
                    {t("files.protectedShort")}
                  </span>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>

      {editorPath ? (
        <form
          onSubmit={(event) => void saveFile(event)}
          className="space-y-3 rounded-2xl bg-surface/85 p-4 ring-1 ring-border"
        >
          <Field
            label={t("files.editLabel", { path: editorPath })}
            htmlFor="file-editor"
          >
            <textarea
              id="file-editor"
              className="min-h-56 w-full rounded-xl border border-border bg-surface p-3 font-mono text-xs leading-5 text-foreground outline-none focus:ring-2 focus:ring-accent/40"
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
