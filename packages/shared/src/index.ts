export { PANEL_VERSION } from "./version.js"
export {
  ALL_PERMISSIONS,
  PERMISSIONS,
  ROLE_PRESETS,
  ROLE_PRESET_PERMISSIONS,
  effectiveGrants,
  grantsFromPreset,
  hasPermission,
  isPermission,
  isRolePreset,
  normalizeGrants,
  resolvePermissionGrants,
  scopedInstanceIds,
  type Permission,
  type PermissionGrant,
  type PermissionScopeType,
  type RolePreset
} from "./permissions.js"
export {
  PROTECTED_ROOT_ENTRIES,
  PROTECTED_ROOT_FOLDERS,
  USER_MANAGED_DIRS,
  isPathProtected,
  normalizeRelativePath
} from "./file-protection.js"
