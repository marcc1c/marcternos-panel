# API delta — Slice 5 (files + settings)

## Files (`files.view` / `files.manage`)

Raíz: `DATA_ROOT/<instanceId>/`. Path relativo; anti path-traversal estricto.

| Método | Path | Permiso |
|--------|------|---------|
| GET | `/api/instances/:id/files?path=` | view — lista entradas |
| GET | `/api/instances/:id/files/content?path=` | view — texto (max ~1MB) |
| PUT | `/api/instances/:id/files/content` | manage — `{ path, content }` |
| GET | `/api/instances/:id/files/download?path=` | view — stream |
| POST | `/api/instances/:id/files/upload?path=` | manage — multipart `file` hacia dir relativo |
| POST | `/api/instances/:id/files/mkdir` | manage — `{ path }` |
| DELETE | `/api/instances/:id/files?path=` | manage — borra file/dir |

Lista:
```json
{ "path": "world", "entries": [{ "name", "type": "file"|"dir", "size", "mtime" }] }
```

## Settings (`settings.view` / `settings.manage`)

### `GET /api/settings`
```json
{
  "baseUrl": "http://…",
  "baseUrlReadOnly": true,
  "defaultMemory": "2G",
  "defaultMcPort": 25565,
  "mcImage": "itzg/minecraft-server:latest",
  "source": { "defaultMemory": "db"|"env", ... }
}
```
`baseUrl` solo lectura (viene de env/`BASE_URL`).

### `PUT /api/settings` — manage
Body: `{ "defaultMemory?", "defaultMcPort?", "mcImage?" }`  
Persistido en tabla `panel_settings`. No expone secretos.
