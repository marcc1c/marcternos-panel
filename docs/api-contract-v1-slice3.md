# API delta — Slice 3 (ops)

Extiende v1 + slice2. Todas las rutas requieren sesión + permiso indicado + scope de instancia.

## Consola

### `GET /api/instances/:id/logs?tail=200`
- Permiso: `console.read`
- Fuente: Docker logs del contenedor; fallback `DATA_ROOT/<id>/logs/latest.log`
- Response:
```json
{ "lines": ["...", "..."], "source": "docker" | "file" | "empty" }
```

### `POST /api/instances/:id/console`
- Permiso: `console.write`
- Body: `{ "command": "say hola" }` (sin `/` inicial; se normaliza)
- Ejecuta vía `docker exec … rcon-cli <command>` (itzg). Requiere instancia running.
- Response: `{ "ok": true, "output": "..." }`
- Errores: `409 CONFLICT` si offline; `503 DOCKER_UNAVAILABLE`

## Jugadores

### `GET /api/instances/:id/players`
- Permiso: `players.view`
```json
{
  "online": ["Steve"],
  "ops": ["Steve"],
  "whitelist": [],
  "banned": ["Alex"],
  "onlineSource": "rcon" | "unavailable"
}
```
- Online: parseo de `rcon-cli list` si running; si no, `online: []` + `onlineSource: "unavailable"`.
- ops/whitelist/banned: siempre desde JSON en disco (`ops.json`, `whitelist.json`, `banned-players.json`).

### Acciones — `players.manage`
| Método | Path | Body |
|--------|------|------|
| POST | `/api/instances/:id/players/op` | `{ "name": "Steve" }` |
| POST | `/api/instances/:id/players/deop` | `{ "name" }` |
| POST | `/api/instances/:id/players/whitelist/add` | `{ "name" }` |
| POST | `/api/instances/:id/players/whitelist/remove` | `{ "name" }` |
| POST | `/api/instances/:id/players/ban` | `{ "name", "reason?": "" }` |
| POST | `/api/instances/:id/players/pardon` | `{ "name" }` |

Si running → RCON; si stopped → mutación de JSON en disco cuando sea seguro (op/whitelist/ban files). Preferir RCON cuando online.

## server.properties

### `GET /api/instances/:id/properties` — `instance.view`
```json
{ "properties": { "motd": "...", "max-players": "20", "...": "..." } }
```

### `PUT /api/instances/:id/properties` — `instance.update`
Body: `{ "properties": { "motd": "Hola", "pvp": "true" } }`  
Merge keys enviadas sobre el archivo; escribe `server.properties`.  
Nota: muchos cambios requieren restart (UI lo avisa).

## Gamerules
Aparcadas en slice 3 (usar consola `gamerule …`). Ver open-questions.
