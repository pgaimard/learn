# Réglages communs à la sauvegarde et à la restauration. Fichier inclus, jamais lancé seul.

# Dossier des sauvegardes quand le .env n'en nomme pas : dans le dossier de l'application,
# donc sur le même disque qu'elle.
readonly DEFAULT_BACKUP_DIR=var/backups

fail() {
  echo "Erreur : $*" >&2
  exit 1
}

# Dossier où ranger les sauvegardes : BACKUP_DIR du .env du serveur (un chemin absolu, par
# exemple le point de montage d'un second disque), sinon le dossier par défaut. Un
# dossier nommé dans le .env doit exister : un disque non monté ne doit pas faire écrire
# la sauvegarde ailleurs sans le dire.
backup_directory() {
  local directory
  directory=$(sed -n 's/^BACKUP_DIR=//p' .env)
  if [[ -z $directory ]]; then
    mkdir -p "$DEFAULT_BACKUP_DIR"
    chmod 700 "$DEFAULT_BACKUP_DIR"
    echo "$PWD/$DEFAULT_BACKUP_DIR"
    return
  fi
  [[ $directory == /* ]] ||
    fail "BACKUP_DIR doit être un chemin absolu dans .env (voir docs/sauvegarde.md)."
  [[ -d $directory && -w $directory ]] ||
    fail "le dossier de sauvegarde $directory est absent ou protégé en écriture (disque non monté ?)."
  echo "$directory"
}
