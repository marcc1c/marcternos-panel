import { eq } from "drizzle-orm"
import {
  effectiveGrants,
  hasPermission,
  isPermission,
  normalizeGrants,
  resolvePermissionGrants,
  scopedInstanceIds,
  type Permission,
  type PermissionGrant,
  type RolePreset
} from "@marcternos/shared"
import type { Db } from "../db/index.js"
import { permissionGrants, user, type UserRow } from "../db/schema.js"
import { createId } from "../lib/ids.js"
import { forbidden } from "../lib/errors.js"

export interface AuthUserView {
  id: string
  email: string
  name: string
  rolePreset: RolePreset | null
  createdAt: Date
}

/** Load stored grants for a user. */
export async function listStoredGrants(db: Db, userId: string): Promise<PermissionGrant[]> {
  const rows = await db
    .select()
    .from(permissionGrants)
    .where(eq(permissionGrants.userId, userId))

  return rows
    .filter((row) => isPermission(row.permission))
    .map((row) => ({
      permission: row.permission as Permission,
      scopeType: row.scopeType,
      instanceId: row.instanceId
    }))
}

/** Resolve effective grants (preset ∪ stored). */
export async function getEffectiveGrants(db: Db, row: UserRow): Promise<PermissionGrant[]> {
  const stored = await listStoredGrants(db, row.id)
  return effectiveGrants(row.rolePreset, stored)
}

/** Replace all grants for a user with the resolved set. */
export async function replaceUserGrants(
  db: Db,
  userId: string,
  input: {
    rolePreset?: RolePreset | null
    permissions?: PermissionGrant[] | null
  }
): Promise<PermissionGrant[]> {
  const grants = normalizeGrants(resolvePermissionGrants(input))
  const now = new Date()

  await db.delete(permissionGrants).where(eq(permissionGrants.userId, userId))

  if (grants.length > 0) {
    await db.insert(permissionGrants).values(
      grants.map((grant) => ({
        id: createId("grant"),
        userId,
        permission: grant.permission,
        scopeType: grant.scopeType,
        instanceId: grant.scopeType === "instance" ? grant.instanceId ?? null : null,
        createdAt: now
      }))
    )
  }

  return grants
}

/** Throw FORBIDDEN when the actor lacks the permission. */
export function assertPermission(
  grants: PermissionGrant[],
  permission: Permission,
  instanceId?: string | null
): void {
  if (!hasPermission(grants, permission, instanceId)) {
    throw forbidden(`Missing permission: ${permission}`)
  }
}

/** Filter instance ids by instance.view scope. */
export function visibleInstanceFilter(
  grants: PermissionGrant[]
): string[] | "all" {
  return scopedInstanceIds(grants, "instance.view")
}

export function toAuthUserView(row: UserRow): AuthUserView {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    rolePreset: row.rolePreset,
    createdAt: row.createdAt
  }
}

export async function getUserById(db: Db, userId: string): Promise<UserRow | null> {
  const [row] = await db.select().from(user).where(eq(user.id, userId)).limit(1)
  return row ?? null
}
