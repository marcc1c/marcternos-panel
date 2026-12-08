# API delta — Slice 4 (backups + audit)

## Backups (`backups.view` / `backups.manage`)

Archivos: `DATA_ROOT/<instanceId>/backups/<backupId>.zip`  
Metadata en tabla `backups`.

### `GET /api/instances/:id/backups` — view
```json
{ "backups": [{ "id", "fileName", "sizeBytes", "createdAt", "createdByEmail", "note" }] }
```

### `POST /api/instances/:id/backups` — manage
Body opcional: `{ "note": "antes del update" }`  
Crea zip (excluye carpeta `backups/`). Preferible instancia stopped; si running, intenta igual (best-effort).

### `GET /api/instances/:id/backups/:backupId/download` — view
Stream `application/zip`.

### `POST /api/instances/:id/backups/:backupId/restore` — manage
Para contenedor si running, restaura zip sobre el data dir (preserva `backups/`), actualiza estado.

### `DELETE /api/instances/:id/backups/:backupId` — manage
Borra zip + fila.

## Audit (`settings.view`)

### `GET /api/audit?limit=100`
```json
{
  "entries": [
    {
      "id",
      "userId",
      "userEmail",
      "action",
      "instanceId",
      "meta",
      "createdAt"
    }
  ]
}
```

Acciones registradas (MVP): `auth.login_failed`, `instance.create|start|stop|delete`, `backup.create|restore|delete`.

## Gamerules
Skip en slice 4 (usar consola).
