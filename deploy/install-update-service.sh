#!/usr/bin/env bash
# Installe le service qui exécute les demandes de mise à jour déposées par l'application
# (écran Administration) : le dossier d'échange et deux unités systemd. Appelé par
# setup-server.sh ; se relance sans risque.
#
# Usage : sudo ./deploy/install-update-service.sh
set -euo pipefail

readonly DEPLOY_USER=deploy
# Utilisateur « node » de l'image de l'API : c'est lui qui dépose les demandes.
readonly API_UID=1000
readonly UNIT_DIR=/etc/systemd/system

APP_DIR=$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)
readonly APP_DIR
readonly UPDATE_DIR=$APP_DIR/var/update

fail() {
  echo "Erreur : $*" >&2
  exit 1
}

# L'état est écrit par le service et seulement lu par l'application ; les demandes sont
# écrites par l'application, lues et effacées par le service.
create_exchange_directory() {
  install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" -m 755 "$APP_DIR/var" "$UPDATE_DIR"
  install -d -o "$API_UID" -g "$DEPLOY_USER" -m 2770 "$UPDATE_DIR/requests"
}

install_units() {
  cat >"$UNIT_DIR/learn-update.path" <<UNIT
[Unit]
Description=Demandes de mise à jour de learn

[Path]
PathExistsGlob=$UPDATE_DIR/requests/*
Unit=learn-update.service

[Install]
WantedBy=multi-user.target
UNIT
  cat >"$UNIT_DIR/learn-update.service" <<UNIT
[Unit]
Description=Exécution d'une demande de mise à jour de learn
After=docker.service network-online.target
Wants=network-online.target
# Une suite de demandes ne doit pas désactiver le service.
StartLimitIntervalSec=0

[Service]
Type=oneshot
User=$DEPLOY_USER
WorkingDirectory=$APP_DIR
ExecStart=$APP_DIR/deploy/update.sh
TimeoutStartSec=45min
UNIT
  systemctl daemon-reload
  systemctl enable --now learn-update.path
}

main() {
  [[ $EUID -eq 0 ]] || fail "à lancer avec sudo."
  id "$DEPLOY_USER" &>/dev/null || fail "l'utilisateur $DEPLOY_USER n'existe pas : lancez d'abord setup-server.sh."
  create_exchange_directory
  install_units
  echo "Service de mise à jour installé (journal : journalctl -u learn-update)."
}

main
