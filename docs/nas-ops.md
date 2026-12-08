# NAS ops — infrastructure checklist (3 containers + MC sidecars)

Deploy root: `/volume1/docker/marcternos`

| Service | Role | Notes |
|---------|------|--------|
| `marcternos-postgres` | Panel DB | Own volume; **never** `chown` to uid 1000 |
| `marcternos-api` | API + Docker socket | Creates/stops MC containers; mounts worlds as `/data` |
| `marcternos-web` | Next panel | Must use `API_INTERNAL_URL=http://api:3848` (compose DNS) |
| `marcternos-<id>` | Minecraft (itzg) | **Not** in compose; bind `HOST_DATA_ROOT/<id>:/data` as uid **1000** |

## Failure modes we have already hit

1. **Schema drift (backups 500 / Failed query)**  
   DB created with old `db:push`; migrate skips because `user` exists; table `backups` missing.  
   API boot now runs additive `CREATE TABLE IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS` after migrate.  
   Still keep `RUN_DB_PUSH=true` in compose.

2. **MC data mode `000` (`d---------`)**  
   itzg cannot write `eula.txt`. Fix with `scripts/nas-fix-instance-perms.sh` (skips `postgres/`).  
   **Never** `chown -R 1000:1000` on the whole `data/` tree if Postgres still lives under `data/postgres`.

3. **Missing MC image**  
   `No such image: itzg/minecraft-server:latest` → `sudo docker pull itzg/minecraft-server:latest`  
   API also pulls on start when missing.

4. **Git / unzip missing on NAS**  
   Deploy via GitHub zip + `docker run … alpine unzip`, always with `sudo` for Docker.

5. **Wrong API URL from web**  
   `API_INTERNAL_URL` must be `http://api:3848`, not the NAS LAN IP. Compose hardcodes this.

6. **Blind host chown on Postgres**  
   Postgres alpine uses its own uid. If you chowned `data/postgres` to 1000, DB may refuse to start. Repair:
   ```bash
   sudo docker compose stop postgres
   # postgres:16-alpine typically uses uid 70
   sudo chown -R 70:70 /volume1/docker/marcternos/data/postgres
   sudo docker compose start postgres
   ```

7. **Disk full / log fill**  
   Compose caps container logs at 10MB × 3. Still watch NAS free space before pulls/builds.

8. **Docker socket permissions**  
   API needs read/write on `/var/run/docker.sock`. Run compose as root/`sudo` on UGOS.

## One-shot: repair instance data permissions

```bash
# Single instance (replace <id>)
sudo chown -R 1000:1000 /volume1/docker/marcternos/data/<id>
sudo chmod -R u+rwX /volume1/docker/marcternos/data/<id>

# Or all instance dirs (skips postgres/)
sudo bash /volume1/docker/marcternos/scripts/nas-fix-instance-perms.sh
```

## One-shot: verify / repair panel schema

```bash
cd /volume1/docker/marcternos
sudo docker compose exec -T postgres \
  psql -U "${POSTGRES_USER:-marcternos}" -d "${POSTGRES_DB:-marcternos}" \
  -c '\dt'
# Expect: user, session, account, instances, backups, audit_logs, panel_settings, …

# If backups missing: rebuild api (boot DDL + RUN_DB_PUSH)
sudo docker compose up -d --build --force-recreate api
sudo docker compose logs --tail=80 api
# Look for: "Required panel tables present" or drizzle-kit push
```

## Sync new code + rebuild panel

```bash
cd /volume1/docker/marcternos
curl -fL -o /tmp/marcternos.zip https://github.com/marcc1c/marcternos-panel/archive/refs/heads/master.zip
sudo docker run --rm -v /tmp:/tmp alpine sh -c "apk add --no-cache unzip && unzip -o /tmp/marcternos.zip -d /tmp"
sudo cp -a /tmp/marcternos-panel-master/. ./
# Keep your .env — do not overwrite secrets from the zip blindly if you copy selectively

sudo docker compose up -d --build --force-recreate api web
sudo docker compose ps
curl -sS http://127.0.0.1:3847 | head -c 400
curl -sS http://127.0.0.1:3848/health
```

## Restart a Minecraft instance

From the panel: **Start** / **Restart**. Then:

```bash
docker logs --tail=80 marcternos-<id>
# Expect writable /data, not d---------
```

## Paths checklist

| Role | Path |
|------|------|
| Compose project | `/volume1/docker/marcternos` |
| Host worlds | `HOST_DATA_ROOT` → `/volume1/docker/marcternos/data` |
| Host Postgres | `HOST_POSTGRES_DATA` → default `…/data/postgres` (prefer sibling `…/postgres` for new installs) |
| Inside API | `DATA_ROOT` → `/data` |
| MC bind | `${HOST_DATA_ROOT}/<id>:/data` |
| itzg user | `UID=1000` `GID=1000` |

Do **not** point `HOST_DATA_ROOT` at a different tree than the API volume mount, or the panel will write files the MC container never sees.

## Recommended `.env` bits on NAS

```env
BASE_URL=http://192.168.1.90:3847
API_BASE_URL=http://192.168.1.90:3847
API_INTERNAL_URL=http://api:3848
NEXT_PUBLIC_API_URL=
RUN_DB_PUSH=true
HOST_DATA_ROOT=/volume1/docker/marcternos/data
HOST_POSTGRES_DATA=/volume1/docker/marcternos/data/postgres
```

For **new** installs, prefer:

```env
HOST_POSTGRES_DATA=/volume1/docker/marcternos/postgres
```

so world repairs never touch the database files.
