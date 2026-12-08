import { access, readFile } from "node:fs/promises"
import { constants as fsConstants } from "node:fs"
import path from "node:path"
import Docker from "dockerode"
import type { Env } from "../env.js"
import { ApiError, conflict, dockerUnavailable, internal } from "../lib/errors.js"
import {
  ensureInstanceDataDir,
  MC_PROCESS_GID,
  MC_PROCESS_UID
} from "../lib/instance-data-dir.js"
import type { InstanceRow } from "../db/schema.js"

function dockerErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  return String(error)
}

function isMissingImageError(message: string): boolean {
  return /no such image|not found.*image|image .* not found/i.test(message)
}

function isPortConflictError(message: string): boolean {
  return /port is already allocated|address already in use|bind:.*in use/i.test(
    message
  )
}

/** Same secret slice used for ENABLE_RCON / rcon-cli — keep create + exec aligned. */
function rconPassword(env: Env): string {
  return env.AUTH_SECRET.slice(0, 24)
}

async function ensureImage(docker: Docker, image: string): Promise<void> {
  try {
    await docker.getImage(image).inspect()
    return
  } catch {
    // Missing locally — pull below.
  }

  await new Promise<void>((resolve, reject) => {
    docker.pull(image, (error: Error | null, stream?: NodeJS.ReadableStream) => {
      if (error) {
        reject(error)
        return
      }
      if (!stream) {
        reject(new Error(`Docker pull returned no stream for ${image}`))
        return
      }
      docker.modem.followProgress(stream, (followError: Error | null) => {
        if (followError) {
          reject(followError)
          return
        }
        resolve()
      })
    })
  })
}

function parseServerProperties(raw: string): Record<string, string> {
  const props: Record<string, string> = {}
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith("#")) {
      continue
    }
    const eq = trimmed.indexOf("=")
    if (eq === -1) {
      continue
    }
    props[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1)
  }
  return props
}

export type DockerStatus =
  | "running"
  | "stopped"
  | "starting"
  | "stopping"
  | "error"
  | "unknown"

export interface DockerService {
  isAvailable: () => Promise<boolean>
  ensureAvailable: () => Promise<Docker>
  containerName: (instanceId: string) => string
  inspectStatus: (instance: InstanceRow) => Promise<{
    status: DockerStatus
    containerId: string | null
    dockerError?: string
  }>
  startInstance: (
    instance: InstanceRow,
    options?: { image?: string }
  ) => Promise<{
    status: DockerStatus
    containerId: string
  }>
  stopInstance: (instance: InstanceRow) => Promise<{
    status: DockerStatus
    containerId: string | null
  }>
  removeContainer: (instance: InstanceRow) => Promise<void>
  getLogs: (
    instance: InstanceRow,
    tail?: number
  ) => Promise<{ lines: string[]; source: "docker" }>
  execRcon: (instance: InstanceRow, command: string) => Promise<string>
  getStats: (instance: InstanceRow) => Promise<{
    running: boolean
    cpuPercent: number | null
    memoryUsedBytes: number | null
    memoryLimitBytes: number | null
    memoryPercent: number | null
    resolvedVersion: string | null
  }>
}

export interface ContainerStatsDto {
  running: boolean
  cpuPercent: number | null
  memoryUsedBytes: number | null
  memoryLimitBytes: number | null
  memoryPercent: number | null
  resolvedVersion: string | null
}

function parseResolvedVersion(lines: string[]): string | null {
  const patterns = [
    /Starting minecraft server version\s+([0-9]+(?:\.[0-9]+){1,3})/i,
    /Loading Minecraft\s+([0-9]+(?:\.[0-9]+){1,3})/i,
    /Minecraft\s+([0-9]+(?:\.[0-9]+){1,3})\s+with/i,
    /Server version:\s*([0-9]+(?:\.[0-9]+){1,3})/i
  ]

  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i]
    for (const pattern of patterns) {
      const match = pattern.exec(line)
      if (match?.[1]) {
        return match[1]
      }
    }
  }

  return null
}

