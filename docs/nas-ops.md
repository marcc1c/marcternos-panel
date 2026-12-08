# NAS ops (UGREEN / Synology-style Docker)

Deploy root: `/volume1/docker/marcternos`  
Instance worlds: `/volume1/docker/marcternos/data/<instanceId>`  
API sees the same tree as `DATA_ROOT=/data` via compose bind mount.  
Minecraft containers bind **host** path `HOST_DATA_ROOT/<id>` → `/data` and run as **uid/gid 1000** (`itzg/minecraft-server`).

## One-shot: repair instance data permissions

If MC logs show `Unable to write eula to /data` or `d---------` (mode `000`):

```bash
# Single instance (replace <id>)
sudo chown -R 1000:1000 /volume1/docker/marcternos/data/<id>
sudo chmod -R u+rwX /volume1/docker/marcternos/data/<id>

# Or all instance dirs (skips postgres/)
sudo bash /volume1/docker/marcternos/scripts/nas-fix-instance-perms.sh
```

Then restart the instance from the panel (or `docker start marcternos-<id>` after recreate).

## Sync new code + rebuild panel

```bash
cd /volume1/docker/marcternos
# Prefer zip from GitHub master, or git pull if you clone
# curl -L https://github.com/marcc1c/marcternos-panel/archive/refs/heads/master.zip -o /tmp/panel.zip
# unzip -o /tmp/panel.zip -d /tmp && rsync -a --delete /tmp/marcternos-panel-master/ ./

docker compose up -d --build api web
docker compose logs --tail=80 api
```

## Restart a Minecraft instance

From the panel: **Start** / **Restart** on `/servers/<id>` (API recreates the container).

CLI:

```bash
# After panel Start, or force remove + Start from UI
docker logs --tail=80 marcternos-<id>
# Expect writable /data, not d---------
```

## Paths checklist

| Role | Path |
|------|------|
| Compose project | `/volume1/docker/marcternos` |
| Host worlds | `HOST_DATA_ROOT` → `/volume1/docker/marcternos/data` |
| Inside API | `DATA_ROOT` → `/data` |
| MC bind | `${HOST_DATA_ROOT}/<id>:/data` |
| itzg user | `UID=1000` `GID=1000` |

Do **not** point `HOST_DATA_ROOT` at a different tree than the API volume mount, or the panel will write files the MC container never sees.
