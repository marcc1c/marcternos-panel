export { PANEL_VERSION } from "./version.js"
export {
  ALL_INSTANCE_ROLES,
  ALL_PERMISSIONS,
  INSTANCE_ROLES,
  PERMISSIONS,
  ROLE_INSTANCE_PERMISSIONS,
  ROLE_PRESETS,
  ROLE_PRESET_PERMISSIONS,
  effectiveGrants,
  grantsFromInstanceRole,
  grantsFromPreset,
  hasPermission,
  isInstanceRole,
  isPermission,
  isRolePreset,
  normalizeGrants,
  resolvePermissionGrants,
  scopedInstanceIds,
  type InstanceRole,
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
export {
  decodePropertiesBytes,
  escapeJavaPropertiesValue,
  parseJavaProperties,
  repairAuditMeta,
  repairUtf8Mojibake,
  serializeJavaProperties,
  unescapeJavaPropertiesValue
} from "./java-properties.js"
