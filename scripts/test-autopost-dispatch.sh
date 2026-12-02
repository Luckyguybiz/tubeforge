#!/usr/bin/env bash
# Run the real queue against an isolated PostgreSQL cluster on a private socket.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
scratch=$(mktemp -d /tmp/autopost-dispatch.XXXXXXXX)
scratch=$(cd "$scratch" && pwd -P)
unset PGHOSTADDR PGSERVICE
export PGHOST="$scratch/s" PGPORT=39685 PGUSER="$(id -un)"
mkdir -m 700 "$PGHOST"
cleanup() {
  if test -f "$scratch/db/postmaster.pid"; then
    pg_ctl -D "$scratch/db" -m fast -w stop >/dev/null || return 1
  fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT
initdb -D "$scratch/db" --no-locale --encoding=UTF8 --auth-local=trust --auth-host=reject >/dev/null
pg_ctl -D "$scratch/db" -l "$scratch/postgres.log" -o "-p $PGPORT -k $PGHOST -c listen_addresses='' -c shared_buffers=16MB" -w start >/dev/null
createdb autopost_dispatch_test
export AUTOPOST_DISPATCH_TEST_DIR="$scratch/db"
export DATABASE_URL="postgresql://$PGUSER@localhost:$PGPORT/autopost_dispatch_test?host=$PGHOST&connection_limit=5"
cp "$repo/prisma/schema.prisma" "$scratch/schema.prisma"
(cd "$scratch" && "$repo/node_modules/.bin/prisma" db push --schema schema.prisma --skip-generate >/dev/null)
cd "$repo"
node_modules/.bin/vitest run --maxWorkers=1 src/__tests__/autopost/dispatch-postgres.test.ts src/__tests__/autopost/eligibility-postgres.test.ts src/__tests__/autopost/youtube-multichannel-postgres.test.ts src/__tests__/autopost/editor-clip-postgres.test.ts src/__tests__/autopost/apple-login-postgres.test.ts src/__tests__/autopost/media-storage.test.ts src/__tests__/autopost/social-oauth.test.ts src/__tests__/autopost/privacy-request-postgres.test.ts src/__tests__/autopost/media-space.test.ts src/__tests__/autopost/media-usage-postgres.test.ts src/__tests__/autopost/android-test-invitation-postgres.test.ts src/__tests__/autopost/youtube-retention-postgres.test.ts src/__tests__/autopost/mastodon-postgres.test.ts src/__tests__/autopost/platform-compat-postgres.test.ts src/__tests__/autopost/pinterest-pin-postgres.test.ts src/__tests__/autopost/linkedin-post-postgres.test.ts src/__tests__/autopost/multipost-postgres.test.ts
