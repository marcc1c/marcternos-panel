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
import { ApiError, apiFetch } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { canManageUsers, canViewUsers } from "@/lib/permissions"
import {
  ROLE_PRESET_OPTIONS,
  type CreateUserBody,
  type PanelUser,
  type UsersResponse
} from "@/lib/types"

type PermissionMode = "preset" | "checklist"

const PRESET_LABELS: Record<RolePreset, string> = {
  owner: "Owner",
  admin: "Admin",
  operator: "Operator",
  viewer: "Viewer",
  friend: "Friend"
}

export default function UsersPage() {
  const router = useRouter()
  const { me, isLoading } = useAuth()
  const [users, setUsers] = useState<PanelUser[]>([])
  const [listError, setListError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [formSuccess, setFormSuccess] = useState<string | null>(null)
  const [isLoadingList, setIsLoadingList] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [mode, setMode] = useState<PermissionMode>("preset")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [name, setName] = useState("")
  const [rolePreset, setRolePreset] = useState<RolePreset>("friend")
  const [selectedPermissions, setSelectedPermissions] = useState<Permission[]>(
    [...ROLE_PRESET_PERMISSIONS.friend]
  )

  const canView = canViewUsers(me)
  const canManage = canManageUsers(me)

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
        err instanceof Error ? err.message : "No se pudieron cargar los usuarios"
      )
    } finally {
      setIsLoadingList(false)
    }
  }, [])

  useEffect(() => {
    if (!isLoading && me && canView) {
      void loadUsers()
    }
  }, [isLoading, me, canView, loadUsers])

  const permissionHints = useMemo(() => {
    if (mode === "preset") {
      return ROLE_PRESET_PERMISSIONS[rolePreset]
    }

    return selectedPermissions
  }, [mode, rolePreset, selectedPermissions])

  const handlePresetChange = (next: RolePreset) => {
    setRolePreset(next)
    setSelectedPermissions([...ROLE_PRESET_PERMISSIONS[next]])
  }

  const handleTogglePermission = (permission: Permission) => {
    setSelectedPermissions((current) => {
      if (current.includes(permission)) {
        return current.filter((item) => item !== permission)
      }

      return [...current, permission]
    })
  }

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)
    setFormSuccess(null)
    setIsCreating(true)

    const grants: PermissionGrant[] = permissionHints.map((permission) => ({
      permission,
      scopeType: "global",
      instanceId: null
    }))

    const body: CreateUserBody = {
      email,
      password,
      name,
      rolePreset: mode === "preset" ? rolePreset : null,
      permissions: mode === "checklist" ? grants : undefined
    }

    if (mode === "preset") {
      body.rolePreset = rolePreset
    }

    try {
      const created = await apiFetch<PanelUser>("/api/users", {
        method: "POST",
        body
      })

      setUsers((current) => [created, ...current])
      setEmail("")
      setPassword("")
      setName("")
      setRolePreset("friend")
      setSelectedPermissions([...ROLE_PRESET_PERMISSIONS.friend])
      setMode("preset")
      setShowForm(false)
      setFormSuccess(`Usuario «${created.name || created.email}» creado`)
      await loadUsers()
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "No se pudo crear el usuario"
      )
    } finally {
      setIsCreating(false)
    }
  }

  if (!isLoading && me && !canView) {
    return null
  }

  return (
    <AppShell
      title="Usuarios"
      description="Invita a la familia o amigos y decide qué pueden hacer."
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-stone-600">
            {users.length === 0
              ? "Sin usuarios listados"
              : `${users.length} usuario${users.length === 1 ? "" : "s"}`}
          </p>

          {canManage ? (
            <Button
              variant={showForm ? "secondary" : "primary"}
              onClick={() => setShowForm((value) => !value)}
              aria-expanded={showForm}
              aria-controls="create-user-form"
            >
              {showForm ? "Cerrar formulario" : "Crear usuario"}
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
            id="create-user-form"
            onSubmit={(event) => void handleCreate(event)}
            className="space-y-4 rounded-2xl bg-white/80 p-5 ring-1 ring-stone-200"
            aria-label="Crear usuario"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre" htmlFor="user-name">
                <Input
                  id="user-name"
                  required
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Amigo"
                />
              </Field>

              <Field label="Email" htmlFor="user-email">
                <Input
                  id="user-email"
                  type="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="amigo@casa.local"
                />
              </Field>

              <Field
                label="Contraseña"
                htmlFor="user-password"
                hint="Mínimo 8 caracteres"
                className="sm:col-span-2"
              >
                <Input
                  id="user-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>
            </div>

            <fieldset className="space-y-3">
              <legend className="text-sm font-medium text-stone-700">
                Cómo asignar permisos
              </legend>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={mode === "preset" ? "primary" : "secondary"}
                  onClick={() => setMode("preset")}
                  aria-pressed={mode === "preset"}
                >
                  Preset de rol
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={mode === "checklist" ? "primary" : "secondary"}
                  onClick={() => setMode("checklist")}
                  aria-pressed={mode === "checklist"}
                >
                  Checklist
                </Button>
              </div>
            </fieldset>

            {mode === "preset" ? (
              <Field label="Preset" htmlFor="user-preset">
                <Select
                  id="user-preset"
                  value={rolePreset}
                  onChange={(event) =>
                    handlePresetChange(event.target.value as RolePreset)
                  }
                >
                  {ROLE_PRESET_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {PRESET_LABELS[option]}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-stone-700">
                  Permisos (ámbito global)
                </legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {ALL_PERMISSIONS.map((permission) => {
                    const checked = selectedPermissions.includes(permission)
                    const id = `perm-${permission}`

                    return (
                      <label
                        key={permission}
                        htmlFor={id}
                        className="flex items-center gap-2 rounded-lg bg-stone-50 px-3 py-2 text-sm text-stone-700 ring-1 ring-stone-200"
                      >
                        <input
                          id={id}
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleTogglePermission(permission)}
                          className="size-4 rounded border-stone-300 text-emerald-700 focus:ring-emerald-600"
                        />
                        <span className="font-mono text-xs">{permission}</span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            )}

            <p className="text-xs text-stone-500">
              Efectivo: {permissionHints.length} permiso
              {permissionHints.length === 1 ? "" : "s"}
            </p>

            {formError ? (
              <p
                className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200"
                role="alert"
              >
                {formError}
              </p>
            ) : null}

            <Button type="submit" disabled={isCreating}>
              {isCreating ? "Creando…" : "Crear usuario"}
            </Button>
          </form>
        ) : null}

        <section aria-label="Lista de usuarios" className="space-y-3">
          {isLoadingList ? (
            <p className="rounded-xl bg-white/70 px-4 py-6 text-stone-600 ring-1 ring-stone-200">
              Cargando usuarios…
            </p>
          ) : null}

          {!isLoadingList && users.length === 0 ? (
            <div className="rounded-2xl bg-white/70 px-5 py-10 text-center ring-1 ring-stone-200">
              <p className="font-[family-name:var(--font-display)] text-xl text-stone-800">
                No hay usuarios que mostrar
              </p>
            </div>
          ) : null}

          <ul className="space-y-3">
            {users.map((user) => (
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
                      : "Custom"}
                  </span>
                </div>
                <p className="mt-3 text-xs text-stone-500">
                  {(user.permissions ?? []).length} permiso
                  {(user.permissions ?? []).length === 1 ? "" : "s"}
                  {user.createdAt
                    ? ` · desde ${new Date(user.createdAt).toLocaleDateString("es")}`
                    : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </AppShell>
  )
}
