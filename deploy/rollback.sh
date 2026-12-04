#!/usr/bin/env bash
set -euo pipefail

DIR="${TESSERY_DIR:-/opt/tessery}"
REPO="${TESSERY_REPO:-martian56/tessery}"
TRIES="${TESSERY_HEALTH_TRIES:-60}"

say() { printf '\033[1m%s\033[0m\n' "$*"; }
fail() { printf 'rollback.sh: %s\n' "$*" >&2; exit 1; }

yes=0
version=""
for arg in "$@"; do
  case "$arg" in
    -y|--yes) yes=1 ;;
    -h|--help)
      echo "Usage: rollback.sh [-y] [version]"
      echo "  no version  list the last ten published versions"
      echo "  version     roll back to it, for example: rollback.sh 0.3.0"
      echo "  -y          do not ask before rolling back"
      exit 0 ;;
    -*) fail "unknown option $arg" ;;
    *) [ -z "$version" ] || fail "give only one version"; version="$arg" ;;
  esac
done

cd "$DIR" || fail "no Tessery install in $DIR; set TESSERY_DIR"
[ -f .env ] || fail "$DIR/.env is missing"
docker compose version >/dev/null 2>&1 || fail "the Docker Compose plugin is missing"

current="$(sed -n 's/^TESSERY_IMAGE_TAG=//p' .env | tail -n 1)"
had_tag=0
if grep -q '^TESSERY_IMAGE_TAG=' .env; then had_tag=1; fi

if [ -z "$version" ]; then
  say "Last published versions"
  command -v curl >/dev/null || fail "curl is required"
  json="$(curl -fsS "https://api.github.com/repos/$REPO/releases?per_page=10")" \
    || fail "could not read the releases from GitHub; give a version yourself, for example: $0 0.3.0"
  tags="$(printf '%s' "$json" | grep -o '"tag_name"[[:space:]]*:[[:space:]]*"[^"]*"' | sed 's/.*"\([^"]*\)"$/\1/; s/^v//' || true)"
  [ -n "$tags" ] || fail "GitHub returned no releases"
  while read -r v; do
    if [ "$v" = "$current" ]; then echo "  $v   (installed now)"; else echo "  $v"; fi
  done <<< "$tags"
  if [ -z "$current" ] || [ "$current" = latest ]; then
    echo "  (TESSERY_IMAGE_TAG is ${current:-not set} in .env, so the installed version is usually the newest one above)"
  fi
  echo
  echo "Roll back with: $0 <version>"
  exit 0
fi

version="${version#v}"
pattern='^[0-9]+\.[0-9]+\.[0-9]+([-+.][0-9A-Za-z.-]+)?$'
[[ "$version" =~ $pattern ]] || fail "'$version' does not look like a version, for example 0.3.0"

if [ "$yes" != 1 ]; then
  [ -t 0 ] || fail "not a terminal, add -y to roll back without asking"
  read -r -p "Roll back from ${current:-the newest version} to $version? [y/N] " answer
  [[ "$answer" =~ ^[Yy] ]] || fail "cancelled, nothing was changed"
fi

