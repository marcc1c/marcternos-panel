import { relations } from "drizzle-orm"
import {
  boolean,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex
} from "drizzle-orm/pg-core"

export const rolePresetEnum = pgEnum("role_preset", [
  "owner",
  "admin",
  "operator",
  "viewer",
  "friend"
])

export const permissionScopeEnum = pgEnum("permission_scope", ["global", "instance"])

export const instanceRoleEnum = pgEnum("instance_role", [
  "admin",
  "operator",
  "viewer"
])

export const instanceSoftwareEnum = pgEnum("instance_software", [
  "VANILLA",
  "PAPER",
  "PURPUR",
  "FABRIC",
  "FORGE",
  "QUILT",
  "SPIGOT"
])

export const instanceStatusEnum = pgEnum("instance_status", [
  "running",
  "stopped",
  "starting",
  "stopping",
  "error",
  "unknown"
])

export const backupKindEnum = pgEnum("backup_kind", [
  "manual",
  "scheduled",
  "pre_restore"
])

/** Better Auth user table + panel rolePreset. */
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("emailVerified").notNull().default(false),
  image: text("image"),
  rolePreset: rolePresetEnum("rolePreset"),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow()
})

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text("ipAddress"),
  userAgent: text("userAgent"),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" })
})

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("accountId").notNull(),
  providerId: text("providerId").notNull(),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  idToken: text("idToken"),
  accessTokenExpiresAt: timestamp("accessTokenExpiresAt", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow()
})

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow()
})

export const permissionGrants = pgTable(
  "permission_grants",
  {
    id: text("id").primaryKey(),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    permission: text("permission").notNull(),
    scopeType: permissionScopeEnum("scopeType").notNull().default("global"),
    instanceId: text("instanceId"),
    createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("permission_grants_unique").on(
      table.userId,
      table.permission,
      table.scopeType,
      table.instanceId
    )
  ]
)

export const instances = pgTable("instances", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  software: instanceSoftwareEnum("software").notNull().default("VANILLA"),
  version: text("version").notNull().default("LATEST"),
  mcPort: integer("mcPort").notNull(),
  memory: text("memory").notNull().default("2G"),
  jvmArgs: text("jvmArgs").notNull().default(""),
  status: instanceStatusEnum("status").notNull().default("stopped"),
  containerId: text("containerId"),
  backupAutoEnabled: boolean("backupAutoEnabled").notNull().default(false),
  backupIntervalHours: integer("backupIntervalHours").notNull().default(24),
  backupRetainNormal: integer("backupRetainNormal").notNull().default(10),
  backupRetainPreRestore: integer("backupRetainPreRestore").notNull().default(5),
  backupLastAutoAt: timestamp("backupLastAutoAt", { withTimezone: true }),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow()
})

/**
 * Per-instance membership: source of truth for admin/operator/viewer roles.
 * Grants for the pair are synced from ROLE_INSTANCE_PERMISSIONS.
 */
export const instanceMembers = pgTable(
  "instance_members",
  {
    id: text("id").primaryKey(),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    instanceId: text("instanceId")
      .notNull()
      .references(() => instances.id, { onDelete: "cascade" }),
    role: instanceRoleEnum("role").notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("instance_members_user_instance").on(table.userId, table.instanceId)
  ]
)

/** Cached MC version lists from public APIs (TTL enforced in service). */
export const versionCatalogCache = pgTable("version_catalog_cache", {
  software: text("software").primaryKey(),
  versionsJson: text("versionsJson").notNull(),
  source: text("source").notNull().default("remote"),
  fetchedAt: timestamp("fetchedAt", { withTimezone: true }).notNull().defaultNow()
})

export const backups = pgTable("backups", {
  id: text("id").primaryKey(),
  instanceId: text("instanceId")
    .notNull()
    .references(() => instances.id, { onDelete: "cascade" }),
  fileName: text("fileName").notNull(),
  sizeBytes: integer("sizeBytes").notNull().default(0),
  kind: backupKindEnum("kind").notNull().default("manual"),
  title: text("title"),
  description: text("description"),
  createdByUserId: text("createdByUserId"),
  createdByEmail: text("createdByEmail"),
  note: text("note"),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow()
})

export const auditLogs = pgTable("audit_logs", {
  id: text("id").primaryKey(),
  userId: text("userId"),
  userEmail: text("userEmail"),
  action: text("action").notNull(),
  instanceId: text("instanceId"),
  ip: text("ip"),
  meta: text("meta"),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow()
})

/** Key/value overrides for non-secret panel settings. */
export const panelSettings = pgTable("panel_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow()
})

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  permissionGrants: many(permissionGrants),
  instanceMembers: many(instanceMembers)
}))

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id]
  })
}))

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id]
  })
}))

export const permissionGrantRelations = relations(permissionGrants, ({ one }) => ({
  user: one(user, {
    fields: [permissionGrants.userId],
    references: [user.id]
  })
}))

export const instanceMemberRelations = relations(instanceMembers, ({ one }) => ({
  user: one(user, {
    fields: [instanceMembers.userId],
    references: [user.id]
  }),
  instance: one(instances, {
    fields: [instanceMembers.instanceId],
    references: [instances.id]
  })
}))

export type UserRow = typeof user.$inferSelect
export type InstanceRow = typeof instances.$inferSelect
export type PermissionGrantRow = typeof permissionGrants.$inferSelect
export type InstanceMemberRow = typeof instanceMembers.$inferSelect
export type BackupRow = typeof backups.$inferSelect
export type AuditLogRow = typeof auditLogs.$inferSelect
