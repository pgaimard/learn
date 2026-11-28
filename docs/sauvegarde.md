# Sauvegarde

Chaque nuit à 3 h 15, le serveur exporte la base, archive les fichiers envoyés, et range les deux dans son dossier de sauvegarde. Les sauvegardes de plus de 30 jours sont supprimées. La même sauvegarde est prise juste avant une mise à jour demandée depuis l'écran Administration.

## Où vont les sauvegardes

| Réglage | Dossier | Protège contre |
|---|---|---|
| Rien dans `.env` (état actuel) | `/srv/learn/var/backups`, sur le disque de l'application | Une mauvaise manipulation, une mise à jour ratée |
| `BACKUP_DIR=/chemin` dans `.env` | Ce dossier, par exemple le point de montage d'un second disque | La panne du disque de l'application aussi |

Le cadrage demande un second disque. Tant qu'il n'est pas branché, les sauvegardes sont sur le même disque que les données : une panne de ce disque emporte les deux. D'ici là, l'export de l'écran Administration, téléchargé et gardé ailleurs, est la seule copie hors du serveur.

## Ce qui est sauvegardé

| Fichier dans le dossier | Contenu |
|---|---|
| `learn-<date>.dump` | Base complète (`pg_dump`, format personnalisé) |
| `learn-<date>-uploads.tar.gz` | Images des cours et des termes, fichiers des UE |

`<date>` est l'horodatage UTC de la sauvegarde, par exemple `2026-01-31T0315Z`. Les fichiers ne sont lisibles que par l'utilisateur `deploy`.

Le fichier `.env` du serveur n'est pas sauvegardé : il se régénère (voir « Serveur perdu » dans `docs/restauration.md`).

## Passer à un second disque

1. Monter le disque à un emplacement fixe (par exemple `/mnt/sauvegarde`, inscrit dans `/etc/fstab`), et y créer un dossier appartenant à `deploy` :

```bash
sudo install -d -o deploy -g deploy -m 700 /mnt/sauvegarde/learn
```

2. Ajouter à `/srv/learn/.env` :

```
BACKUP_DIR=/mnt/sauvegarde/learn
```

3. Y copier les sauvegardes déjà prises, si on veut les garder :

```bash
sudo -u deploy cp -p /srv/learn/var/backups/learn-* /mnt/sauvegarde/learn/
```

Si le dossier nommé par `BACKUP_DIR` est absent (disque débranché ou non monté), la sauvegarde échoue avec un message : elle n'écrit pas ailleurs à la place.

## Vérifier

```bash
sudo -u deploy /srv/learn/deploy/backup.sh
```

La commande doit se terminer par « Sauvegarde … rangée dans … », et la sauvegarde apparaître dans la liste :

```bash
sudo -u deploy /srv/learn/deploy/restore.sh
```

## Surveiller

| Besoin | Commande |
|---|---|
| Résultat des dernières nuits | `journalctl -t learn-backup --since "7 days ago"` |
| Sauvegardes présentes | `sudo -u deploy /srv/learn/deploy/restore.sh` |
| Lancer une sauvegarde maintenant | `sudo -u deploy /srv/learn/deploy/backup.sh` |
| Place occupée | `sudo du -sh /srv/learn/var/backups` |

Rien n'avertit d'une sauvegarde en échec : un coup d'œil au journal de temps en temps reste nécessaire.

## Limites

- Une sauvegarde par jour : ce qui a été saisi depuis la dernière nuit est perdu en cas d'incident.
- Chaque sauvegarde contient tous les fichiers envoyés : la place occupée vaut environ trente fois leur taille.
- Les sauvegardes ne sont pas chiffrées : elles reposent sur les droits du dossier et sur l'accès au serveur.
- Sans second disque, elles ne protègent pas d'une panne du disque.
