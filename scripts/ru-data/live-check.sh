#!/usr/bin/env bash
# Live check of the Russia-first scheme on the main server: a scratch copy of the main database from the latest night
# backup, the real ru_data, src/__tests__/autopost/ru-data.live.test.ts in both modes. The scratch copy is dropped at
# the end; the test removes its own rows from ru_data. Secrets are read from files and never printed.
# Usage (site root): bash scripts/ru-data/live-check.sh
set -euo pipefail
ENV_FILE="${TUBEFORGE_ENV:-/home/ubuntu/tubeforge-next/.env}"
PGPASS="$HOME/.ru-data/pgpass"
CERT="$HOME/.ru-data/server.crt"
SCRATCH=tubeforge_rudata_check
umask 077

main_url="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | head -1 | cut -d= -f2- | tr -d "\"'")"
[[ -n "$main_url" ]] || { echo "DATABASE_URL не найден"; exit 1; }
scratch_url="$(python3 -I -c 'import sys, urllib.parse as u
p = u.urlsplit(sys.argv[1]); print(u.urlunsplit(p._replace(path="/" + sys.argv[2], query="")))' "$main_url" "$SCRATCH")"
role="$(python3 -I -c 'import sys, urllib.parse as u; print(u.urlsplit(sys.argv[1]).username)' "$main_url")"
ru_pass="$(cut -d: -f5- "$PGPASS")"
ru_host="$(cut -d: -f1 "$PGPASS")"
ru_url="postgresql://ru_writer:${ru_pass}@${ru_host}:5432/ru_data?sslmode=require&sslcert=${CERT}&sslaccept=strict&connect_timeout=5&socket_timeout=10&pool_timeout=5&connection_limit=3"
down_url="postgresql://ru_writer:wrong@127.0.0.1:1/ru_data?connect_timeout=2"

cleanup() { sudo -n -u postgres dropdb --if-exists "$SCRATCH" >/dev/null 2>&1 || true; }
trap cleanup EXIT

latest="$(ls -1t /home/ubuntu/backups/tubeforge_*.sql.gz | head -1)"
echo "Копия: $(basename "$latest")"
cleanup
sudo -n -u postgres createdb -O "$role" "$SCRATCH"
gunzip -c "$latest" | psql -q "$scratch_url" >/dev/null 2>"/tmp/ru-live-restore.err" || true
errors="$(grep -c ERROR /tmp/ru-live-restore.err || true)"
rm -f /tmp/ru-live-restore.err
[[ "$errors" == "0" ]] || { echo "Копия развернулась с ошибками: $errors"; exit 1; }

echo "== ru_data работает"
DATABASE_URL="$scratch_url" RU_DATA_URL="$ru_url" RU_DATA_LIVE=1 npx vitest run src/__tests__/autopost/ru-data.live.test.ts 2>&1 | grep -v -E "postgresql://" | tail -40
echo "== ru_data не отвечает"
DATABASE_URL="$scratch_url" RU_DATA_URL="$down_url" RU_DATA_LIVE=down npx vitest run src/__tests__/autopost/ru-data.live.test.ts 2>&1 | grep -v -E "postgresql://" | tail -40