revert_to=""
check_migrations() {
  local applied known
  applied="$(docker compose exec -T postgres psql -U tessery -d tessery -tAc 'SELECT COALESCE(max(version), 0) FROM _sqlx_migrations WHERE success' 2>/dev/null | tr -d '[:space:]')" || return 0
  if ! [[ "$applied" =~ ^[0-9]+$ ]]; then
    echo "Could not read the database migrations, so the migration check was skipped."
    return 0
  fi
  known="$(curl -fsS --max-time 10 "https://api.github.com/repos/$REPO/contents/apps/server/crates/tessery-db/migrations?ref=v$version" 2>/dev/null | grep -o '"name": *"[0-9]*_' | grep -o '[0-9]\+' | sort -n | tail -n 1)" || true
  if [ -z "$known" ]; then
    echo "Could not check which database migrations version $version knows (GitHub did not answer), so the check was skipped."
    return 0
  fi
  known=$((10#$known))
  if [ "$applied" -gt "$known" ]; then
    say "The database is newer than version $version"
    echo "The database has migration $applied, but version $version only knows migrations up to $known, so it would not start."
    echo "The installed version will undo migrations $((known + 1)) to $applied first. Whatever they added is dropped,"
    echo "with the data in it, so take a backup before you go on: sudo $DIR/backup.sh"
    if [ "$yes" != 1 ]; then
      read -r -p "Undo those migrations and roll back? [y/N] " answer
      [[ "$answer" =~ ^[Yy] ]] || fail "cancelled, nothing was changed"
    fi
    revert_to=$known
  fi
}
check_migrations

set_tag() {
  if grep -q '^TESSERY_IMAGE_TAG=' .env; then
    sed -i "s|^TESSERY_IMAGE_TAG=.*|TESSERY_IMAGE_TAG=$1|" .env
  else
    printf '\nTESSERY_IMAGE_TAG=%s\n' "$1" >> .env
  fi
}

restore_tag() {
  if [ "$had_tag" = 1 ]; then
    set_tag "$current"
  else
    sed -i '/^TESSERY_IMAGE_TAG=/d' .env
  fi
}

wait_healthy() {
  for _ in $(seq 1 "$TRIES"); do
    if docker compose exec -T server curl -fsS --max-time 5 http://127.0.0.1:8080/api/health >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  return 1
}

installed() { TESSERY_IMAGE_TAG="${current:-latest}" docker compose "$@"; }

go_back() {
  say "$1, putting the previous version back"
  restore_tag
  if docker compose up -d --no-deps server worker && wait_healthy; then
    fail "$1. The previous version (${current:-latest}) is running again; check: docker compose -f $DIR/compose.yml logs --tail 50 server"
  fi
  docker compose ps || true
  fail "$1, and the previous version (${current:-latest}) did not come back either; check: docker compose -f $DIR/compose.yml logs --tail 50 server"
}

start=$SECONDS
say "Pulling version $version"
set_tag "$version"
if ! docker compose pull server worker; then
  restore_tag
  fail "could not pull version $version; nothing was changed. Does that version exist?"
fi

if [ -n "$revert_to" ]; then
  if ! installed run --rm --no-deps --entrypoint grep server -q migrate-down /usr/local/bin/tessery-server; then
    restore_tag
    fail "the installed version can't undo database migrations, so nothing was changed. Restore a backup made before the update instead (see docs/self-hosting.md)."
  fi
  say "Undoing database migrations $((revert_to + 1)) and newer"
  docker compose stop server worker || go_back "Stopping the server and worker failed"
  installed run --rm --no-deps server migrate-down "$revert_to" || go_back "Undoing the migrations failed"
fi

say "Restarting server and worker (the database and the other services keep running)"
docker compose up -d --no-deps server worker || go_back "Version $version did not start"

say "Waiting for the server to answer /api/health"
wait_healthy || go_back "Version $version is not healthy"

say "Rolled back to $version in $((SECONDS - start)) seconds"
echo "This rollback does not show in Instance admin > Updates > History, because it did not go through the app."
echo "It replaced the app, not the data: database migrations only run forward, so read the release notes first,"
echo "and when in doubt restore a backup instead (see docs/self-hosting.md)."

compose_dir="$(sed -n 's/^TESSERY_COMPOSE_DIR=//p' .env | tail -n 1)"
if [ -n "$compose_dir" ]; then
  echo
  say "Warning: in-app updates are on"
  echo "If you turned on automatic updates, Tessery will install the newer version again in the next update window."
  if [ "$yes" != 1 ] && [ -t 0 ]; then
    read -r -p "Turn in-app updates off now? [y/N] " answer
    if [[ "$answer" =~ ^[Yy] ]]; then
      sed -i 's|^TESSERY_COMPOSE_DIR=.*|TESSERY_COMPOSE_DIR=|' .env
      docker compose up -d --no-deps server worker
      wait_healthy || fail "the server did not become healthy after turning updates off; check: docker compose -f $DIR/compose.yml logs --tail 50 server"
      echo "In-app updates are off. To turn them on again, set TESSERY_COMPOSE_DIR=$DIR in $DIR/.env and run: docker compose up -d"
    fi
  else
    echo "To turn them off, empty TESSERY_COMPOSE_DIR in $DIR/.env and run: docker compose up -d"
  fi
fi