function computeCpuPercent(stats: Docker.ContainerStats): number | null {
  const cpu = stats.cpu_stats
  const pre = stats.precpu_stats
  if (!cpu?.cpu_usage || !pre?.cpu_usage) {
    return null
  }

  const cpuDelta =
    Number(cpu.cpu_usage.total_usage) - Number(pre.cpu_usage.total_usage)
  const systemDelta =
    Number(cpu.system_cpu_usage ?? 0) - Number(pre.system_cpu_usage ?? 0)

  if (cpuDelta <= 0 || systemDelta <= 0) {
    return 0
  }

  const online =
    cpu.online_cpus ||
    cpu.cpu_usage.percpu_usage?.length ||
    1

  return Math.round((cpuDelta / systemDelta) * online * 1000) / 10
}

function parseMemoryBytes(memory: string): number {
  const match = /^(\d+(?:\.\d+)?)([KMGT]?)B?$/i.exec(memory.trim())
  if (!match) {
    return 2 * 1024 * 1024 * 1024
  }

  const value = Number(match[1])
  const unit = match[2].toUpperCase()
  const multipliers: Record<string, number> = {
    "": 1,
    K: 1024,
    M: 1024 ** 2,
    G: 1024 ** 3,
    T: 1024 ** 4
  }

  return Math.floor(value * (multipliers[unit] ?? 1024 ** 3))
}

function mapDockerState(state?: Docker.ContainerInspectInfo["State"]): DockerStatus {
  if (!state) {
    return "unknown"
  }

  if (state.Running) {
    return "running"
  }

  if (state.Dead || state.OOMKilled) {
    return "error"
  }

  if (state.Restarting) {
    return "starting"
  }

  if (state.Status === "created") {
    return "stopped"
  }

  if (state.Status === "exited" || state.Status === "stopped") {
    return "stopped"
  }

  return "unknown"
}

