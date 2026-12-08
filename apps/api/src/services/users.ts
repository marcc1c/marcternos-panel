import { eq } from "drizzle-orm"
import { hashPassword } from "better-auth/crypto"
import {
  isPermission,
  isRolePreset,
  type InstanceRole,
  type PermissionGrant,
  type RolePreset
} from "@marcternos/shared"
import { countOwners } from "../auth/seed.js"
import type { Db } from "../db/index.js"
import { account, user, type UserRow } from "../db/schema.js"
import { conflict, notFound, validation } from "../lib/errors.js"
import { createId } from "../lib/ids.js"
import {
  applyUserInstanceRoles,
  getUserInstanceRoles,
  parseInstanceRolesInput
} from "./instance-members.js"
import {
  getEffectiveGrants,
  listStoredGrants,
  replaceUserGrants,
  toAuthUserView
} from "./permissions.js"

export interface UserDto {
  id: string
  email: string
  name: string
  rolePreset: RolePreset | null
  /** Effective grants (preset ∪ stored). */
  permissions: PermissionGrant[]
  /** Grants stored in DB (for edit UI). */
  storedPermissions: PermissionGrant[]
  /** Per-instance membership roles (source of truth for server access). */
  instanceRoles: Record<string, InstanceRole>
  createdAt: string
}

function parseGrantInput(value: unknown): PermissionGrant[] | null {
  if (value === undefined) {
    return null
  }

  if (!Array.isArray(value)) {
    throw validation("permissions must be an array")
  }

  return value.map((item) => {
    if (!item || typeof item !== "object") {
      throw validation("Invalid permission grant")
    }

    const record = item as Record<string, unknown>
    if (!isPermission(record.permission)) {
      throw validation(`Unknown permission: ${String(record.permission)}`)
    }

    const scopeType = record.scopeType === "instance" ? "instance" : "global"
    const instanceId =
      typeof record.instanceId === "string" ? record.instanceId : null

    if (scopeType === "instance" && !instanceId) {
      throw validation("instance-scoped grants require instanceId")
    }

    return {
      permission: record.permission,
      scopeType,
      instanceId: scopeType === "instance" ? instanceId : null
    }
  })
}

function parseRolePreset(value: unknown): RolePreset | null | undefined {
  if (value === undefined) {
    return undefined
  }

  if (value === null) {
    return null
  }

  if (!isRolePreset(value)) {
    throw validation(`Invalid rolePreset: ${String(value)}`)
  }

  return value
}

async function toUserDto(db: Db, row: UserRow): Promise<UserDto> {
  const storedPermissions = await listStoredGrants(db, row.id)
  const permissions = await getEffectiveGrants(db, row)
  const instanceRoles = await getUserInstanceRoles(db, row.id)
  return {
    ...toAuthUserView(row),
    permissions,
    storedPermissions,
    instanceRoles,
    createdAt: row.createdAt.toISOString()
  }
}

/** List all users with effective permissions. */
export async function listUsers(db: Db): Promise<UserDto[]> {
  const rows = await db.select().from(user)
  const result: UserDto[] = []
  for (const row of rows) {
    result.push(await toUserDto(db, row))
  }
  return result
}

