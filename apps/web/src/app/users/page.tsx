"use client"

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import {
  ALL_PERMISSIONS,
  ROLE_PRESET_PERMISSIONS,
  type Permission,
  type PermissionGrant,
  type RolePreset
} from "@marcternos/shared"
import { AppShell } from "@/components/app-shell"
import { Button } from "@/components/ui/button"
import { Field, Input, Select } from "@/components/ui/field"
import { useI18n } from "@/i18n/locale-provider"
import { ApiError, apiFetch } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { canManageUsers, canViewUsers } from "@/lib/permissions"
import {
  ROLE_PRESET_OPTIONS,
  type CreateUserBody,
  type Instance,
  type InstancesResponse,
  type PanelUser,
  type UsersResponse
} from "@/lib/types"

type PermissionMode = "preset" | "grants"

const PRESET_LABELS: Record<RolePreset, string> = {
  owner: "Owner",
  admin: "Admin",
  operator: "Operator",
  viewer: "Viewer",
  friend: "Friend"
}

const INSTANCE_SCOPED_PERMISSIONS: Permission[] = ALL_PERMISSIONS.filter(
  (permission) =>
    permission.startsWith("instance.") ||
    permission.startsWith("console.") ||
    permission.startsWith("players.") ||
    permission.startsWith("files.") ||
    permission.startsWith("backups.")
)

function grantKey(grant: PermissionGrant) {
  return `${grant.permission}:${grant.scopeType}:${grant.instanceId ?? ""}`
}

function emptyDraftGrants(): PermissionGrant[] {
  return ROLE_PRESET_PERMISSIONS.friend.map((permission) => ({
    permission,
    scopeType: "global",
    instanceId: null
  }))
}

