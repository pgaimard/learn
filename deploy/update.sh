#!/usr/bin/env bash
# Exécute la demande déposée par l'application dans var/update/requests : vérifier s'il
# existe une version plus récente, ou l'installer. Lancé par systemd dès qu'une demande
# arrive (voir deploy/install-update-service.sh), sous l'utilisateur de déploiement.
#
# L'application n'est pas crue sur parole : seule une version publiée (tag v1.2.3 rattaché
# à main) et plus récente que celle en service est installée, après une sauvegarde.
set -euo pipefail

readonly TAG_FORMAT='^v[0-9]+\.[0-9]+\.[0-9]+$'
readonly UPDATE_DIR=var/update
readonly REQUESTS=$UPDATE_DIR/requests
readonly STATUS=$UPDATE_DIR/status.json
readonly LOG=$UPDATE_DIR/last.log
# Étape du déploiement, écrite par deploy.sh au fil de son exécution.
readonly PROGRESS=$UPDATE_DIR/progress

# Vrai pour un fichier ordinaire : un lien déposé par l'application n'est jamais suivi.
is_plain_file() {
  [[ -f $1 && ! -L $1 ]]
}

# Demande en attente : « update <tag> », « check », ou rien. Les demandes sont effacées
# dès leur lecture, pour que systemd ne relance pas le service en boucle.
read_request() {
  local request=
  if is_plain_file "$REQUESTS/update"; then
    request="update $(head -c 32 "$REQUESTS/update" | tr -d '[:space:]')"
  elif is_plain_file "$REQUESTS/check"; then
    request=check
  fi
  find "$REQUESTS" -mindepth 1 -delete
  echo "$request"
}

# Version en service : le tag sur lequel le dépôt est positionné, ou rien.
current_version() {
  local tag
  tag=$(git describe --tags --exact-match HEAD 2>/dev/null || true)
  [[ $tag =~ $TAG_FORMAT ]] && echo "$tag" || true
}

# Dernière version publiée : le plus grand tag v1.2.3 rattaché à main.
latest_version() {
  git tag --list 'v*' --merged origin/main --sort=-v:refname |
    { grep -E "$TAG_FORMAT" || true; } | awk 'NR == 1'
}

# Vrai si la première version est strictement plus récente que la seconde.
is_newer() {
  [[ $1 != "$2" && $(printf '%s\n%s\n' "$1" "$2" | sort -V | tail -n 1) == "$1" ]]
}

# Écrit l'état lu par l'application. Toutes les valeurs viennent de ce script : un état
# parmi quelques mots, des versions déjà vérifiées.
write_status() {
  local state=$1 step=$2 target=${3:-} temporary
  temporary=$(mktemp "$UPDATE_DIR/.status.XXXXXX")
  printf '{"state":"%s","step":"%s","current":"%s","latest":"%s","target":"%s","at":"%s"}\n' \
    "$state" "$step" "$(current_version)" "$(latest_version)" "$target" \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >"$temporary"
  chmod 644 "$temporary"
  mv "$temporary" "$STATUS"
}

start_log() {
  : >"$LOG"
  chmod 644 "$LOG"
}

fetch_versions() {
  git fetch --quiet --tags --force origin main
}

check() {
  start_log
  if ! fetch_versions >>"$LOG" 2>&1; then
    echo "Impossible de joindre le dépôt pour lire les versions publiées." >>"$LOG"
    write_status failed check
    return
  fi
  write_status checked check
}

# Raison de refuser cette version, ou rien si elle peut être installée.
refusal_of() {
  local tag=$1 current
  current=$(current_version)
  if [[ ! $tag =~ $TAG_FORMAT ]]; then
    echo "La demande ne désigne pas une version au format v1.2.3."
  elif ! git rev-parse --quiet --verify "refs/tags/$tag" >/dev/null; then
    echo "La version $tag n'est pas publiée."
  elif ! git merge-base --is-ancestor "refs/tags/$tag" origin/main; then
    echo "La version $tag n'est pas rattachée à main."
  elif [[ -z $current ]]; then
    echo "La version en service est inconnue : mettez à jour à la main avec deploy.sh."
  elif ! is_newer "$tag" "$current"; then
    echo "La version $tag n'est pas plus récente que la version en service ($current)."
  fi
}

update() {
  local tag=$1 refusal
  start_log
  if ! fetch_versions >>"$LOG" 2>&1; then
    echo "Impossible de joindre le dépôt pour lire les versions publiées." >>"$LOG"
    write_status failed check
    return
  fi
  refusal=$(refusal_of "$tag")
  if [[ -n $refusal ]]; then
    echo "$refusal" >>"$LOG"
    write_status failed refused
    return
  fi
  rm -f "$PROGRESS"
  write_status running backup "$tag"
  if ! ./deploy/backup.sh >>"$LOG" 2>&1; then
    echo "La sauvegarde a échoué : la mise à jour n'a pas été lancée." >>"$LOG"
    write_status failed backup "$tag"
    return
  fi
  write_status running deploy "$tag"
  if ! ./deploy/deploy.sh "$tag" >>"$LOG" 2>&1; then
    write_status failed deploy "$tag"
    return
  fi
  write_status succeeded deploy "$tag"
}

main() {
  local request
  cd "$(dirname "$(readlink -f "$0")")/.."
  request=$(read_request)
  case $request in
    check) check ;;
    update\ *) update "${request#update }" ;;
    update) update "" ;;
    *) ;;
  esac
}

# Le déploiement remplace ce fichier en cours d'exécution : tout est lu avant de commencer,
# et rien n'est lu après.
main "$@"
exit
