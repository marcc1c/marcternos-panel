# marcternos API contract v1

Base URL (dev/NAS): `http://<host>:3848`  
Web panel: `http://<host>:3847`  
Cookies: sesión HTTP-only (`marcternos_session` / Better Auth cookie).  
CORS: origins = `BASE_URL`. Credentials: `include`.  
Auth header: cookie de sesión (no Bearer en MVP).

## Errors

```json
{
  "error": {
    "code": "UNAUTHORIZED" | "FORBIDDEN" | "NOT_FOUND" | "VALIDATION" | "CONFLICT" | "DOCKER_UNAVAILABLE" | "INTERNAL",
    "message": "human readable"
  }
}
```

| HTTP | code |
|------|------|
| 400 | VALIDATION |
| 401 | UNAUTHORIZED |
| 403 | FORBIDDEN |
| 404 | NOT_FOUND |
| 409 | CONFLICT |
| 503 | DOCKER_UNAVAILABLE |
| 500 | INTERNAL |

## Public

### `GET /health`
```json
{ "ok": true, "service": "marcternos-api" }
```

### `GET /version`
```json
{ "name": "marcternos", "version": "0.1.0" }
```
`version` = `PANEL_VERSION` from `@marcternos/shared`.

## Auth (Better Auth + email/password)

Mount Better Auth under `/api/auth/*` (standard Better Auth paths).

Additional convenience (if not covered by Better Auth client):

### `GET /api/me`
Requires session.

```json
{
  "user": {
    "id": "usr_...",
    "email": "owner@example.com",
    "name": "Owner",
    "rolePreset": "owner" | "admin" | "operator" | "viewer" | "friend" | null
  },
  "permissions": ["instance.view", "instance.start", "..."]
}
```

`permissions` = effective grants (preset ∪ custom), global scope for MVP list (instance-scoped grants also returned if present as `"permission@instanceId"` optional; prefer structured form below if implemented):

Preferred:

```json
{
  "permissions": [
    { "permission": "instance.start", "scopeType": "global", "instanceId": null },
    { "permission": "instance.stop", "scopeType": "instance", "instanceId": "inst_..." }
  ]
}
```

Logout: Better Auth `POST /api/auth/sign-out`.  
Login: Better Auth `POST /api/auth/sign-in/email` `{ email, password }`.  
Seed Owner: on API boot, if no users, create `OWNER_EMAIL` / `OWNER_PASSWORD` with preset `owner` + all permissions.

## Users (requires `users.view` / `users.manage`)

### `GET /api/users` — `users.view`
```json
{
  "users": [
    {
      "id": "usr_...",
      "email": "...",
      "name": "...",
      "rolePreset": "friend",
      "permissions": [
        { "permission": "instance.view", "scopeType": "global", "instanceId": null },
        { "permission": "instance.start", "scopeType": "global", "instanceId": null }
      ],
      "createdAt": "ISO-8601"
    }
  ]
}
```

### `POST /api/users` — `users.manage`
Body:
```json
{
  "email": "friend@example.com",
  "password": "min-8-chars",
  "name": "Amigo",
  "rolePreset": "friend",
  "permissions": [
    { "permission": "instance.start", "scopeType": "global", "instanceId": null }
  ]
}
```
If `rolePreset` set, apply preset permissions then **replace/merge** with explicit `permissions` (explicit wins: final set = explicit if provided, else preset).

### `PATCH /api/users/:id` — `users.manage`
Body (all optional): `{ "name", "rolePreset", "permissions", "password" }`  
Same merge rules for permissions.

### `DELETE /api/users/:id` — `users.manage`
Cannot delete self / last owner.

## Instances

Permission checks are granular. Instance-scoped grants apply when `instanceId` matches.

### `GET /api/instances` — `instance.view`
```json
{
  "instances": [
    {
      "id": "inst_...",
      "name": "Survival",
      "software": "VANILLA",
      "version": "1.21.4",
      "mcPort": 25565,
      "memory": "2G",
      "status": "running" | "stopped" | "starting" | "stopping" | "error" | "unknown",
      "containerId": "abc123" | null,
      "createdAt": "ISO-8601",
      "updatedAt": "ISO-8601"
    }
  ]
}
```

### `POST /api/instances` — `instance.create`
Body:
```json
{
  "name": "Survival",
  "software": "VANILLA" | "PAPER" | "PURPUR" | "FABRIC" | "FORGE" | "QUILT" | "SPIGOT",
  "version": "LATEST" | "1.21.4",
  "memory": "2G",
  "mcPort": 25565
}
```
Creates DB row + `DATA_ROOT/<id>/` directory. Does **not** auto-start unless `"start": true` (optional).

Response: `201` + instance object.

### `GET /api/instances/:id` — `instance.view`
Single instance (+ optional `dockerError` string).

### `POST /api/instances/:id/start` — `instance.start`
Starts/creates Docker container `marcternos-<id>` using image `MC_IMAGE` (itzg/minecraft-server), env:
- `EULA=TRUE`
- `TYPE` from software
- `VERSION`
- `MEMORY`
Mount: `DATA_ROOT/<id>` → `/data`  
Publish: `mcPort:25565`  
CPU/memory limits from env defaults / instance fields.

Response: updated instance.

### `POST /api/instances/:id/stop` — `instance.stop`
Stops container (graceful). Response: updated instance.

### `DELETE /api/instances/:id?wipe=true|false` — `instance.delete`
Stop + remove container `marcternos-<id>`; borra fila DB.  
`wipe=true` elimina `DATA_ROOT/<id>`; `wipe=false` (default) conserva datos.  
Respuesta: `204`. Si Docker no está disponible se ignora el contenedor y se sigue con DB (+ wipe FS si aplica).  
Ver también `docs/api-contract-v1-slice2.md` (proxy same-origin).

## RBAC enforcement

Every protected route calls `requirePermission(user, permission, instanceId?)`.  
403 if missing. UI must hide buttons but API is source of truth.

Permission strings: see `@marcternos/shared` `PERMISSIONS`.

## Env (relevant)

```
PANEL_PORT=3847
API_PORT=3848
BASE_URL=http://localhost:3847
DATABASE_URL=...
AUTH_SECRET=...
OWNER_EMAIL=...
OWNER_PASSWORD=...
HOST_DATA_ROOT=/volume1/docker/marcternos/data
DATA_ROOT=/data
DOCKER_SOCKET=/var/run/docker.sock
MC_IMAGE=itzg/minecraft-server:latest
```

## File ownership (parallel workers)

| Area | Owner |
|------|--------|
| `apps/api/**`, `packages/shared/**`, `docker-compose.yml`, `.env.example`, `docs/api-contract-v1.md` (read), drizzle | **lead-programmer** |
| `apps/web/**` only | **ui-programmer** |
| git commit / push / root `pnpm install` | **orchestrator only** |
