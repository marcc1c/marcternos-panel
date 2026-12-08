import { access } from "node:fs/promises"
import { constants as fsConstants } from "node:fs"
import Docker from "dockerode"
import type { Env } from "../env.js"
import { ApiError, dockerUnavailable } from "../lib/errors.js"
import type { InstanceRow } from "../db/schema.js"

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
  startInstance: (instance: InstanceRow) => Promise<{
    status: DockerStatus
    containerId: string
  }>
  stopInstance: (instance: InstanceRow) => Promise<{
    status: DockerStatus
    containerId: string | null
  }>
  removeContainer: (instance: InstanceRow) => Promise<void>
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

  const startInstance: DockerService["startInstance"] = async (instance) => {
    const docker = await ensureAvailable()
    const name = containerName(instance.id)
    const hostDataPath = `${env.HOST_DATA_ROOT.replace(/\/$/, "")}/${instance.id}`
    const memoryBytes = parseMemoryBytes(instance.memory)
    const nanoCpus = Math.floor(env.DEFAULT_CPU_LIMIT * 1e9)

    let container = await findContainer(docker, instance)

    if (!container) {
      container = await docker.createContainer({
        name,
        Image: env.MC_IMAGE,
        Env: [
          "EULA=TRUE",
          `TYPE=${instance.software}`,
          `VERSION=${instance.version}`,
          `MEMORY=${instance.memory}`
        ],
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
    }

    const infoBefore = await container.inspect()
    if (!infoBefore.State.Running) {
      await container.start()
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

  return {
    isAvailable,
    ensureAvailable,
    containerName,
    inspectStatus,
    startInstance,
    stopInstance,
    removeContainer
  }
}
