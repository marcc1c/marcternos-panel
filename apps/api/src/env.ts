import { z } from "zod"

const envSchema = z.object({
  API_PORT: z.coerce.number().default(3848),
  API_HOST: z.string().default("0.0.0.0"),
  API_BASE_URL: z.string().optional(),
  TRUST_PROXY: z
    .string()
    .default("false")
    .transform((value) => value.toLowerCase() === "true"),
  BASE_URL: z.string().default("http://localhost:3847"),
  DATABASE_URL: z.string().min(1),
  AUTH_SECRET: z.string().min(32),
  SESSION_COOKIE_NAME: z.string().default("marcternos_session"),
  /** When true, skip login and treat every request as the seeded owner. */
  AUTH_DISABLED: z
    .string()
    .default("false")
    .transform((value) => value.toLowerCase() === "true"),
  OWNER_EMAIL: z.string().email(),
  OWNER_PASSWORD: z.string().min(8),
  OWNER_NAME: z.string().default("Owner"),
  DOCKER_SOCKET: z.string().default("/var/run/docker.sock"),
  DATA_ROOT: z.string().default("/data"),
  HOST_DATA_ROOT: z.string().default("/volume1/docker/marcternos/data"),
  MC_IMAGE: z.string().default("itzg/minecraft-server:latest"),
  /** Default JVM heap for new instances (itzg MEMORY=). */
  DEFAULT_MEMORY: z.string().default("2G"),
  /**
   * Hard Docker RAM cap per MC container (HostConfig.Memory).
   * Heap is clamped below this so native overhead still fits.
   */
  MC_MEMORY_LIMIT: z.string().default("4G"),
  DEFAULT_CPU_LIMIT: z.coerce.number().default(2),
  DEFAULT_MC_PORT: z.coerce.number().default(25565),
  /** Address players use to join (LAN IP). Shown instead of the panel hostname. */
  MC_CONNECT_HOST: z.string().default(""),
  /** When true, run `drizzle-kit push` once on boot before migrate/seed. */
  RUN_DB_PUSH: z
    .string()
    .default("false")
    .transform((value) => value.toLowerCase() === "true"),
  /** Fastify log level — warn saves CPU/IO on low-resource hosts (panel). */
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("warn")
})

export type Env = z.infer<typeof envSchema>

let cached: Env | null = null

/** Parse and cache process env for the API process. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  if (cached) {
    return cached
  }

  const parsed = envSchema.safeParse(source)
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ")
    throw new Error(`Invalid environment: ${details}`)
  }

  cached = parsed.data
  return cached
}

/**
 * Public origin used by Better Auth for cookies / absolute URLs.
 * Default = panel BASE_URL so same-origin Next proxy (/api → API) works.
 */
export function resolveApiBaseUrl(env: Env): string {
  if (env.API_BASE_URL) {
    return env.API_BASE_URL.replace(/\/$/, "")
  }

  return env.BASE_URL.replace(/\/$/, "")
}
