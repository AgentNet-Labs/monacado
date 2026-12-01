#!/bin/sh
# Start the local services and ensure the Production-equivalent migration user
# exists. Idempotent; never drops or resets anything.
set -e
cd "$(dirname "$0")"
docker compose -f compose.yml up -d
i=0
until [ "$(docker inspect -f '{{.State.Health.Status}}' monacado-local-mysql 2>/dev/null)" = healthy ]; do
  i=$((i + 1)); [ "$i" -gt 60 ] && { echo "mysql not healthy" >&2; exit 1; }; sleep 3
done
docker exec -i monacado-local-mysql mysql -uroot < migrate-user.sql
docker exec monacado-local-mysql mysql -uroot -N -e \
  "SELECT @@version, @@sql_require_primary_key; SHOW GRANTS FOR 'monacado_migrate'@'%';"
