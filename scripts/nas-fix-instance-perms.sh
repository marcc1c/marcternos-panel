#!/usr/bin/env bash
# Repair instance data dirs so itzg/minecraft-server (uid 1000) can write eula.txt.
# Usage (on NAS): sudo bash scripts/nas-fix-instance-perms.sh [DATA_ROOT]
# Default DATA_ROOT: /volume1/docker/marcternos/data

set -euo pipefail

DATA_ROOT="${1:-/volume1/docker/marcternos/data}"

if [[ ! -d "$DATA_ROOT" ]]; then
  echo "Data root not found: $DATA_ROOT" >&2
  exit 1
fi

echo "Fixing ownership/mode under $DATA_ROOT (skip postgres/ and other DB dirs)"
echo "WARNING: never chown -R 1000:1000 on the whole data tree if Postgres lives there."
shopt -s nullglob
for dir in "$DATA_ROOT"/*; do
  base="$(basename "$dir")"
  # Skip database / infra dirs that must NOT be owned by itzg uid 1000
  case "$base" in
    postgres|pgdata|db|redis)
      echo "  skip $dir"
      continue
      ;;
  esac
  if [[ ! -d "$dir" ]]; then
    continue
  fi
  echo "  $dir"
  chown -R 1000:1000 "$dir"
  chmod -R u+rwX "$dir"
  # Ensure the directory itself is at least 755 (never 000).
  chmod u+rwx,g+rx "$dir" || true
done

echo "Done. Restart affected Minecraft instances from the panel."
