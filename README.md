# marcternos

Panel web self-hosted para gestionar servidores Minecraft en un NAS Linux (Docker).

## Stack

- **Web:** Next.js + TypeScript + Tailwind (+ shadcn/ui en siguientes slices)
- **API:** Fastify (TypeScript)
- **Shared:** permisos RBAC + versión del panel
- **Datos:** PostgreSQL (+ Redis opcional)
- **Instancias MC:** contenedor Docker por instancia (`itzg/minecraft-server`) vía socket Docker

## Requisitos

- Node.js 20+
- pnpm 11+
- Docker (para Compose y para spawnear instancias)

## Arranque local (desarrollo)

```bash
cp .env.example .env
pnpm install
pnpm --filter @marcternos/shared build
pnpm dev
```

- Web: http://localhost:3000
- API health: http://localhost:4000/health
- Versión API: http://localhost:4000/version

## Docker Compose (esqueleto)

```bash
cp .env.example .env
docker compose up -d --build
```

El servicio `redis` usa el profile `redis` (`docker compose --profile redis up -d`).

## Monorepo

```text
apps/web       UI Next.js
apps/api       API Fastify
packages/shared  Permisos + PANEL_VERSION
docs/          Product brief y matriz RBAC
VERSION        Semver del panel (footer UI)
```

## Documentación

- [Product brief](docs/product-brief.md)
- [Matriz RBAC](docs/rbac-matrix.md)

## Versión

La versión del panel es **0.1.0** (`VERSION` + `packages/shared`). Se muestra en el footer de la UI y en `GET /version`.
