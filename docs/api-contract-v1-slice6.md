# API contract — Slice 6 delta

## Catalog

### `GET /api/catalog/versions?software=PAPER` — `instance.view`

Returns cached Minecraft versions for the software (itzg `TYPE`).

```json
{
  "software": "PAPER",
  "versions": ["LATEST", "1.21.4", "..."],
  "cachedAt": "ISO",
  "stale": false,
  "source": "papermc"
}
```

- Sources: Paper API, Purpur API, Fabric meta, Mojang manifest (Vanilla/Spigot/Forge/Quilt).
- Cache table `version_catalog_cache`, TTL 6h; stale cache or static fallback if remote fails.

## Instance config

### `PATCH /api/instances/:id` — `instance.update`

Body (all optional): `name`, `software`, `version`, `memory`, `mcPort`, `jvmArgs`.

Response includes `jvmArgs` and optional `pendingRestart: true` if the container is still running (apply via stop+start). Start always recreates the container so DB config (incl. `JVM_OPTS`) applies.

## Addons lite

### `GET /api/instances/:id/addons` — `files.view`

Lists files in `plugins/` (Paper/Purpur/Spigot) or `mods/` (Fabric/Forge/Quilt). Vanilla → empty + message.

### `POST /api/instances/:id/addons` — `files.manage` (multipart `file`)

### `DELETE /api/instances/:id/addons/:fileName` — `files.manage`

## Schema

- `instances.jvmArgs` (text, default `""`)
- `version_catalog_cache` (software PK, versionsJson, source, fetchedAt)

After pull: `pnpm --filter @marcternos/api db:push`

## Version

Panel **0.2.0** (MVP core: auth, instances, ops, backups, files, settings, catalog, config, addons).
