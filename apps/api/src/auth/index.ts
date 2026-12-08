import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import type { Db } from "../db/index.js"
import * as schema from "../db/schema.js"
import type { Env } from "../env.js"
import { resolveApiBaseUrl } from "../env.js"
import { createId } from "../lib/ids.js"

export type Auth = ReturnType<typeof createAuth>

/** Build the Better Auth instance for email/password + Drizzle. */
export function createAuth(db: Db, env: Env) {
  const baseURL = resolveApiBaseUrl(env)

  return betterAuth({
    appName: "marcternos",
    baseURL,
    basePath: "/api/auth",
    secret: env.AUTH_SECRET,
    trustedOrigins: [env.BASE_URL],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification
      },
      camelCase: true
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 8
    },
    user: {
      additionalFields: {
        rolePreset: {
          type: "string",
          required: false,
          defaultValue: null,
          input: false,
          returned: true
        }
      }
    },
    advanced: {
      database: {
        generateId: (options) => {
          if (options.model === "user") {
            return createId("usr")
          }
          if (options.model === "session") {
            return createId("sess")
          }
          if (options.model === "account") {
            return createId("acc")
          }
          if (options.model === "verification") {
            return createId("ver")
          }
          return createId("usr")
        }
      },
      cookies: {
        session_token: {
          name: env.SESSION_COOKIE_NAME,
          attributes: {
            sameSite: "lax",
            httpOnly: true,
            path: "/"
          }
        }
      },
      defaultCookieAttributes: {
        sameSite: "lax",
        httpOnly: true,
        path: "/"
      }
    }
  })
}
