# Changelog

## 0.2.0 — MVP core cerrado

Panel self-hosted para Minecraft en NAS (Docker). Cierra el núcleo usable en casa.

### Slices

- **1** — Monorepo, auth (Better Auth), RBAC presets, instancias Docker (itzg), footer versión.
- **2** — Proxy same-origin `/api`, cookies, DELETE+wipe UI, labels de software.
- **3** — Consola/logs, jugadores (op/whitelist/ban), `server.properties`.
- **4** — Backups zip + restore, audit log.
- **5** — Explorador de archivos (anti path-traversal), ajustes globales panel.
- **6** — Catálogo de versiones cacheado, config por instancia (JVM/memoria/puerto), addons plugins/mods, bump **0.2.0**.
- **7** — Gamerules UI (RCON), grants scoped por instancia en UI usuarios, este changelog.

### Destacado

- Login + permisos granulares (global e instance-scoped).
- CRUD instancias, start/stop con recreate de contenedor.
- Ops domésticas: consola, jugadores, properties, gamerules, archivos, addons, backups.
- Settings no secretos en DB; secretos solo `.env`.

## 0.1.0 — Bootstrap

Auth, instancias mínimas, footer `PANEL_VERSION`, contrato API inicial.
