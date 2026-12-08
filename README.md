# marcternos

Panel web self-hosted para gestionar servidores Minecraft en un NAS Linux (Docker).

Repo: [marcc1c/marcternos-panel](https://github.com/marcc1c/marcternos-panel)

## Stack

- **Web:** Next.js + TypeScript + Tailwind
- **API:** Fastify + Better Auth + Drizzle + Dockerode
- **DB:** PostgreSQL
- **MC:** `itzg/minecraft-server` por instancia

## Puertos y paths

| Qué | Valor |
|-----|--------|
| Panel | `3847` |
| API (interna) | `3848` |
| Deploy NAS | `/volume1/docker/marcternos` |
| Datos host | `/volume1/docker/marcternos/data` |
| Datos en API | `/data` |

El navegador habla **solo con el panel** (`:3847`). Next.js hace proxy de `/api/*` a la API (`API_INTERNAL_URL`) para cookies same-origin.

## Arranque local (desarrollo)

### 1. Dependencias

```bash
cp .env.example .env
```

Edita al menos:

- `AUTH_SECRET` (≥32 caracteres)
- `OWNER_EMAIL` / `OWNER_PASSWORD`
- `POSTGRES_PASSWORD`
- `DATABASE_URL` → si Postgres va en compose: deja el host `postgres`; si solo levantas Postgres y corres API en host, usa `127.0.0.1`

Defaults útiles ya en `.env.example`:

- `NEXT_PUBLIC_API_URL=` (vacío → same-origin `/api`)
- `API_BASE_URL=http://localhost:3847` (Better Auth / cookies)
- `API_INTERNAL_URL=http://localhost:3848` (proxy Next → API)

```bash
pnpm install
pnpm --filter @marcternos/shared build
```

### 2. Base de datos

Levanta Postgres (compose solo DB o stack completo):

```bash
docker compose up -d postgres
# espera healthy
pnpm --filter @marcternos/api db:push
```

### 3. API + Web

```bash
pnpm dev
```

- Panel: http://localhost:3847  
- Login Owner: `OWNER_EMAIL` / `OWNER_PASSWORD`  
- Health API directa (opcional): http://localhost:3848/health  

Al arrancar la API vacía se **siembra el Owner** automáticamente.

## Docker Compose (NAS)

En `/volume1/docker/marcternos`:

```bash
cp .env.example .env
# Edita OWNER_*, AUTH_SECRET, POSTGRES_PASSWORD, BASE_URL=http://<IP-NAS>:3847
# API_BASE_URL debe coincidir con BASE_URL
# API_INTERNAL_URL=http://api:3848  (ya default en compose para el servicio web)

docker compose up -d --build
```

Abre `http://<IP-NAS>:3847` → login Owner.

Redis opcional: `docker compose --profile redis up -d`

## Softwares soportados (create)

Vanilla, Paper, Purpur, Fabric, Forge, Quilt, Spigot (`TYPE` itzg).

## Ops por instancia (`/servers/[id]`)

- Consola: logs + comando (RCON / `rcon-cli`)
- Jugadores: online, op/deop, whitelist, ban/pardon
- `server.properties` editor básico
- **Gamerules** vía RCON (servidor en marcha)
- Backups: create / download / restore / delete
- Archivos: explorador con list/edit/upload/download/delete (anti path-traversal)
- Addons lite: `plugins/` o `mods/` según software
- Catálogo de versiones MC cacheado (TTL 6h) en create/edit
- Ajustes por instancia: memoria / JVM / puerto / software+versión (`PATCH`, aplica al recrear contenedor)

## Audit, usuarios y ajustes

- `/users` (`users.manage`): presets + grants **globales o por instancia**
- `/audit` (`settings.view`): start/stop/delete/backups y logins fallidos
- `/settings` (`settings.view/manage`): defaults memoria/puerto/imagen; `BASE_URL` solo lectura (`.env`)

Tras pull (slices 4–6; 7 sin schema nuevo): `pnpm --filter @marcternos/api db:push`  
(tablas `backups`, `audit_logs`, `panel_settings`, `version_catalog_cache`; columna `instances.jvmArgs`).

## Documentación

- [Product brief](docs/product-brief.md)
- [CHANGELOG](CHANGELOG.md)
- [Matriz RBAC](docs/rbac-matrix.md)
- [API contract v1](docs/api-contract-v1.md)
- [API delta slice 2](docs/api-contract-v1-slice2.md)
- [API delta slice 3](docs/api-contract-v1-slice3.md)
- [API delta slice 4](docs/api-contract-v1-slice4.md)
- [API delta slice 5](docs/api-contract-v1-slice5.md)
- [API delta slice 6](docs/api-contract-v1-slice6.md)
- [API delta slice 7](docs/api-contract-v1-slice7.md)
- [Open questions](docs/open-questions.md)

## Versión

**0.2.0** — MVP core cerrado (slices 1–7)
