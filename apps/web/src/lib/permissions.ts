import { PERMISSIONS, type Permission } from "@marcternos/shared"
import type { EffectivePermission, MeResponse } from "./types"

export function normalizePermissionKey(entry: EffectivePermission): string {
  if (typeof entry === "string") {
    return entry.includes("@") ? entry.split("@")[0] : entry
  }

  return entry.permission
}

export function hasPermission(
  me: MeResponse | null | undefined,
  permission: Permission,
  instanceId?: string
): boolean {
  if (!me?.permissions?.length) {
    return false
  }

  return me.permissions.some((entry) => {
    if (typeof entry === "string") {
      if (entry === permission) {
        return true
      }

      if (instanceId && entry === `${permission}@${instanceId}`) {
        return true
      }

      return false
    }

    if (entry.permission !== permission) {
      return false
    }

    if (entry.scopeType === "global" || !entry.instanceId) {
      return true
    }

    return Boolean(instanceId && entry.instanceId === instanceId)
  })
}

export function canViewUsers(me: MeResponse | null | undefined) {
  return hasPermission(me, PERMISSIONS.USERS_VIEW)
}

export function canManageUsers(me: MeResponse | null | undefined) {
  return hasPermission(me, PERMISSIONS.USERS_MANAGE)
}

/** Panel users.manage or instance admin (instance.update) can manage members. */
export function canManageInstanceMembers(
  me: MeResponse | null | undefined,
  instanceId?: string
) {
  return (
    canManageUsers(me) || hasPermission(me, PERMISSIONS.INSTANCE_UPDATE, instanceId)
  )
}

export function canViewInstanceMembers(
  me: MeResponse | null | undefined,
  instanceId?: string
) {
  return (
    canViewUsers(me) || hasPermission(me, PERMISSIONS.INSTANCE_UPDATE, instanceId)
  )
}

export function canViewInstances(me: MeResponse | null | undefined) {
  return hasPermission(me, PERMISSIONS.INSTANCE_VIEW)
}

export function canCreateInstances(me: MeResponse | null | undefined) {
  return hasPermission(me, PERMISSIONS.INSTANCE_CREATE)
}

export function canStartInstance(
  me: MeResponse | null | undefined,
  instanceId?: string
) {
  return hasPermission(me, PERMISSIONS.INSTANCE_START, instanceId)
}

export function canStopInstance(
  me: MeResponse | null | undefined,
  instanceId?: string
) {
  return hasPermission(me, PERMISSIONS.INSTANCE_STOP, instanceId)
}

export function canRestartInstance(
  me: MeResponse | null | undefined,
  instanceId?: string
) {
  return hasPermission(me, PERMISSIONS.INSTANCE_RESTART, instanceId)
}

export function canDeleteInstance(
  me: MeResponse | null | undefined,
  instanceId?: string
) {
  return hasPermission(me, PERMISSIONS.INSTANCE_DELETE, instanceId)
}

export function canReadConsole(
  me: MeResponse | null | undefined,
  instanceId?: string
) {
  return hasPermission(me, PERMISSIONS.CONSOLE_READ, instanceId)
}

export function canWriteConsole(
  me: MeResponse | null | undefined,
  instanceId?: string
) {
  return hasPermission(me, PERMISSIONS.CONSOLE_WRITE, instanceId)
}

export function canViewPlayers(
  me: MeResponse | null | undefined,
  instanceId?: string
) {
  return hasPermission(me, PERMISSIONS.PLAYERS_VIEW, instanceId)
}

export function canManagePlayers(
  me: MeResponse | null | undefined,
  instanceId?: string
) {
  return hasPermission(me, PERMISSIONS.PLAYERS_MANAGE, instanceId)
}

export function canUpdateInstance(
  me: MeResponse | null | undefined,
  instanceId?: string
) {
  return hasPermission(me, PERMISSIONS.INSTANCE_UPDATE, instanceId)
}

export function canViewBackups(
  me: MeResponse | null | undefined,
  instanceId?: string
) {
  return hasPermission(me, PERMISSIONS.BACKUPS_VIEW, instanceId)
}

export function canManageBackups(
  me: MeResponse | null | undefined,
  instanceId?: string
) {
  return hasPermission(me, PERMISSIONS.BACKUPS_MANAGE, instanceId)
}

export function canViewAudit(me: MeResponse | null | undefined) {
  return hasPermission(me, PERMISSIONS.SETTINGS_VIEW)
}

export function canViewFiles(
  me: MeResponse | null | undefined,
  instanceId?: string
) {
  return hasPermission(me, PERMISSIONS.FILES_VIEW, instanceId)
}

export function canManageFiles(
  me: MeResponse | null | undefined,
  instanceId?: string
) {
  return hasPermission(me, PERMISSIONS.FILES_MANAGE, instanceId)
}

export function canViewSettings(me: MeResponse | null | undefined) {
  return hasPermission(me, PERMISSIONS.SETTINGS_VIEW)
}

export function canManageSettings(me: MeResponse | null | undefined) {
  return hasPermission(me, PERMISSIONS.SETTINGS_MANAGE)
}
