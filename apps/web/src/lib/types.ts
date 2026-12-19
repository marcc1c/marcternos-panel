import type {
  InstanceRole,
  Permission,
  PermissionGrant,
  RolePreset
} from "@marcternos/shared"

export type ApiErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "CONFLICT"
  | "DOCKER_UNAVAILABLE"
  | "INTERNAL"

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode
    message: string
  }
}

export interface MeUser {
  id: string
  email: string
  name: string
  rolePreset: RolePreset | null
}

export type EffectivePermission = Permission | PermissionGrant | string

export interface MeResponse {
  user: MeUser
  permissions: EffectivePermission[]
  authDisabled?: boolean
}

export type InstanceStatus =
  | "running"
  | "stopped"
  | "starting"
  | "stopping"
  | "error"
  | "unknown"

export type InstanceSoftware =
  | "VANILLA"
  | "PAPER"
  | "PURPUR"
  | "FABRIC"
  | "FORGE"
  | "QUILT"
  | "SPIGOT"

export interface Instance {
  id: string
  name: string
  software: InstanceSoftware
  version: string
  mcPort: number
  memory: string
  jvmArgs: string
  status: InstanceStatus
  containerId: string | null
  createdAt: string
  updatedAt: string
  dockerError?: string
  pendingRestart?: boolean
}

export interface InstancesResponse {
  instances: Instance[]
}

export interface CreateInstanceBody {
  name: string
  software: InstanceSoftware
  version: string
  memory: string
  mcPort: number
  jvmArgs?: string
  start?: boolean
}

export interface UpdateInstanceBody {
  name?: string
  software?: InstanceSoftware
  version?: string
  memory?: string
  mcPort?: number
  jvmArgs?: string
}

export interface PanelUser {
  id: string
  email: string
  name: string
  rolePreset: RolePreset | null
  permissions: PermissionGrant[]
  storedPermissions?: PermissionGrant[]
  instanceRoles?: Record<string, InstanceRole>
  createdAt: string
}

export interface UsersResponse {
  users: PanelUser[]
}

export interface CreateUserBody {
  email: string
  password: string
  name: string
  rolePreset?: RolePreset | null
  permissions?: PermissionGrant[]
  instanceRoles?: Record<string, InstanceRole | null>
}

export interface InstanceMember {
  userId: string
  email: string
  name: string
  role: InstanceRole
  createdAt: string
  updatedAt: string
}

export interface InstanceMembersResponse {
  members: InstanceMember[]
}

export const INSTANCE_ROLE_OPTIONS: InstanceRole[] = [
  "admin",
  "operator",
  "viewer"
]

export const INSTANCE_SOFTWARE_OPTIONS: InstanceSoftware[] = [
  "VANILLA",
  "PAPER",
  "PURPUR",
  "FABRIC",
  "FORGE",
  "QUILT",
  "SPIGOT"
]

export const INSTANCE_SOFTWARE_LABELS: Record<InstanceSoftware, string> = {
  VANILLA: "Vanilla (oficial)",
  PAPER: "Paper",
  PURPUR: "Purpur",
  FABRIC: "Fabric",
  FORGE: "Forge",
  QUILT: "Quilt",
  SPIGOT: "Spigot"
}

export const ROLE_PRESET_OPTIONS: RolePreset[] = [
  "owner",
  "admin",
  "operator",
  "viewer",
  "friend"
]

export interface InstanceStats {
  running: boolean
  cpuPercent: number | null
  memoryUsedBytes: number | null
  memoryLimitBytes: number | null
  memoryPercent: number | null
  memoryLabel: string
  resolvedVersion: string | null
  displayVersion: string
  software: string
  mcPort: number
  onlinePlayers: number | null
  worldName: string
  worldSizeBytes: number | null
  worldSizeLabel: string
  tps: number | null
  mspt: number | null
  connectHost?: string
  startedAt?: string | null
}

export interface LogsResponse {
  lines: string[]
  source: "docker" | "file" | "empty"
}

export interface ConsoleCommandResponse {
  ok: true
  output: string
}

export interface PlayerLocation {
  x: number
  y: number
  z: number
}

export interface PlayerSummary {
  name: string
  online: boolean
  op: boolean
  whitelisted: boolean
  bannedUuid: boolean
  bannedIp: boolean
  ip?: string | null
  dimension?: string | null
  location?: PlayerLocation | null
}

export interface PlayerDetail extends PlayerSummary {
  uuid?: string | null
}

export interface PlayersResponse {
  online: string[]
  ops: string[]
  whitelist: string[]
  banned: string[]
  bannedIps?: string[]
  onlineSource: "rcon" | "unavailable"
  /** Enriched list when API supports it; prefer over synthesizing from arrays. */
  players?: PlayerSummary[]
}

export interface PropertiesResponse {
  properties: Record<string, string>
}

export type BackupKind = "manual" | "scheduled" | "pre_restore"

export interface BackupItem {
  id: string
  fileName: string
  sizeBytes: number
  kind: BackupKind
  title: string | null
  description: string | null
  createdAt: string
  createdByEmail: string | null
  note?: string | null
  warning?: string
  stoppedServer?: boolean
  message?: string
}

export interface BackupSettings {
  autoEnabled: boolean
  intervalHours: number
  retainNormal: number
  retainPreRestore: number
  lastAutoAt: string | null
}

export interface BackupBucket {
  backups: BackupItem[]
  count: number
  totalSizeBytes: number
}

export type BackupDiskIssueReason =
  | "not_in_database"
  | "missing_file"
  | "zero_bytes"
  | "not_zip"

export interface BackupDiskIssue {
  fileName: string
  sizeBytes: number
  reason: BackupDiskIssueReason
  id?: string
}

export interface BackupsResponse {
  backups: BackupItem[]
  normal: BackupBucket
  preRestore: BackupBucket
  totalSizeBytes: number
  count: number
  orphans: BackupDiskIssue[]
  invalid: BackupDiskIssue[]
  settings: BackupSettings
}

export interface AuditEntry {
  id: string
  userId: string | null
  userEmail: string | null
  action: string
  instanceId: string | null
  ip: string | null
  meta: Record<string, unknown> | null
  createdAt: string
}

export interface AuditResponse {
  entries: AuditEntry[]
}

export interface FileEntry {
  name: string
  type: "file" | "dir"
  size: number
  mtime: string
  protected?: boolean
}

export interface FilesListResponse {
  path: string
  entries: FileEntry[]
}

export interface FileContentResponse {
  path: string
  content: string
  size: number
}

export interface PanelSettings {
  baseUrl: string
  baseUrlReadOnly: true
  defaultMemory: string
  defaultMcPort: number
  mcImage: string
  source: {
    defaultMemory: "db" | "env"
    defaultMcPort: "db" | "env"
    mcImage: "db" | "env"
  }
}
