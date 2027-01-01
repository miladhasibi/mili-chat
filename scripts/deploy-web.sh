#!/bin/sh
set -eu

# Pin the running container so a concurrent full deploy cannot change the target.
app=$(docker compose ps --status running --quiet app)
if [ -z "$app" ]; then
  echo "The app container is not running. Run pnpm run deploy first." >&2
  exit 1
fi

stage=$(docker exec --user root "$app" mktemp -d /app/apps/server/.web-XXXXXXXX)
trap 'docker exec --user root "$app" rm -rf "$stage"' EXIT
docker cp apps/web/dist "$app:$stage/new"

# Only switch the served directory after the complete bundle has arrived.
docker exec -i --user root "$app" sh -eu -s -- "$stage" <<'SH'
cd /app/apps/server
test -s "$1/new/index.html"
test -s "$1/new/sw.js"
test -d "$1/new/assets"
chmod -R a+rX "$1/new"
mv public "$1-previous"
if ! mv "$1/new" public; then
  mv "$1-previous" public
  exit 1
fi
rm -rf "$1-previous"
SH