export default function UsersPage() {
  const router = useRouter()
  const { me, isLoading } = useAuth()
  const { locale, t } = useI18n()
  const [users, setUsers] = useState<PanelUser[]>([])
  const [instances, setInstances] = useState<Instance[]>([])
  const [listError, setListError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [formSuccess, setFormSuccess] = useState<string | null>(null)
  const [isLoadingList, setIsLoadingList] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [mode, setMode] = useState<PermissionMode>("preset")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [name, setName] = useState("")
  const [rolePreset, setRolePreset] = useState<RolePreset>("friend")
  const [draftGrants, setDraftGrants] = useState<PermissionGrant[]>(emptyDraftGrants)
  const [addPermission, setAddPermission] = useState<Permission>("instance.view")
  const [addScope, setAddScope] = useState<"global" | "instance">("global")
  const [addInstanceId, setAddInstanceId] = useState("")

  const canView = canViewUsers(me)
  const canManage = canManageUsers(me)

  const instanceNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const instance of instances) {
      map.set(instance.id, instance.name)
    }
    return map
  }, [instances])

  useEffect(() => {
    if (!isLoading && me && !canView) {
      router.replace("/")
    }
  }, [isLoading, me, canView, router])

  const loadUsers = useCallback(async () => {
    setIsLoadingList(true)
    setListError(null)

    try {
      const data = await apiFetch<UsersResponse>("/api/users")
      setUsers(data.users ?? [])
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return
      }
      setListError(
        err instanceof Error ? err.message : t("users.loadError")
      )
    } finally {
      setIsLoadingList(false)
    }
  }, [t])

  const loadInstances = useCallback(async () => {
    try {
      const data = await apiFetch<InstancesResponse>("/api/instances")
      setInstances(data.instances ?? [])
      setAddInstanceId((current) => current || data.instances?.[0]?.id || "")
    } catch {
      // optional for grant UI
    }
  }, [])

  useEffect(() => {
    if (!isLoading && me && canView) {
      void loadUsers()
      void loadInstances()
    }
  }, [isLoading, me, canView, loadUsers, loadInstances])

  const resetForm = () => {
    setEditingId(null)
    setEmail("")
    setPassword("")
    setName("")
    setRolePreset("friend")
    setDraftGrants(emptyDraftGrants())
    setMode("preset")
    setFormError(null)
  }

  const handleStartCreate = () => {
    resetForm()
    setShowForm(true)
  }

  const handleStartEdit = (user: PanelUser) => {
    setEditingId(user.id)
    setShowForm(true)
    setEmail(user.email)
    setPassword("")
    setName(user.name)
    setRolePreset(user.rolePreset ?? "friend")
    const stored = user.storedPermissions ?? user.permissions ?? []
    const hasInstanceScope = stored.some((grant) => grant.scopeType === "instance")
    if (user.rolePreset && !hasInstanceScope) {
      setMode("preset")
      setDraftGrants(
        stored.length > 0
          ? stored
          : ROLE_PRESET_PERMISSIONS[user.rolePreset].map((permission) => ({
              permission,
              scopeType: "global" as const,
              instanceId: null
            }))
      )
    } else {
      setMode("grants")
      setDraftGrants(stored.length > 0 ? stored : emptyDraftGrants())
    }
    setFormError(null)
    setFormSuccess(null)
  }

  const handleAddGrant = () => {
    if (addScope === "instance" && !addInstanceId) {
      setFormError(t("users.pickInstance"))
      return
    }
    const next: PermissionGrant = {
      permission: addPermission,
      scopeType: addScope,
      instanceId: addScope === "instance" ? addInstanceId : null
    }
    setDraftGrants((current) => {
      const map = new Map(current.map((grant) => [grantKey(grant), grant]))
      map.set(grantKey(next), next)
      return [...map.values()]
    })
    setFormError(null)
  }

  const handleRemoveGrant = (grant: PermissionGrant) => {
    const key = grantKey(grant)
    setDraftGrants((current) => current.filter((item) => grantKey(item) !== key))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)
    setFormSuccess(null)
    setIsSaving(true)

    try {
      if (editingId) {
        if (mode === "preset") {
          await apiFetch<PanelUser>(`/api/users/${editingId}`, {
            method: "PATCH",
            body: {
              name: name.trim(),
              ...(password.trim() ? { password } : {}),
              rolePreset,
              permissions: ROLE_PRESET_PERMISSIONS[rolePreset].map((permission) => ({
                permission,
                scopeType: "global",
                instanceId: null
              }))
            }
          })
        } else {
          await apiFetch<PanelUser>(`/api/users/${editingId}`, {
            method: "PATCH",
            body: {
              name: name.trim(),
              ...(password.trim() ? { password } : {}),
              rolePreset: null,
              permissions: draftGrants
            }
          })
        }
        setFormSuccess(t("users.updated"))
      } else {
        const body: CreateUserBody = {
          email,
          password,
          name,
          rolePreset: mode === "preset" ? rolePreset : null,
          permissions: mode === "grants" ? draftGrants : undefined
        }
        if (mode === "preset") {
          body.rolePreset = rolePreset
        }
        const created = await apiFetch<PanelUser>("/api/users", {
          method: "POST",
          body
        })
        setFormSuccess(
          t("users.created", { name: created.name || created.email })
        )
      }

      resetForm()
      setShowForm(false)
      await loadUsers()
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : t("users.saveError")
      )
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (user: PanelUser) => {
    if (
      !window.confirm(
        t("users.confirmDelete", { name: user.name || user.email })
      )
    ) {
      return
    }
    setListError(null)
    try {
      await apiFetch(`/api/users/${user.id}`, { method: "DELETE" })
      setFormSuccess(
        t("users.deleted", { name: user.name || user.email })
      )
      if (editingId === user.id) {
        resetForm()
        setShowForm(false)
      }
      await loadUsers()
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : t("users.deleteError")
      )
    }
  }

  if (!isLoading && me && !canView) {
    return null
  }

  return (
    <AppShell title={t("users.title")} description={t("users.description")}>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-stone-600">
            {users.length === 0
              ? t("users.emptyCount")
              : users.length === 1
                ? t("users.countOne", { count: users.length })
                : t("users.countMany", { count: users.length })}
          </p>

          {canManage ? (
            <Button
              variant={showForm && !editingId ? "secondary" : "primary"}
              onClick={() => {
                if (showForm && !editingId) {
                  setShowForm(false)
                  resetForm()
                  return
                }
                handleStartCreate()
              }}
              aria-expanded={showForm}
              aria-controls="user-form"
            >
              {showForm && !editingId
                ? t("common.closeForm")
                : t("users.create")}
            </Button>
          ) : null}
        </div>

        {formSuccess ? (
          <p
            className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900 ring-1 ring-emerald-200"
            role="status"
          >
            {formSuccess}
          </p>
        ) : null}

        {listError ? (
          <p
            className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200"
            role="alert"
          >
            {listError}
          </p>
        ) : null}

        {showForm && canManage ? (
          <form
            id="user-form"
            onSubmit={(event) => void handleSubmit(event)}
            className="space-y-4 rounded-2xl bg-white/80 p-5 ring-1 ring-stone-200"
            aria-label={editingId ? t("users.editAria") : t("users.createAria")}
          >
            <h2 className="font-[family-name:var(--font-display)] text-xl text-stone-900">
              {editingId ? t("users.editTitle") : t("users.newTitle")}
            </h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("common.name")} htmlFor="user-name">
                <Input
                  id="user-name"
                  required
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder={t("users.namePlaceholder")}
                />
              </Field>

              <Field label={t("common.email")} htmlFor="user-email">
                <Input
                  id="user-email"
                  type="email"
                  required={!editingId}
                  disabled={Boolean(editingId)}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={t("users.emailPlaceholder")}
                />
              </Field>

              <Field
                label={
                  editingId
                    ? t("users.newPasswordOptional")
                    : t("common.password")
                }
                htmlFor="user-password"
                hint={t("users.passwordHint")}
                className="sm:col-span-2"
              >
                <Input
                  id="user-password"
                  type="password"
                  required={!editingId}
                  minLength={editingId ? undefined : 8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>
            </div>

            <fieldset className="space-y-3">
              <legend className="text-sm font-medium text-stone-700">
                {t("users.assignHow")}
              </legend>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={mode === "preset" ? "primary" : "secondary"}
                  onClick={() => setMode("preset")}
                  aria-pressed={mode === "preset"}
                >
                  {t("users.presetRole")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={mode === "grants" ? "primary" : "secondary"}
                  onClick={() => setMode("grants")}
                  aria-pressed={mode === "grants"}
                >
                  {t("users.grantsMode")}
                </Button>
              </div>
            </fieldset>

            {mode === "preset" ? (
              <Field label={t("users.preset")} htmlFor="user-preset">
                <Select
                  id="user-preset"
                  value={rolePreset}
                  onChange={(event) => {
                    const next = event.target.value as RolePreset
                    setRolePreset(next)
                    setDraftGrants(
                      ROLE_PRESET_PERMISSIONS[next].map((permission) => ({
                        permission,
                        scopeType: "global",
                        instanceId: null
                      }))
                    )
                  }}
                >
                  {ROLE_PRESET_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {PRESET_LABELS[option]}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <div className="space-y-4">
                <div className="grid gap-3 rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200 sm:grid-cols-4">
                  <Field
                    label={t("users.permission")}
                    htmlFor="add-perm"
                    className="sm:col-span-2"
                  >
                    <Select
                      id="add-perm"
                      value={addPermission}
                      onChange={(event) =>
                        setAddPermission(event.target.value as Permission)
                      }
                    >
                      {(addScope === "instance"
                        ? INSTANCE_SCOPED_PERMISSIONS
                        : ALL_PERMISSIONS
                      ).map((permission) => (
                        <option key={permission} value={permission}>
                          {permission}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={t("users.scope")} htmlFor="add-scope">
                    <Select
                      id="add-scope"
                      value={addScope}
                      onChange={(event) => {
                        const next = event.target.value as "global" | "instance"
                        setAddScope(next)
                        if (
                          next === "instance" &&
                          !INSTANCE_SCOPED_PERMISSIONS.includes(addPermission)
                        ) {
                          setAddPermission("instance.view")
                        }
                      }}
                    >
                      <option value="global">{t("users.scopeGlobal")}</option>
                      <option value="instance">
                        {t("users.scopeInstance")}
                      </option>
                    </Select>
                  </Field>
                  {addScope === "instance" ? (
                    <Field label={t("users.instance")} htmlFor="add-instance">
                      <Select
                        id="add-instance"
                        value={addInstanceId}
                        onChange={(event) => setAddInstanceId(event.target.value)}
                      >
                        {instances.length === 0 ? (
                          <option value="">{t("users.noInstances")}</option>
                        ) : null}
                        {instances.map((instance) => (
                          <option key={instance.id} value={instance.id}>
                            {instance.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  ) : (
                    <div className="flex items-end">
                      <Button type="button" onClick={handleAddGrant}>
                        {t("users.add")}
                      </Button>
                    </div>
                  )}
                  {addScope === "instance" ? (
                    <div className="flex items-end sm:col-span-4">
                      <Button type="button" onClick={handleAddGrant}>
                        {t("users.addGrant")}
                      </Button>
                    </div>
                  ) : null}
                </div>

                <ul className="space-y-2">
                  {draftGrants.length === 0 ? (
                    <li className="text-sm text-stone-500">
                      {t("users.noGrants")}
                    </li>
                  ) : null}
                  {draftGrants.map((grant) => (
                    <li
                      key={grantKey(grant)}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-stone-200"
                    >
                      <span className="font-mono text-xs text-stone-800">
                        {grant.permission}
                        <span className="text-stone-500">
                          {" "}
                          ·{" "}
                          {grant.scopeType === "global"
                            ? "global"
                            : t("users.scopeInstanceLabel", {
                                name:
                                  instanceNameById.get(grant.instanceId ?? "") ??
                                  grant.instanceId ??
                                  ""
                              })}
                        </span>
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        onClick={() => handleRemoveGrant(grant)}
                      >
                        {t("common.remove")}
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <p className="text-xs text-stone-500">
              {mode === "preset"
                ? t("users.presetSummary", {
                    preset: PRESET_LABELS[rolePreset],
                    count: ROLE_PRESET_PERMISSIONS[rolePreset].length
                  })
                : draftGrants.length === 1
                  ? t("users.grantsSummaryOne", { count: draftGrants.length })
                  : t("users.grantsSummaryMany", { count: draftGrants.length })}
            </p>

            {formError ? (
              <p
                className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200"
                role="alert"
              >
                {formError}
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={isSaving}>
                {isSaving
                  ? t("common.saving")
                  : editingId
                    ? t("users.saveChanges")
                    : t("users.create")}
              </Button>
              {editingId ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    resetForm()
                    setShowForm(false)
                  }}
                >
                  {t("common.cancel")}
                </Button>
              ) : null}
            </div>
          </form>
        ) : null}

        <section aria-label={t("users.listAria")} className="space-y-3">
          {isLoadingList ? (
            <p className="rounded-xl bg-white/70 px-4 py-6 text-stone-600 ring-1 ring-stone-200">
              {t("users.loading")}
            </p>
          ) : null}

          {!isLoadingList && users.length === 0 ? (
            <div className="rounded-2xl bg-white/70 px-5 py-10 text-center ring-1 ring-stone-200">
              <p className="font-[family-name:var(--font-display)] text-xl text-stone-800">
                {t("users.emptyTitle")}
              </p>
            </div>
          ) : null}

          <ul className="space-y-3">
            {users.map((user) => {
              const scoped = (user.permissions ?? []).filter(
                (grant) => grant.scopeType === "instance"
              )
              const permCount = (user.permissions ?? []).length
              return (
                <li
                  key={user.id}
                  className="rounded-2xl bg-white/85 p-4 ring-1 ring-stone-200"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h2 className="text-lg font-semibold text-stone-900">
                        {user.name || user.email}
                      </h2>
                      <p className="text-sm text-stone-600">{user.email}</p>
                    </div>
                    <span className="inline-flex w-fit rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200">
                      {user.rolePreset
                        ? PRESET_LABELS[user.rolePreset]
                        : t("common.custom")}
                    </span>
                  </div>
                  <p className="mt-3 text-xs text-stone-500">
                    {permCount === 1
                      ? t("users.permissionsOne", { count: permCount })
                      : t("users.permissionsMany", { count: permCount })}
                    {scoped.length > 0
                      ? scoped.length === 1
                        ? t("users.scopedOne", { count: scoped.length })
                        : t("users.scopedMany", { count: scoped.length })
                      : ""}
                    {user.createdAt
                      ? t("users.since", {
                          date: new Date(user.createdAt).toLocaleDateString(
                            locale
                          )
                        })
                      : ""}
                  </p>
                  {scoped.length > 0 ? (
                    <ul className="mt-2 space-y-1 text-xs text-stone-600">
                      {scoped.slice(0, 6).map((grant) => (
                        <li key={grantKey(grant)} className="font-mono">
                          {grant.permission}@
                          {instanceNameById.get(grant.instanceId ?? "") ??
                            grant.instanceId}
                        </li>
                      ))}
                      {scoped.length > 6 ? (
                        <li>
                          {t("users.andMore", { count: scoped.length - 6 })}
                        </li>
                      ) : null}
                    </ul>
                  ) : null}
                  {canManage ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => handleStartEdit(user)}
                      >
                        {t("users.editPermissions")}
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => void handleDelete(user)}
                      >
                        {t("common.delete")}
                      </Button>
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </section>
      </div>
    </AppShell>
  )
}
