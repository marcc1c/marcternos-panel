"use client"

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import {
  ALL_INSTANCE_ROLES,
  type InstanceRole,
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

type PanelRoleValue = RolePreset | ""
type InstanceRoleValue = InstanceRole | ""

function emptyRoleMatrix(instances: Instance[]): Record<string, InstanceRoleValue> {
  const next: Record<string, InstanceRoleValue> = {}
  for (const instance of instances) {
    next[instance.id] = ""
  }
  return next
}

function toInstanceRolesPayload(
  matrix: Record<string, InstanceRoleValue>
): Record<string, InstanceRole | null> {
  const payload: Record<string, InstanceRole | null> = {}
  for (const [instanceId, role] of Object.entries(matrix)) {
    payload[instanceId] = role === "" ? null : role
  }
  return payload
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
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [name, setName] = useState("")
  const [panelRole, setPanelRole] = useState<PanelRoleValue>("")
  const [roleMatrix, setRoleMatrix] = useState<Record<string, InstanceRoleValue>>(
    {}
  )

  const canView = canViewUsers(me)
  const canManage = canManageUsers(me)

  const instanceNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const instance of instances) {
      map.set(instance.id, instance.name)
    }
    return map
  }, [instances])

  const panelRoleLabel = useCallback(
    (preset: RolePreset | null | undefined) => {
      if (!preset) {
        return t("users.panelRoleNone")
      }
      const labels: Record<RolePreset, string> = {
        owner: t("users.panelOwner"),
        admin: t("users.panelAdmin"),
        operator: t("users.panelOperator"),
        viewer: t("users.panelViewer"),
        friend: t("users.panelFriend")
      }
      return labels[preset]
    },
    [t]
  )

  const instanceRoleLabel = useCallback(
    (role: InstanceRole) => {
      if (role === "admin") {
        return t("users.instanceRoleAdmin")
      }
      if (role === "operator") {
        return t("users.instanceRoleOperator")
      }
      return t("users.instanceRoleViewer")
    },
    [t]
  )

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
      setListError(err instanceof Error ? err.message : t("users.loadError"))
    } finally {
      setIsLoadingList(false)
    }
  }, [t])

  const loadInstances = useCallback(async () => {
    try {
      const data = await apiFetch<InstancesResponse>("/api/instances")
      setInstances(data.instances ?? [])
    } catch {
      // optional for role matrix
    }
  }, [])

  useEffect(() => {
    if (!isLoading && me && canView) {
      void loadUsers()
      void loadInstances()
    }
  }, [isLoading, me, canView, loadUsers, loadInstances])

  useEffect(() => {
    setRoleMatrix((current) => {
      const next = emptyRoleMatrix(instances)
      for (const instance of instances) {
        next[instance.id] = current[instance.id] ?? ""
      }
      return next
    })
  }, [instances])

  const resetForm = () => {
    setEditingId(null)
    setEmail("")
    setPassword("")
    setName("")
    setPanelRole("")
    setRoleMatrix(emptyRoleMatrix(instances))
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
    setPanelRole(user.rolePreset ?? "")
    const next = emptyRoleMatrix(instances)
    for (const [instanceId, role] of Object.entries(user.instanceRoles ?? {})) {
      next[instanceId] = role
    }
    setRoleMatrix(next)
    setFormError(null)
    setFormSuccess(null)
  }

  const handleRoleChange = (instanceId: string, value: string) => {
    setRoleMatrix((current) => ({
      ...current,
      [instanceId]: value as InstanceRoleValue
    }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)
    setFormSuccess(null)
    setIsSaving(true)

    const instanceRoles = toInstanceRolesPayload(roleMatrix)
    const rolePreset: RolePreset | null = panelRole === "" ? null : panelRole

    try {
      if (editingId) {
        await apiFetch<PanelUser>(`/api/users/${editingId}`, {
          method: "PATCH",
          body: {
            name: name.trim(),
            ...(password.trim() ? { password } : {}),
            rolePreset,
            instanceRoles
          }
        })
        setFormSuccess(t("users.updated"))
      } else {
        const body: CreateUserBody = {
          email,
          password,
          name,
          rolePreset,
          instanceRoles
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
      setFormError(err instanceof Error ? err.message : t("users.saveError"))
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
      setFormSuccess(t("users.deleted", { name: user.name || user.email }))
      if (editingId === user.id) {
        resetForm()
        setShowForm(false)
      }
      await loadUsers()
    } catch (err) {
      setListError(err instanceof Error ? err.message : t("users.deleteError"))
    }
  }

  if (!isLoading && me && !canView) {
    return null
  }

  return (
    <AppShell title={t("users.title")} description={t("users.description")}>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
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
            className="rounded-lg bg-accent-soft px-3 py-2 text-sm text-accent-fg ring-1 ring-accent/30"
            role="status"
          >
            {formSuccess}
          </p>
        ) : null}

        {listError ? (
          <p
            className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-fg ring-1 ring-danger-fg/25"
            role="alert"
          >
            {listError}
          </p>
        ) : null}

        {showForm && canManage ? (
          <form
            id="user-form"
            onSubmit={(event) => void handleSubmit(event)}
            className="space-y-5 rounded-2xl bg-surface/80 p-5 ring-1 ring-border"
            aria-label={editingId ? t("users.editAria") : t("users.createAria")}
          >
            <h2 className="font-[family-name:var(--font-display)] text-xl text-foreground">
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

            <Field
              label={t("users.panelRole")}
              htmlFor="user-panel-role"
              hint={t("users.panelRoleHint")}
            >
              <Select
                id="user-panel-role"
                value={panelRole}
                onChange={(event) =>
                  setPanelRole(event.target.value as PanelRoleValue)
                }
              >
                <option value="">{t("users.panelRoleNone")}</option>
                {ROLE_PRESET_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {panelRoleLabel(option)}
                  </option>
                ))}
              </Select>
            </Field>

            <fieldset className="space-y-3">
              <legend className="text-sm font-medium text-foreground">
                {t("users.instanceRoles")}
              </legend>
              <p className="text-xs text-muted">{t("users.instanceRolesHint")}</p>

              {instances.length === 0 ? (
                <p className="rounded-xl bg-surface-muted px-3 py-4 text-sm text-muted ring-1 ring-border">
                  {t("users.noInstances")}
                </p>
              ) : (
                <ul className="space-y-2">
                  {instances.map((instance) => (
                    <li
                      key={instance.id}
                      className="flex flex-col gap-2 rounded-xl bg-surface-muted px-3 py-3 ring-1 ring-border sm:flex-row sm:items-center sm:justify-between"
                    >
                      <span className="text-sm font-medium text-foreground">
                        {instance.name}
                      </span>
                      <Select
                        aria-label={`${instance.name} role`}
                        className="sm:max-w-xs"
                        value={roleMatrix[instance.id] ?? ""}
                        onChange={(event) =>
                          handleRoleChange(instance.id, event.target.value)
                        }
                      >
                        <option value="">{t("users.instanceRoleNone")}</option>
                        {ALL_INSTANCE_ROLES.map((role) => (
                          <option key={role} value={role}>
                            {instanceRoleLabel(role)}
                          </option>
                        ))}
                      </Select>
                    </li>
                  ))}
                </ul>
              )}
            </fieldset>

            {formError ? (
              <p
                className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-fg ring-1 ring-danger-fg/25"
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
            <p className="rounded-xl bg-surface/70 px-4 py-6 text-muted ring-1 ring-border">
              {t("users.loading")}
            </p>
          ) : null}

          {!isLoadingList && users.length === 0 ? (
            <div className="rounded-2xl bg-surface/70 px-5 py-10 text-center ring-1 ring-border">
              <p className="font-[family-name:var(--font-display)] text-xl text-foreground">
                {t("users.emptyTitle")}
              </p>
            </div>
          ) : null}

          <ul className="space-y-3">
            {users.map((user) => {
              const roles = Object.entries(user.instanceRoles ?? {})
              const roleCount = roles.length
              return (
                <li
                  key={user.id}
                  className="rounded-2xl bg-surface/85 p-4 ring-1 ring-border"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h2 className="text-lg font-semibold text-foreground">
                        {user.name || user.email}
                      </h2>
                      <p className="text-sm text-muted">{user.email}</p>
                    </div>
                    <span className="inline-flex w-fit rounded-md bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-fg ring-1 ring-accent/30">
                      {panelRoleLabel(user.rolePreset)}
                    </span>
                  </div>
                  <p className="mt-3 text-xs text-muted">
                    {roleCount === 0
                      ? t("users.rolesMany", { count: 0 })
                      : roleCount === 1
                        ? t("users.rolesOne", { count: roleCount })
                        : t("users.rolesMany", { count: roleCount })}
                    {user.createdAt
                      ? t("users.since", {
                          date: new Date(user.createdAt).toLocaleDateString(
                            locale
                          )
                        })
                      : ""}
                  </p>
                  {roles.length > 0 ? (
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {roles.map(([instanceId, role]) => (
                        <li
                          key={`${user.id}:${instanceId}`}
                          className="rounded-md bg-surface-muted px-2.5 py-1 text-xs text-foreground ring-1 ring-border"
                        >
                          {t("users.roleOnServer", {
                            role: instanceRoleLabel(role),
                            server:
                              instanceNameById.get(instanceId) ?? instanceId
                          })}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {canManage ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => handleStartEdit(user)}
                      >
                        {t("users.editUser")}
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
