export const PERMISSIONS = {
  INSTANCE_VIEW: "instance.view",
  INSTANCE_CREATE: "instance.create",
  INSTANCE_UPDATE: "instance.update",
  INSTANCE_DELETE: "instance.delete",
  INSTANCE_START: "instance.start",
  INSTANCE_STOP: "instance.stop",
  INSTANCE_RESTART: "instance.restart",
  CONSOLE_READ: "console.read",
  CONSOLE_WRITE: "console.write",
  PLAYERS_VIEW: "players.view",
  PLAYERS_MANAGE: "players.manage",
  FILES_VIEW: "files.view",
  FILES_MANAGE: "files.manage",
  BACKUPS_VIEW: "backups.view",
  BACKUPS_MANAGE: "backups.manage",
  SETTINGS_VIEW: "settings.view",
  SETTINGS_MANAGE: "settings.manage",
  USERS_VIEW: "users.view",
  USERS_MANAGE: "users.manage",
  PANEL_VERSION: "panel.version"
} as const

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS]

export const ALL_PERMISSIONS = Object.values(PERMISSIONS)

export const ROLE_PRESETS = {
  owner: "owner",
  admin: "admin",
  operator: "operator",
  viewer: "viewer",
  friend: "friend"
} as const

export type RolePreset = (typeof ROLE_PRESETS)[keyof typeof ROLE_PRESETS]

export const ROLE_PRESET_PERMISSIONS: Record<RolePreset, readonly Permission[]> = {
  owner: ALL_PERMISSIONS,
  admin: [
    PERMISSIONS.INSTANCE_VIEW,
    PERMISSIONS.INSTANCE_CREATE,
    PERMISSIONS.INSTANCE_UPDATE,
    PERMISSIONS.INSTANCE_DELETE,
    PERMISSIONS.INSTANCE_START,
    PERMISSIONS.INSTANCE_STOP,
    PERMISSIONS.INSTANCE_RESTART,
    PERMISSIONS.CONSOLE_READ,
    PERMISSIONS.CONSOLE_WRITE,
    PERMISSIONS.PLAYERS_VIEW,
    PERMISSIONS.PLAYERS_MANAGE,
    PERMISSIONS.FILES_VIEW,
    PERMISSIONS.FILES_MANAGE,
    PERMISSIONS.BACKUPS_VIEW,
    PERMISSIONS.BACKUPS_MANAGE,
    PERMISSIONS.SETTINGS_VIEW,
    PERMISSIONS.PANEL_VERSION
  ],
  operator: [
    PERMISSIONS.INSTANCE_VIEW,
    PERMISSIONS.INSTANCE_START,
    PERMISSIONS.INSTANCE_STOP,
    PERMISSIONS.INSTANCE_RESTART,
    PERMISSIONS.CONSOLE_READ,
    PERMISSIONS.CONSOLE_WRITE,
    PERMISSIONS.PLAYERS_VIEW,
    PERMISSIONS.PLAYERS_MANAGE,
    PERMISSIONS.PANEL_VERSION
  ],
  viewer: [
    PERMISSIONS.INSTANCE_VIEW,
    PERMISSIONS.CONSOLE_READ,
    PERMISSIONS.PLAYERS_VIEW,
    PERMISSIONS.PANEL_VERSION
  ],
  friend: [
    PERMISSIONS.INSTANCE_VIEW,
    PERMISSIONS.INSTANCE_START,
    PERMISSIONS.PANEL_VERSION
  ]
}

/**
 * Per-Minecraft-server membership roles (instance-scoped).
 * Distinct from panel ROLE_PRESETS (global panel access).
 */
export const INSTANCE_ROLES = {
  admin: "admin",
  operator: "operator",
  viewer: "viewer"
} as const

export type InstanceRole = (typeof INSTANCE_ROLES)[keyof typeof INSTANCE_ROLES]

export const ALL_INSTANCE_ROLES = Object.values(INSTANCE_ROLES)

/**
 * Permission bundles synced into `permission_grants` (scope=instance) when a
 * membership role is assigned. Never includes panel-global ops
 * (users.*, settings.*, instance.create, panel.version).
 *
 * - admin: full control of that instance (incl. delete, files write, backups manage, settings)
 * - operator: day-to-day ops; no delete/wipe, no instance.update (props/gamerules/config),
 *   no files.manage, no backups.manage (restore/delete/create)
 * - viewer: dashboard view + start only
 */
export const ROLE_INSTANCE_PERMISSIONS: Record<InstanceRole, readonly Permission[]> = {
  admin: [
    PERMISSIONS.INSTANCE_VIEW,
    PERMISSIONS.INSTANCE_UPDATE,
    PERMISSIONS.INSTANCE_DELETE,
    PERMISSIONS.INSTANCE_START,
    PERMISSIONS.INSTANCE_STOP,
    PERMISSIONS.INSTANCE_RESTART,
    PERMISSIONS.CONSOLE_READ,
    PERMISSIONS.CONSOLE_WRITE,
    PERMISSIONS.PLAYERS_VIEW,
    PERMISSIONS.PLAYERS_MANAGE,
    PERMISSIONS.FILES_VIEW,
    PERMISSIONS.FILES_MANAGE,
    PERMISSIONS.BACKUPS_VIEW,
    PERMISSIONS.BACKUPS_MANAGE
  ],
  operator: [
    PERMISSIONS.INSTANCE_VIEW,
    PERMISSIONS.INSTANCE_START,
    PERMISSIONS.INSTANCE_STOP,
    PERMISSIONS.INSTANCE_RESTART,
    PERMISSIONS.CONSOLE_READ,
    PERMISSIONS.CONSOLE_WRITE,
    PERMISSIONS.PLAYERS_VIEW,
    PERMISSIONS.PLAYERS_MANAGE,
    PERMISSIONS.FILES_VIEW,
    PERMISSIONS.BACKUPS_VIEW
  ],
  viewer: [PERMISSIONS.INSTANCE_VIEW, PERMISSIONS.INSTANCE_START]
}