/** Dockerode wrapper that surfaces DOCKER_UNAVAILABLE cleanly. */
export function createDockerService(env: Env): DockerService {
  const socketPath = env.DOCKER_SOCKET

  const createClient = () =>
    new Docker({
      socketPath
    })

  const isAvailable = async () => {
    try {
      await access(socketPath, fsConstants.R_OK | fsConstants.W_OK)
      const docker = createClient()
      await docker.ping()
      return true
    } catch {
      return false
    }
  }

  const ensureAvailable = async () => {
    const ok = await isAvailable()
    if (!ok) {
      throw dockerUnavailable("Docker socket unavailable")
    }
    return createClient()
  }

  const containerName = (instanceId: string) => `marcternos-${instanceId}`

  const findContainer = async (docker: Docker, instance: InstanceRow) => {
    const name = containerName(instance.id)
    const list = await docker.listContainers({
      all: true,
      filters: {
        name: [name]
      }
    })

    const exact = list.find((item) =>
      item.Names?.some((n) => n === `/${name}` || n === name)
    )

    if (exact) {
      return docker.getContainer(exact.Id)
    }

    if (instance.containerId) {
      try {
        return docker.getContainer(instance.containerId)
      } catch {
        return null
      }
    }

    return null
  }

  const inspectStatus: DockerService["inspectStatus"] = async (instance) => {
    try {
      const docker = await ensureAvailable()
      const container = await findContainer(docker, instance)
      if (!container) {
        return {
          status: "stopped",
          containerId: null
        }
      }

      const info = await container.inspect()
      return {
        status: mapDockerState(info.State),
        containerId: info.Id
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === "DOCKER_UNAVAILABLE") {
        throw error
      }

      const message = error instanceof Error ? error.message : "Docker inspect failed"
      return {
        status: "unknown",
        containerId: instance.containerId,
        dockerError: message
      }
    }
  }

  const startInstance: DockerService["startInstance"] = async (
    instance,
    options
  ) => {
    const docker = await ensureAvailable()
    const name = containerName(instance.id)
    // Bind uses host path; API FS uses DATA_ROOT (same tree via compose mount).
    const hostDataPath = `${env.HOST_DATA_ROOT.replace(/\/$/, "")}/${instance.id}`
    const containerDataPath = path.join(env.DATA_ROOT, instance.id)
    await ensureInstanceDataDir(containerDataPath)

    const memoryBytes = parseMemoryBytes(instance.memory)
    const nanoCpus = Math.floor(env.DEFAULT_CPU_LIMIT * 1e9)
    const image = options?.image?.trim() || env.MC_IMAGE

    // Always recreate so memory/port/software/version/jvmArgs from DB apply.
    const existing = await findContainer(docker, instance)
    if (existing) {
      try {
        const info = await existing.inspect()
        if (info.State.Running) {
          await existing.stop({ t: 10 })
        }
      } catch {
        // continue remove
      }
      await existing.remove({ force: true })
    }

    const envVars = [
      "EULA=TRUE",
      `TYPE=${instance.software}`,
      `VERSION=${instance.version}`,
      `MEMORY=${instance.memory}`,
      "ENABLE_RCON=true",
      `RCON_PASSWORD=${rconPassword(env)}`,
      // Match itzg default user so /data writes succeed on NAS bind mounts.
      `UID=${MC_PROCESS_UID}`,
      `GID=${MC_PROCESS_GID}`
    ]
    const jvmArgs = (instance.jvmArgs ?? "").trim()
    if (jvmArgs) {
      envVars.push(`JVM_OPTS=${jvmArgs}`)
    }

    // Honor world options written to server.properties before first boot (create-world wizard).
    try {
      const propsPath = path.join(env.DATA_ROOT, instance.id, "server.properties")
      const raw = await readFile(propsPath, "utf8")
      const props = parseServerProperties(raw)
      if (props["level-seed"]?.trim()) {
        envVars.push(`SEED=${props["level-seed"].trim()}`)
      }
      if (props["level-type"]?.trim()) {
        envVars.push(`LEVEL_TYPE=${props["level-type"].trim()}`)
      }
      if (props["level-name"]?.trim()) {
        envVars.push(`LEVEL=${props["level-name"].trim()}`)
      }
      if (props["generate-structures"] !== undefined) {
        envVars.push(
          `GENERATE_STRUCTURES=${props["generate-structures"] === "true" ? "true" : "false"}`
        )
      }
      if (props["generate-bonus-chest"] === "true") {
        envVars.push("BONUS_CHEST=TRUE")
      }
    } catch {
      // No properties yet — itzg defaults
    }

    try {
      await ensureImage(docker, image)
    } catch (error) {
      const message = dockerErrorMessage(error)
      throw internal(
        `Could not pull Docker image «${image}»: ${message}. On the NAS run: sudo docker pull ${image}`
      )
    }

    let container: Docker.Container
    try {
      container = await docker.createContainer({
        name,
        Image: image,
        Env: envVars,
        HostConfig: {
          Binds: [`${hostDataPath}:/data`],
          PortBindings: {
            "25565/tcp": [
              {
                HostPort: String(instance.mcPort)
              }
            ]
          },
          Memory: memoryBytes,
          NanoCpus: nanoCpus,
          RestartPolicy: {
            Name: "unless-stopped"
          }
        },
        Labels: {
          "marcternos.instanceId": instance.id,
          "marcternos.managed": "true"
        }
      })
    } catch (error) {
      const message = dockerErrorMessage(error)
      if (isMissingImageError(message)) {
        throw internal(
          `Docker image missing: «${image}». On the NAS run: sudo docker pull ${image}`
        )
      }
      if (isPortConflictError(message)) {
        throw conflict(
          `Host port ${instance.mcPort} is already in use. Change the instance Minecraft port or free the port on the NAS, then start again.`
        )
      }
      throw internal(`Could not create Minecraft container: ${message}`)
    }

    try {
      await container.start()
    } catch (error) {
      const message = dockerErrorMessage(error)
      if (isPortConflictError(message)) {
        throw conflict(
          `Host port ${instance.mcPort} is already in use. Change the instance Minecraft port or free the port on the NAS, then start again.`
        )
      }
      throw internal(`Could not start Minecraft container: ${message}`)
    }

    const info = await container.inspect()
    return {
      status: mapDockerState(info.State),
      containerId: info.Id
    }
  }

  const stopInstance: DockerService["stopInstance"] = async (instance) => {
    const docker = await ensureAvailable()
    const container = await findContainer(docker, instance)

    if (!container) {
      return {
        status: "stopped",
        containerId: null
      }
    }

    const infoBefore = await container.inspect()
    if (infoBefore.State.Running) {
      await container.stop({ t: 20 })
    }

    const info = await container.inspect()
    return {
      status: mapDockerState(info.State),
      containerId: info.Id
    }
  }

  const removeContainer: DockerService["removeContainer"] = async (instance) => {
    const docker = await ensureAvailable()
    const container = await findContainer(docker, instance)
    if (!container) {
      return
    }

    try {
      const info = await container.inspect()
      if (info.State.Running) {
        await container.stop({ t: 10 })
      }
    } catch {
      // continue to remove
    }

    await container.remove({ force: true })
  }

  const getLogs: DockerService["getLogs"] = async (instance, tail = 200) => {
    const docker = await ensureAvailable()
    const container = await findContainer(docker, instance)
    if (!container) {
      return { lines: [], source: "docker" }
    }

    const buffer = (await container.logs({
      stdout: true,
      stderr: true,
      tail,
      timestamps: false
    })) as Buffer

    const text = buffer.toString("utf8")
    // Docker multiplexed stream often prefixes frames; strip non-printables lightly
    const cleaned = text.replace(/\u0000/g, "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
    const lines = cleaned
      .split(/\r?\n/)
      .map((line) => line.replace(/^[^\x20-\x7E]* /, "").trimEnd())
      .filter((line) => line.length > 0)

    return { lines, source: "docker" }
  }

  const execRcon: DockerService["execRcon"] = async (instance, command) => {
    const docker = await ensureAvailable()
    const container = await findContainer(docker, instance)
    if (!container) {
      throw dockerUnavailable("Container not found for RCON")
    }

    const info = await container.inspect()
    if (!info.State.Running) {
      throw conflict("Instance is not running")
    }

    const exec = await container.exec({
      Cmd: ["rcon-cli", ...command.split(" ").filter(Boolean)],
      AttachStdout: true,
      AttachStderr: true
    })

    const stream = await exec.start({ hijack: true, stdin: false })
    const chunks: Buffer[] = []

    await new Promise<void>((resolve, reject) => {
      stream.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
      stream.on("error", reject)
      stream.on("end", () => resolve())
    })

    return Buffer.concat(chunks)
      .toString("utf8")
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
      .trim()
  }

  const getStats: DockerService["getStats"] = async (instance) => {
    const empty: ContainerStatsDto = {
      running: false,
      cpuPercent: null,
      memoryUsedBytes: null,
      memoryLimitBytes: null,
      memoryPercent: null,
      resolvedVersion: null
    }

    try {
      const docker = await ensureAvailable()
      const container = await findContainer(docker, instance)
      if (!container) {
        return empty
      }

      const info = await container.inspect()
      if (!info.State.Running) {
        return empty
      }

      const raw = (await container.stats({ stream: false })) as Docker.ContainerStats
      const cpuPercent = computeCpuPercent(raw)
      const usage = Number(raw.memory_stats?.usage ?? 0)
      const limit = Number(raw.memory_stats?.limit ?? 0)
      const cache = Number(raw.memory_stats?.stats?.cache ?? 0)
      const used = Math.max(0, usage - cache)
      const memoryPercent =
        limit > 0 ? Math.round((used / limit) * 1000) / 10 : null

      let resolvedVersion: string | null = null
      try {
        const logs = await getLogs(instance, 120)
        resolvedVersion = parseResolvedVersion(logs.lines)
      } catch {
        resolvedVersion = null
      }

      return {
        running: true,
        cpuPercent,
        memoryUsedBytes: used || usage || null,
        memoryLimitBytes: limit || null,
        memoryPercent,
        resolvedVersion
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === "DOCKER_UNAVAILABLE") {
        throw error
      }
      return empty
    }
  }

  return {
    isAvailable,
    ensureAvailable,
    containerName,
    inspectStatus,
    startInstance,
    stopInstance,
    removeContainer,
    getLogs,
    execRcon,
    getStats
  }
}
