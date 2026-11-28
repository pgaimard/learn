#!/usr/bin/env bash
# Sauvegarde quotidienne : export de la base et archive des fichiers envoyés, rangés dans
# le dossier de sauvegarde du serveur, puis suppression des sauvegardes de plus de 30 jours.
# Lancé chaque nuit par cron (voir deploy/setup-server.sh) ; se lance aussi à la main.
set -euo pipefail

readonly RETENTION_DAYS=30

cd "$(dirname "$(readlink -f "$0")")/.."
# shellcheck source=deploy/backup-lib.sh
source deploy/backup-lib.sh

# Dossier de travail, supprimé à la sortie du script quoi qu'il arrive.
work=
trap '[[ -z $work ]] || rm -rf "$work"' EXIT

main() {
  local directory stamp
  directory=$(backup_directory)
  stamp=$(date -u +%Y-%m-%dT%H%MZ)
  work=$(mktemp -d)

  # shellcheck disable=SC2016 # les variables sont celles du conteneur, pas de ce script
  docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' \
    >"$work/learn-$stamp.dump"
  docker compose exec -T api tar -czf - -C /data uploads >"$work/learn-$stamp-uploads.tar.gz"

  # L'export se fait à part : un export interrompu ne laisse rien dans le dossier.
  chmod 600 "$work"/learn-*
  cp -p "$work"/learn-* "$directory/"
  # Rien n'est supprimé si la copie a échoué : le script s'est arrêté avant.
  find "$directory" -maxdepth 1 -type f -name 'learn-*' -mtime "+$RETENTION_DAYS" -delete
  echo "Sauvegarde $stamp rangée dans $directory."
}

main
