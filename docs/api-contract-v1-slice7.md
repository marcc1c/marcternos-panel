# API contract — Slice 7 delta

## Gamerules

### `GET /api/instances/:id/gamerules` — `instance.view`

Requiere instancia **running** (RCON). Devuelve lista conocida de gamerules con valor actual.

```json
{
  "rules": [{ "name": "keepInventory", "value": "false", "raw": "..." }],
  "skipped": [{ "name": "...", "error": "..." }],
  "source": "rcon"
}
```

### `PUT /api/instances/:id/gamerules/:name` — `instance.update`

Body: `{ "value": "true" | "false" | "number" }`

## Users

### `GET /api/users/:id` — `users.view`

### List/DTO

Cada usuario incluye `storedPermissions` (DB) además de `permissions` (efectivos = preset ∪ stored).

`POST`/`PATCH` ya aceptaban grants con `scopeType: "instance"` + `instanceId`; la UI de `/users` permite crearlos y editarlos.