export type PermissionScopeType = "global" | "instance"

export interface PermissionGrant {
  permission: Permission
  scopeType: PermissionScopeType
  instanceId?: string | null
}

const permissionSet = new Set<string>(ALL_PERMISSIONS)
const rolePresetSet = new Set<string>(Object.values(ROLE_PRESETS))
const instanceRoleSet = new Set<string>(ALL_INSTANCE_ROLES)

/** Type guard for catalog permission strings. */
export function isPermission(value: unknown): value is Permission {
  return typeof value === "string" && permissionSet.has(value)
}

/** Type guard for role preset ids. */
export function isRolePreset(value: unknown): value is RolePreset {
  return typeof value === "string" && rolePresetSet.has(value)
}

/** Type guard for per-instance membership role ids. */
export function isInstanceRole(value: unknown): value is InstanceRole {
  return typeof value === "string" && instanceRoleSet.has(value)
}

/** Expand a role preset into global permission grants. */
export function grantsFromPreset(preset: RolePreset): PermissionGrant[] {
  return ROLE_PRESET_PERMISSIONS[preset].map((permission) => ({
    permission,
    scopeType: "global" as const,
    instanceId: null
  }))
}

/** Expand an instance membership role into instance-scoped grants. */
export function grantsFromInstanceRole(
  instanceId: string,
  role: InstanceRole
): PermissionGrant[] {
  return ROLE_INSTANCE_PERMISSIONS[role].map((permission) => ({
    permission,
    scopeType: "instance" as const,
    instanceId
  }))
}

/**
 * Resolve the final grant set for create/update.
 * Explicit `permissions` wins when provided; otherwise the preset is used.
 */
export function resolvePermissionGrants(input: {
  rolePreset?: RolePreset | null
  permissions?: PermissionGrant[] | null
}): PermissionGrant[] {
  if (input.permissions) {
    return normalizeGrants(input.permissions)
  }

  if (input.rolePreset) {
    return grantsFromPreset(input.rolePreset)
  }

  return []
}

/** Deduplicate grants by permission + scope + instance. */
export function normalizeGrants(grants: PermissionGrant[]): PermissionGrant[] {
  const map = new Map<string, PermissionGrant>()

  for (const grant of grants) {
    if (!isPermission(grant.permission)) {
      continue
    }

    const scopeType = grant.scopeType === "instance" ? "instance" : "global"
    const instanceId = scopeType === "instance" ? (grant.instanceId ?? null) : null
    if (scopeType === "instance" && !instanceId) {
      continue
    }

    const key = `${grant.permission}:${scopeType}:${instanceId ?? ""}`
    map.set(key, {
      permission: grant.permission,
      scopeType,
      instanceId
    })
  }

  return [...map.values()]
}

/**
 * Effective grants = stored grants ∪ preset (as global).
 * Stored grants still win on exact key collisions via normalize.
 */
export function effectiveGrants(
  rolePreset: RolePreset | null | undefined,
  storedGrants: PermissionGrant[]
): PermissionGrant[] {
  const fromPreset = rolePreset ? grantsFromPreset(rolePreset) : []
  return normalizeGrants([...fromPreset, ...storedGrants])
}

/**
 * Check whether grants allow a permission.
 * - Without `instanceId`: any matching grant (global or instance-scoped) counts.
 * - With `instanceId`: global grant OR matching instance-scoped grant.
 */
export function hasPermission(
  grants: PermissionGrant[],
  permission: Permission,
  instanceId?: string | null
): boolean {
  for (const grant of grants) {
    if (grant.permission !== permission) {
      continue
    }

    if (grant.scopeType === "global") {
      return true
    }

    if (grant.scopeType !== "instance" || !grant.instanceId) {
      continue
    }

    if (instanceId === undefined) {
      return true
    }

    if (instanceId && grant.instanceId === instanceId) {
      return true
    }
  }

  return false
}

/** Instance ids visible via instance-scoped grants for a permission. */
export function scopedInstanceIds(
  grants: PermissionGrant[],
  permission: Permission
): string[] | "all" {
  let hasGlobal = false
  const ids = new Set<string>()

  for (const grant of grants) {
    if (grant.permission !== permission) {
      continue
    }

    if (grant.scopeType === "global") {
      hasGlobal = true
      break
    }

    if (grant.scopeType === "instance" && grant.instanceId) {
      ids.add(grant.instanceId)
    }
  }

  if (hasGlobal) {
    return "all"
  }

  return [...ids]
}
