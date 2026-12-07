# Marcternos — Product Brief

**Producto:** marcternos  
**Workspace:** `C:\Users\mmyzx\Documents\GitHub\Marcternos2`  
**Versión inicial:** `0.1.0`  
**Estado:** requisitos congelados (2026-12-08)

## Visión

Panel web self-hosted, amigable y doméstico, para crear y gestionar varios servidores Minecraft. Corre entero en Docker (p. ej. en un NAS Linux), usa Docker por cada instancia Minecraft, y ofrece auth multi-usuario con permisos granulares (no solo roles fijos).

## Qué es una instancia

Una **instancia** es un servidor Minecraft gestionado por el panel: su propio contenedor Docker, volumen de datos, puerto, software/versión, JVM y configuración. Pueden existir muchas instancias; en MVP varias pueden estar **online en paralelo**, limitadas por los resource limits del contenedor/host (no por un hardcode en la app).

## Alcance MVP

- Auth multi-usuario desde el día 1 (varios usuarios con roles/permisos distintos).
- RBAC con presets + permisos individuales (p. ej. solo `start`, o `start`+`stop`), preferiblemente asignables por instancia (UI de asignación por instancia puede ser MVP-lite).
- CRUD de instancias; start / stop / restart vía Docker (imagen tipo `itzg/minecraft-server`).
- N instancias online en paralelo, acotadas por resource limits de Docker.
- Catálogo de softwares factible: Vanilla, Paper, Spigot, Purpur, Fabric, Forge, Quilt, etc.
- Configuración amplia: `server.properties`, JVM, puertos, y configs de plugins/mods cuando aplique.
- Footer / control de versión del panel (semver visible en UI).
- Panel en Docker; acceso por IP; diseño listo para reverse proxy (`trust proxy`, `BASE_URL` configurable).
- Defaults sugeridos de JVM/RAM en settings (no límites duros de app).
- Empezar limpio: **sin migrar** datos de Marcternos v1.

## No-goals (MVP)

- Migración desde Marcternos v1.
- Reverse proxy / HTTPS / dominio (solo diseño previo).
- Multi-host / agentes remotos / clustering.
- Proxy de red Minecraft (Velocity/Bungee).
- Marketplace de mods/plugins.
- Facturación / multi-tenant comercial.
- Hardcode de “máximo N servidores” en la aplicación.
- Copiar el código monolítico de Marcternos v1.

## Stack confirmado

| Capa | Tecnología |
|------|------------|
| Monorepo | pnpm workspaces |
| Web | Next.js (App Router) + TypeScript + Tailwind + shadcn/ui |
| API | TypeScript (Fastify) |
| DB | PostgreSQL |
| Cola / cache | Redis (opcional en MVP; previsto en Compose) |
| Orquestación | Docker Compose (panel + api + postgres [+ redis]) |
| Runtime MC | Contenedor por instancia vía Docker socket (Dockerode) + `itzg/minecraft-server` (o equivalente) |
| Host objetivo | NAS Linux; panel **dentro** de Docker |

## Roles base (presets)

Ver detalle en [`rbac-matrix.md`](./rbac-matrix.md).

- **Owner** — control total del panel y usuarios.
- **Admin** — gestión amplia de instancias y configuración.
- **Operator** — operaciones de juego (consola, jugadores).
- **Viewer** — solo lectura.
- **Friend / Custom** — preset mínimo o conjunto libre de permisos.

Los presets son atajos; cualquier usuario puede tener un conjunto custom de permisos (global y/o por instancia).

## Constraints (NAS / Docker)

- El panel no asume privilegios de host más allá del **Docker socket** montado (y volúmenes de datos).
- Datos de instancias en volumen persistente configurable (`DATA_ROOT` / path en NAS).
- Resource limits (CPU/RAM) por contenedor de instancia; la app expone settings de defaults, no impone tope global hardcodeado.
- Networking: publicar puertos MC en la IP del NAS; sin depender de Traefik/Caddy en MVP.
- Confiar en proxy cuando exista (`TRUST_PROXY`, `BASE_URL`, cookies seguras detrás de TLS).

## Versionado del panel

- Semver en el monorepo (`0.1.0` inicial).
- Fuente única de verdad compartida (`packages/shared` / `VERSION`).
- Visible en el footer de la UI y en un endpoint de health/versión de la API.

## Siguiente vertical slice

1. Auth (varios usuarios) + matriz de permisos básica.  
2. Una instancia Docker: create + start/stop.  
3. Footer con versión del panel.
