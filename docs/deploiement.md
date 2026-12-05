# Déploiement

L'application tourne sur un serveur Ubuntu, dans Docker Compose, avec les mêmes images qu'en local. Le reverse proxy (Caddy) obtient et renouvelle seul le certificat HTTPS.

Dans ce document, `learn.example.org` remplace le vrai nom de domaine, qui n'est écrit que dans le fichier `.env` du serveur.

## Ce qui est installé sur le serveur

| Élément | Rôle |
|---|---|
| `/srv/learn` | Copie du dépôt, placée sur le tag en production |
| `/srv/learn/.env` | Nom de domaine et secrets, générés sur place, lisibles par `deploy` seul |
| Utilisateur `deploy` | Propriétaire du dépôt, lance Docker. Sans mot de passe |
| Pare-feu `ufw` | Ports 22, 80 et 443 uniquement |
| Tâche `cron` | Sauvegarde quotidienne (voir `sauvegarde.md`) |
| Unités `learn-update.path` et `learn-update.service` | Exécutent les demandes de mise à jour de l'écran Administration |
| `/srv/learn/var/update` | Dossier d'échange entre l'application et ce service |
| SSH | Connexion par clé uniquement |
| Volumes Docker | Base (`learn_db_data`), fichiers envoyés (`learn_uploads`), certificats (`learn_proxy_data`) |

## Première installation

Prérequis : un serveur Ubuntu 26.04 vierge, installé avec votre clé SSH publique, et un enregistrement DNS de type A du nom de domaine vers l'adresse du serveur.

### 1. Préparer le serveur

En SSH sur le serveur, avec le compte d'administration :

```bash
sudo apt-get update && sudo apt-get install -y git
```

```bash
sudo git clone https://github.com/pgaimard/learn.git /srv/learn
```

```bash
sudo /srv/learn/deploy/setup-server.sh learn.example.org
```

Le script installe Docker, ferme le pare-feu, crée l'utilisateur `deploy`, génère le fichier `.env`, planifie la sauvegarde quotidienne et coupe la connexion SSH par mot de passe. Il peut être relancé sans risque : il ne refait que ce qui manque, et ne touche jamais à un `.env` existant.

S'il affiche « aucune clé SSH », la connexion par mot de passe est restée ouverte : ajoutez votre clé publique au compte d'administration, puis relancez-le.

Avant de fermer la session, ouvrez-en une seconde pour vérifier que la connexion par clé fonctionne.

### 2. Mettre en production

```bash
sudo -u deploy /srv/learn/deploy/deploy.sh v0.8.0
```

Le script récupère le tag, construit les images, applique les migrations, redémarre l'application et vérifie qu'elle répond. La première construction prend plusieurs minutes.

### 3. Créer le compte

Une seule fois ; la commande demande l'identifiant et le mot de passe :

```bash
cd /srv/learn && sudo -u deploy docker compose exec api npm run user:create
```

L'application répond alors sur `https://learn.example.org`. Le certificat est demandé au premier accès : la toute première page peut mettre quelques secondes.

## Mettre à jour

Chaque version est un tag `v1.2.3` posé sur `main`. Le pipeline (`.github/workflows/ci.yml`) vérifie chaque PR mais ne déploie rien : la mise en production se lance à la main sur le serveur, avec la même commande que la première fois :

```bash
sudo -u deploy /srv/learn/deploy/deploy.sh v1.2.3
```

### Depuis l'écran Administration

L'écran Administration peut demander la mise à jour à la place de cette commande. L'application ne déploie rien elle-même : elle dépose une demande dans `var/update/requests`, et un service du serveur l'exécute (`deploy/update.sh`, lancé par systemd sous l'utilisateur `deploy`).

Installation, une seule fois (déjà faite par `setup-server.sh` sur un serveur neuf) :

```bash
sudo /srv/learn/deploy/install-update-service.sh
```

Ce que fait le service :

- **Vérifier** : il lit les tags du dépôt et écrit dans `var/update/status.json` la version en service et la dernière version publiée.
- **Mettre à jour** : il refuse toute version qui n'est pas un tag `v1.2.3` rattaché à `main` et plus récent que la version en service. Sinon il lance `backup.sh`, puis `deploy.sh <tag>`. Si la sauvegarde échoue, la mise à jour n'est pas lancée.

Le dossier `var/update` est monté dans le conteneur de l'API. L'application écrit dans `requests/` et ne fait que lire `status.json`, `progress` et `last.log` (sortie de la dernière exécution). Le conteneur n'a accès ni à Docker ni au dépôt.

Côté API (`api/src/updates`), trois routes sous la session : `GET /api/updates` (état), `POST /api/updates/check` (demande de vérification) et `POST /api/updates` (demande de mise à jour vers la dernière version publiée, mot de passe redemandé). Une demande est refusée tant qu'une autre attend ou qu'une mise à jour est en cours.

L'écran montre la mise à jour étape par étape : demande, sauvegarde, puis les étapes du déploiement (récupération de la version, construction des images, migrations, redémarrage, vérification). Ces dernières viennent de `deploy.sh`, qui écrit le nom de l'étape en cours dans `var/update/progress` ; lancé à la main sur un serveur sans ce dossier, il n'écrit rien.

Si une mise à jour échoue, l'écran marque l'étape en cause et affiche la fin de `last.log`. Rien n'est réparé automatiquement : selon l'étape, relancer `deploy.sh` à la main, ou restaurer la sauvegarde prise juste avant (`docs/restauration.md`).

## Revenir à la version précédente

Redéployer l'ancien tag remet l'ancien code, mais n'annule pas les migrations déjà appliquées. Si la version à retirer a modifié le schéma, annulez d'abord ses migrations, une par une, tant qu'elle est encore en place :

```bash
cd /srv/learn && sudo -u deploy docker compose exec api npm run migration:revert
```

## Diagnostic

Toutes les commandes se lancent dans `/srv/learn`, précédées de `sudo -u deploy`.

| Besoin | Commande |
|---|---|
| État des conteneurs | `docker compose ps` |
| Journaux de l'API | `docker compose logs --tail 100 api` |
| Journaux du proxy (certificat) | `docker compose logs --tail 100 proxy` |
| Version en place | `git describe --tags` |
| Service de mise à jour | `systemctl status learn-update.path`, puis `journalctl -u learn-update` |
| Dernière demande de mise à jour | `cat var/update/status.json var/update/last.log` |

Si le certificat n'arrive pas : vérifier que le nom de domaine pointe bien vers le serveur et que les ports 80 et 443 sont ouverts chez l'hébergeur.
