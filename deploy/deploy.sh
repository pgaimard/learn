#!/usr/bin/env bash
# Met en production une version étiquetée : récupération du tag, construction des
# images, migrations, redémarrage, puis vérification que l'application répond.
#
# Usage, sur le serveur : ./deploy/deploy.sh v1.2.3
set -euo pipefail

readonly LOCK_FILE=/run/lock/learn-deploy.lock
readonly PROGRESS_DIR=var/update
readonly HEALTH_CHECK="fetch('http://localhost:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"

fail() {
  echo "Erreur : $*" >&2
  exit 1
}

# Dit où en est le déploiement à l'écran Administration, qui suit une mise à jour demandée
# par lui (voir deploy/update.sh). Sans dossier d'échange, rien n'est écrit.
progress() {
  local temporary
  [[ -d $PROGRESS_DIR ]] || return 0
  temporary=$(mktemp "$PROGRESS_DIR/.progress.XXXXXX")
  echo "$1" >"$temporary"
  chmod 644 "$temporary"
  mv "$temporary" "$PROGRESS_DIR/progress"
}

# Rien d'autre qu'un numéro de version n'est accepté.
read_tag() {
  local tag=${1:-}
  [[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "tag attendu au format v1.2.3."
  echo "$tag"
}

# Le script se relance après la récupération du tag : c'est la version étiquetée qui déploie.
checkout_release() {
  local tag=$1
  if [[ ${LEARN_RELEASE:-} == "$tag" ]]; then
    return
  fi
  progress fetch
  git fetch --quiet --tags --force origin
  git checkout --quiet --detach "refs/tags/$tag"
  LEARN_RELEASE=$tag exec "$0" "$tag"
}

wait_until_healthy() {
  for _ in {1..30}; do
    if docker compose exec -T api node -e "$HEALTH_CHECK" 2>/dev/null; then
      return
    fi
    sleep 2
  done
  docker compose ps
  fail "l'application ne répond pas après le redémarrage (voir : docker compose logs api)."
}

main() {
  local tag
  tag=$(read_tag "$@")
  cd "$(dirname "$(readlink -f "$0")")/.."

  exec 9>"$LOCK_FILE"
  flock -n 9 || fail "un déploiement est déjà en cours."

  checkout_release "$tag"
  progress build
  docker compose build
  progress migrate
  docker compose run --rm -T api npm run migration:run
  progress restart
  docker compose up -d --remove-orphans
  progress health
  wait_until_healthy
  docker image prune -f >/dev/null
  echo "Version $tag en production."
}

main "$@"
