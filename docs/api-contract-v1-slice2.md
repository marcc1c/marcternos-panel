# API delta — Slice 2

Extiende `docs/api-contract-v1.md`.

## Auth / same-origin proxy

- El panel (`:3847`) hace proxy de `/api/*` y `/health` / `/version` hacia la API interna.
- El navegador usa URLs relativas (mismo origen) → cookies SameSite=lax sin cross-port.
- `NEXT_PUBLIC_API_URL` vacío o ausente = same-origin.
- `API_INTERNAL_URL` (solo server Next / compose): `http://api:3848` o `http://localhost:3848`.
- Better Auth `baseURL` = URL pública del panel (`BASE_URL`), porque el browser habla con `:3847/api/auth`.
- `trustedOrigins` incluye `BASE_URL`.

## DELETE instance

### `DELETE /api/instances/:id?wipe=true|false`
- Permiso: `instance.delete` (scope instancia o global).
- Siempre: stop + remove contenedor `marcternos-<id>` (si existe).
- Siempre: borra fila DB.
- `wipe=true`: elimina `DATA_ROOT/<id>` del disco.
- `wipe=false` (default): conserva datos en disco.
- Respuesta: `204` sin body.
- Errores: `404` NOT_FOUND, `403` FORBIDDEN, `503` DOCKER_UNAVAILABLE solo si falla operación Docker necesaria y no se puede completar el borrado de contenedor (si no hay Docker, aún se puede borrar metadata DB + wipe FS).

## Softwares create form

Valores `software` aceptados (mayúsculas):  
`VANILLA` | `PAPER` | `PURPUR` | `FABRIC` | `FORGE` | `QUILT` | `SPIGOT`  
Mapeo itzg `TYPE` equivalente. `version`: `LATEST` o semver MC.
