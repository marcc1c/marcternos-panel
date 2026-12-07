# marcternos

Panel web self-hosted para gestionar servidores Minecraft en un NAS Linux (Docker).

Repo: [marcc1c/marcternos-panel](https://github.com/marcc1c/marcternos-panel)

## Stack

- **Web:** Next.js + TypeScript + Tailwind (+ shadcn/ui en siguientes slices)
- **API:** Fastify (TypeScript) + Better Auth + Drizzle
- **Shared:** permisos RBAC + `PANEL_VERSION`
- **Datos:** PostgreSQL (+ Redis opcional)
- **Instancias MC:** contenedor Docker por instancia (`itzg/minecraft-server`) vía socket Docker

## Puertos y paths (NAS)

| Qué | Valor |
|-----|--------|
| Panel | `3847` |
| API | `3848` |
| Deploy root | `/volume1/docker/marcternos` |
| Datos host | `/volume1/docker/marcternos/data` (`HOST_DATA_ROOT`) |
| Datos en API | `/data` (`DATA_ROOT`) |

## Arranque local (desarrollo)

```bash
cp .env.example .env
pnpm install
pnpm --filter @marcternos/shared build
pnpm dev
```

- Web: http://localhost:3847
- API: http://localhost:3848/health · http://localhost:3848/version

## Docker Compose (NAS)

```bash
cp .env.example .env
# Edita OWNER_EMAIL, OWNER_PASSWORD, AUTH_SECRET, POSTGRES_PASSWORD
docker compose up -d --build
```

Redis opcional: `docker compose --profile redis up -d`

## Documentación

- [Product brief](docs/product-brief.md)
- [Matriz RBAC](docs/rbac-matrix.md)
- [API contract v1](docs/api-contract-v1.md)
- [Open questions](docs/open-questions.md)

## Versión

**0.1.0** — `VERSION` + `@marcternos/shared` → footer UI + `GET /version`
