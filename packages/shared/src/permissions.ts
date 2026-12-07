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

export type PermissionScopeType = "global" | "instance"

export interface PermissionGrant {
  permission: Permission
  scopeType: PermissionScopeType
  instanceId?: string | null
}
