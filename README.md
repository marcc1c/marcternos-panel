# marcternos

Panel web self-hosted para gestionar servidores Minecraft en un NAS Linux (Docker).

Repo: [marcc1c/marcternos-panel](https://github.com/marcc1c/marcternos-panel)

## Stack

- **Web:** Next.js + TypeScript + Tailwind
- **API:** Fastify + Better Auth + Drizzle + Dockerode
- **DB:** PostgreSQL
- **MC:** `itzg/minecraft-server` por instancia

## Idioma / Language

El panel web está en **español (por defecto)** e **inglés**. Cambia el idioma con el conmutador **ES / EN** en el login y en la cabecera del shell; la preferencia se guarda en cookie y `localStorage`.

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

- `NEXT_PUBLIC_API_URL=` (vacío → same-origin `/api`; **debe quedarse vacío** en Docker/NAS)
- `API_BASE_URL=http://localhost:3847` (Better Auth / cookies)
- `API_INTERNAL_URL=http://api:3848` (Docker/NAS). En dev local con API en host: `http://localhost:3848`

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
# API_INTERNAL_URL=http://api:3848 (NO uses la IP del NAS; rompe el proxy in-container)
# NEXT_PUBLIC_API_URL vacío

docker compose up -d --build
```

Al arrancar, la API aplica migraciones Drizzle si la tabla `user` no existe y siembra el Owner. En deploys antiguos hechos solo con `db:push`, el migrate se omite (schema ya presente).

Abre `http://<IP-NAS>:3847` → login Owner.

Redis opcional: `docker compose --profile redis up -d`

### Diagnóstico login HTTP 500 (NAS)

Orden recomendado:

1. **Estado de contenedores**
   ```bash
   cd /volume1/docker/marcternos
   docker compose ps
   docker compose logs --tail=80 api
   docker compose logs --tail=40 web
   ```
2. **Health API** (desde el NAS)
   ```bash
   curl -sS http://127.0.0.1:3848/health
   curl -sS http://127.0.0.1:3847/api/auth/ok || true
   ```
3. **Schema / seed** — si en logs de `api` aparece `relation "user" does not exist`, `Database migrate failed`, `Auth tables missing`, o el contenedor reinicia en bucle:
   ```bash
   # Rebuild + restart so ensureSchema/migrate + seedOwner corren al boot
   docker compose up -d --build api
   docker compose logs --tail=120 api
   # Busca: "Applying database migrations", "Seeded Owner user", o el error exacto
   ```
   Comprobar tablas:
   ```bash
   docker compose exec -T postgres \
     psql -U "${POSTGRES_USER:-marcternos}" -d "${POSTGRES_DB:-marcternos}" \
     -c '\dt'
   ```
   Desarrollo local (Postgres accesible desde el host):
   ```bash
   pnpm --filter @marcternos/api db:push
   ```
4. **Comprobar Owner sembrado**
   ```bash
   docker compose exec -T postgres \
     psql -U "${POSTGRES_USER:-marcternos}" -d "${POSTGRES_DB:-marcternos}" \
     -c 'select email, "rolePreset" from "user";'
   ```
   Si la tabla está vacía: reinicia `api` (seed solo corre con 0 users) tras confirmar `OWNER_EMAIL` / `OWNER_PASSWORD` en `.env`.
5. **URLs públicas**
   - `BASE_URL` y `API_BASE_URL` = `http://<IP-NAS>:3847` (mismo origen que el navegador)
   - `API_INTERNAL_URL=http://api:3848` (solo red Docker, servicio `web`)
   - `NEXT_PUBLIC_API_URL` vacío
   - Tras cambiar `.env`: `docker compose up -d api web`
6. **Proxy `fetch failed`** — si en logs de `web` aparece error de proxy/`fetch failed` al llamar a la API:
   - Causa típica: `.env` con `API_INTERNAL_URL=http://<IP-NAS>:3848` (IP del host). Desde dentro del contenedor `web` eso no es la API de compose.
   - Fix: `API_INTERNAL_URL=http://api:3848`, deja `NEXT_PUBLIC_API_URL` vacío, `docker compose up -d web`

## Softwares soportados (create)

Vanilla, Paper, Purpur, Fabric, Forge, Quilt, Spigot (`TYPE` itzg).

## Ops por instancia (`/servers/[id]`)

Layout tipo Marcternos v1: **sidebar** (Dashboard · Jugadores · Archivos · Backups · Propiedades · Gamerules · Plugins · Ajustes) + topbar **start / restart / stop** en todas las secciones.

Rutas anidadas: `/servers/[id]`, `/players`, `/files`, `/backups`, `/properties`, `/gamerules`, `/addons`, `/settings`.

- Dashboard: cards de estado + consola live (poll logs)
- Jugadores: online, op/deop, whitelist, ban/pardon
- `server.properties` editor básico
- **Gamerules** vía RCON (servidor en marcha)
- Backups: create / download / restore / delete
- Archivos: explorador con list/edit/upload/download/delete (anti path-traversal)
- Addons lite: `plugins/` o `mods/` según software
- Catálogo de versiones MC cacheado (TTL 6h) en create/edit
- Ajustes por instancia: memoria / JVM / puerto / software+versión (`PATCH`, aplica al recrear contenedor)
- Restart: `POST /api/instances/:id/restart` (`instance.restart`)

### Actualizar NAS tras este rebuild UX

Tras `git pull` en `/volume1/docker/marcternos`:

```bash
# Solo web (sidebar + dashboard + i18n UI)
docker compose up -d --build web

# Si aún no desplegaste el endpoint restart (commit API):
docker compose up -d --build api web
```

## Audit, usuarios y ajustes

- `/users` (`users.manage`): presets + grants **globales o por instancia**
- `/audit` (`settings.view`): start/stop/delete/backups y logins fallidos
- `/settings` (`settings.view/manage`): defaults memoria/puerto/imagen; `BASE_URL` solo lectura (`.env`)

Tras pull (slices 4–6; 7 sin schema nuevo): `pnpm --filter @marcternos/api db:push`  
(tablas `backups`, `audit_logs`, `panel_settings`, `version_catalog_cache`; columna `instances.jvmArgs`).

## Documentación

- [Product brief](docs/product-brief.md)
- [CHANGELOG](CHANGELOG.md)
- [NAS ops (perms / deploy / MC restart)](docs/nas-ops.md)
- [Matriz RBAC](docs/rbac-matrix.md)
- [API contract v1](docs/api-contract-v1.md)
- [API delta slice 2](docs/api-contract-v1-slice2.md)
- [API delta slice 3](docs/api-contract-v1-slice3.md)
- [API delta slice 4](docs/api-contract-v1-slice4.md)
- [API delta slice 5](docs/api-contract-v1-slice5.md)
- [API delta slice 6](docs/api-contract-v1-slice6.md)
- [API delta slice 7](docs/api-contract-v1-slice7.md)
- [Open questions](docs/open-questions.md)

### Reparar permisos de datos MC en el NAS

Si `itzg/minecraft-server` falla con `Unable to write eula to /data` o el dir aparece como `d---------`:

```bash
sudo chown -R 1000:1000 /volume1/docker/marcternos/data/<id>
sudo chmod -R u+rwX /volume1/docker/marcternos/data/<id>
# o: sudo bash scripts/nas-fix-instance-perms.sh
```

Detalle: [docs/nas-ops.md](docs/nas-ops.md).

## Versión

**0.2.0** — MVP core cerrado (slices 1–7)
