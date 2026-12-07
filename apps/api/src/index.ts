import Fastify from "fastify"
import { PANEL_VERSION } from "@marcternos/shared"

const port = Number(process.env.API_PORT || 4000)
const host = process.env.API_HOST || "0.0.0.0"
const trustProxy = String(process.env.TRUST_PROXY || "false").toLowerCase() === "true"

const app = Fastify({
  logger: true,
  trustProxy
})

app.get("/health", async () => ({
  ok: true,
  service: "marcternos-api"
}))

app.get("/version", async () => ({
  name: "marcternos",
  version: PANEL_VERSION
}))

app.get("/api/ready", async () => ({
  ready: true,
  version: PANEL_VERSION,
  message: "Bootstrap API — auth and Docker instances come next"
}))

async function main() {
  await app.listen({ port, host })
}

main().catch((error) => {
  app.log.error(error)
  process.exit(1)
})