/** Create a credential user and materialize grants + instance roles. */
export async function createUser(
  db: Db,
  body: Record<string, unknown>
): Promise<UserDto> {
  const email = typeof body.email === "string" ? body.email.toLowerCase().trim() : ""
  const password = typeof body.password === "string" ? body.password : ""
  const name = typeof body.name === "string" ? body.name.trim() : ""
  const rolePreset = parseRolePreset(body.rolePreset) ?? null
  const permissions = parseGrantInput(body.permissions)
  const instanceRoles = parseInstanceRolesInput(body.instanceRoles)

  if (!email || !email.includes("@")) {
    throw validation("Valid email is required")
  }

  if (password.length < 8) {
    throw validation("Password must be at least 8 characters")
  }

  if (!name) {
    throw validation("Name is required")
  }

  const existing = await db.select().from(user).where(eq(user.email, email)).limit(1)
  if (existing.length > 0) {
    throw conflict("Email already registered")
  }

  const userId = createId("usr")
  const now = new Date()
  const passwordHash = await hashPassword(password)

  await db.insert(user).values({
    id: userId,
    email,
    name,
    emailVerified: true,
    rolePreset,
    createdAt: now,
    updatedAt: now
  })

  await db.insert(account).values({
    id: createId("acc"),
    accountId: userId,
    providerId: "credential",
    userId,
    password: passwordHash,
    createdAt: now,
    updatedAt: now
  })

  await replaceUserGrants(db, userId, {
    rolePreset,
    permissions
  })

  if (instanceRoles) {
    await applyUserInstanceRoles(db, userId, instanceRoles, true)
  }

  const row = await db.select().from(user).where(eq(user.id, userId)).limit(1)
  return toUserDto(db, row[0]!)
}

/** Patch user profile, password, grants, and/or instance roles. */
export async function updateUser(
  db: Db,
  userId: string,
  body: Record<string, unknown>,
  actorId: string
): Promise<UserDto> {
  const [row] = await db.select().from(user).where(eq(user.id, userId)).limit(1)
  if (!row) {
    throw notFound("User not found")
  }

  const patch: Partial<UserRow> = {
    updatedAt: new Date()
  }

  if (typeof body.name === "string") {
    const name = body.name.trim()
    if (!name) {
      throw validation("Name cannot be empty")
    }
    patch.name = name
  }

  const nextPreset = parseRolePreset(body.rolePreset)
  if (nextPreset !== undefined) {
    if (
      row.rolePreset === "owner" &&
      nextPreset !== "owner" &&
      (await countOwners(db)) <= 1
    ) {
      throw conflict("Cannot demote the last owner")
    }
    patch.rolePreset = nextPreset
  }

  if (typeof body.password === "string") {
    if (body.password.length < 8) {
      throw validation("Password must be at least 8 characters")
    }
    const passwordHash = await hashPassword(body.password)
    await db
      .update(account)
      .set({
        password: passwordHash,
        updatedAt: new Date()
      })
      .where(eq(account.userId, userId))
  }

  await db.update(user).set(patch).where(eq(user.id, userId))

  const permissions = parseGrantInput(body.permissions)
  if (permissions !== null || nextPreset !== undefined) {
    const [fresh] = await db.select().from(user).where(eq(user.id, userId)).limit(1)
    await replaceUserGrants(db, userId, {
      rolePreset: fresh!.rolePreset,
      permissions: permissions ?? undefined
    })
  }

  const instanceRoles = parseInstanceRolesInput(body.instanceRoles)
  if (instanceRoles) {
    await applyUserInstanceRoles(db, userId, instanceRoles, true)
  }

  void actorId

  const [updated] = await db.select().from(user).where(eq(user.id, userId)).limit(1)
  return toUserDto(db, updated!)
}

/** Delete a user with owner/self guards. */
export async function deleteUser(db: Db, userId: string, actorId: string): Promise<void> {
  if (userId === actorId) {
    throw conflict("Cannot delete yourself")
  }

  const [row] = await db.select().from(user).where(eq(user.id, userId)).limit(1)
  if (!row) {
    throw notFound("User not found")
  }

  if (row.rolePreset === "owner" && (await countOwners(db)) <= 1) {
    throw conflict("Cannot delete the last owner")
  }

  await db.delete(user).where(eq(user.id, userId))
}

export async function getUserDto(db: Db, userId: string): Promise<UserDto | null> {
  const [row] = await db.select().from(user).where(eq(user.id, userId)).limit(1)
  if (!row) {
    return null
  }
  return toUserDto(db, row)
}

export { listStoredGrants }
