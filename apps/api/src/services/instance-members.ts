import { and, eq } from "drizzle-orm"
import {
  grantsFromInstanceRole,
  isInstanceRole,
  type InstanceRole
} from "@marcternos/shared"
import type { Db } from "../db/index.js"
import { instanceMembers, instances, permissionGrants, user } from "../db/schema.js"
import { createId } from "../lib/ids.js"
import { notFound, validation } from "../lib/errors.js"

export interface InstanceMemberDto {
  userId: string
  email: string
  name: string
  role: InstanceRole
  createdAt: string
  updatedAt: string
}

/** Delete all instance-scoped grants for a user on one instance, then insert role bundle. */
async function syncGrantsForMembership(
  db: Db,
  userId: string,
  instanceId: string,
  role: InstanceRole | null
): Promise<void> {
  await db
    .delete(permissionGrants)
    .where(
      and(
        eq(permissionGrants.userId, userId),
        eq(permissionGrants.scopeType, "instance"),
        eq(permissionGrants.instanceId, instanceId)
      )
    )

  if (!role) {
    return
  }

  const grants = grantsFromInstanceRole(instanceId, role)
  if (grants.length === 0) {
    return
  }

  const now = new Date()
  await db.insert(permissionGrants).values(
    grants.map((grant) => ({
      id: createId("grant"),
      userId,
      permission: grant.permission,
      scopeType: "instance" as const,
      instanceId,
      createdAt: now
    }))
  )
}

async function assertInstanceExists(db: Db, instanceId: string): Promise<void> {
  const [row] = await db
    .select({ id: instances.id })
    .from(instances)
    .where(eq(instances.id, instanceId))
    .limit(1)
  if (!row) {
    throw notFound("Instance not found")
  }
}

async function assertUserExists(db: Db, userId: string): Promise<void> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
  if (!row) {
    throw notFound("User not found")
  }
}

/** List members of an instance with user display fields. */
export async function listInstanceMembers(
  db: Db,
  instanceId: string
): Promise<InstanceMemberDto[]> {
  await assertInstanceExists(db, instanceId)

  const rows = await db
    .select({
      userId: instanceMembers.userId,
      email: user.email,
      name: user.name,
      role: instanceMembers.role,
      createdAt: instanceMembers.createdAt,
      updatedAt: instanceMembers.updatedAt
    })
    .from(instanceMembers)
    .innerJoin(user, eq(user.id, instanceMembers.userId))
    .where(eq(instanceMembers.instanceId, instanceId))

  return rows.map((row) => ({
    userId: row.userId,
    email: row.email,
    name: row.name,
    role: row.role,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }))
}

/** Map of instanceId → role for a user. */
export async function getUserInstanceRoles(
  db: Db,
  userId: string
): Promise<Record<string, InstanceRole>> {
  const rows = await db
    .select({
      instanceId: instanceMembers.instanceId,
      role: instanceMembers.role
    })
    .from(instanceMembers)
    .where(eq(instanceMembers.userId, userId))

  const result: Record<string, InstanceRole> = {}
  for (const row of rows) {
    result[row.instanceId] = row.role
  }
  return result
}

/** Upsert membership and sync instance-scoped grants. */
export async function setInstanceMember(
  db: Db,
  instanceId: string,
  userId: string,
  role: InstanceRole
): Promise<InstanceMemberDto> {
  await assertInstanceExists(db, instanceId)
  await assertUserExists(db, userId)

  const now = new Date()
  const [existing] = await db
    .select()
    .from(instanceMembers)
    .where(
      and(
        eq(instanceMembers.userId, userId),
        eq(instanceMembers.instanceId, instanceId)
      )
    )
    .limit(1)

  if (existing) {
    await db
      .update(instanceMembers)
      .set({ role, updatedAt: now })
      .where(eq(instanceMembers.id, existing.id))
  } else {
    await db.insert(instanceMembers).values({
      id: createId("memb"),
      userId,
      instanceId,
      role,
      createdAt: now,
      updatedAt: now
    })
  }

  await syncGrantsForMembership(db, userId, instanceId, role)

  const members = await listInstanceMembers(db, instanceId)
  const found = members.find((member) => member.userId === userId)
  if (!found) {
    throw notFound("Member not found after save")
  }
  return found
}

/** Remove membership and clear instance-scoped grants for the pair. */
export async function removeInstanceMember(
  db: Db,
  instanceId: string,
  userId: string
): Promise<void> {
  await assertInstanceExists(db, instanceId)

  await db
    .delete(instanceMembers)
    .where(
      and(
        eq(instanceMembers.userId, userId),
        eq(instanceMembers.instanceId, instanceId)
      )
    )

  await syncGrantsForMembership(db, userId, instanceId, null)
}

/**
 * Replace all memberships for a user from a map (instanceId → role | null).
 * Null removes access; missing keys are left untouched when `replaceAll` is false.
 * When `replaceAll` is true, any membership not listed is removed.
 */
export async function applyUserInstanceRoles(
  db: Db,
  userId: string,
  roles: Record<string, InstanceRole | null>,
  replaceAll = true
): Promise<Record<string, InstanceRole>> {
  await assertUserExists(db, userId)

  const existing = await getUserInstanceRoles(db, userId)
  const nextIds = new Set(Object.keys(roles))

  for (const [instanceId, role] of Object.entries(roles)) {
    if (role === null) {
      if (existing[instanceId]) {
        await removeInstanceMember(db, instanceId, userId)
      }
      continue
    }

    if (!isInstanceRole(role)) {
      throw validation(`Invalid instance role: ${String(role)}`)
    }

    await setInstanceMember(db, instanceId, userId, role)
  }

  if (replaceAll) {
    for (const instanceId of Object.keys(existing)) {
      if (!nextIds.has(instanceId)) {
        await removeInstanceMember(db, instanceId, userId)
      }
    }
  }

  return getUserInstanceRoles(db, userId)
}

/** Parse `instanceRoles` body field into a map. */
export function parseInstanceRolesInput(
  value: unknown
): Record<string, InstanceRole | null> | null {
  if (value === undefined) {
    return null
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw validation("instanceRoles must be an object")
  }

  const result: Record<string, InstanceRole | null> = {}
  for (const [instanceId, role] of Object.entries(value as Record<string, unknown>)) {
    if (!instanceId.trim()) {
      throw validation("instanceRoles keys must be instance ids")
    }

    if (role === null) {
      result[instanceId] = null
      continue
    }

    if (!isInstanceRole(role)) {
      throw validation(`Invalid instance role for ${instanceId}: ${String(role)}`)
    }

    result[instanceId] = role
  }

  return result
}
