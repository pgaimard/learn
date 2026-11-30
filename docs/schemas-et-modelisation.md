# Schémas et module Modélisation — cahier des fonctionnalités

Document de cadrage pour Claude Code. Il décrit **ce que l'app doit permettre**, pas la façon de le réaliser : le choix des technologies, des bibliothèques, du format de stockage et de l'architecture t'appartient, dans le respect des conventions du dépôt (CLAUDE.md).

Avant de coder, propose un plan de réalisation par lot et fais-le valider.

## 1. Objectifs

1. **Dessiner des schémas dans learn**, directement dans un cours, au lieu d'importer des images.
2. **Modéliser une application** dans un nouveau module : notes, documents, dictionnaire de données, modèles Merise, diagrammes UML.

Les deux besoins reposent sur **un seul éditeur de schémas**, décliné en modes (Schéma libre, Merise, UML, Arbre).

## 2. Principes

- **Un éditeur, plusieurs modes.** Un mode apporte sa palette d'éléments et ses règles. Ajouter un mode plus tard ne doit pas demander de refonte.
- **Dessin dans les cours, modèle dans les projets.**
  - Dans un cours, un schéma est un dessin : des formes et des liens, sans signification pour l'app.
  - Dans un projet, un diagramme est la **vue d'un modèle** : l'app sait ce qu'est une entité, un attribut, une cardinalité, une classe. C'est ce qui permet les liens, les vérifications et les dérivations.
- **Structuré avant tout.** Rubriques fixes, une seule source de vérité par information, pas de double saisie.
- **Pilotable par l'IA.** Tout ce qui est créé à la main doit pouvoir être lu, créé et modifié par Claude à travers le connecteur existant de l'app, et rester ensuite modifiable à la main.
- **Cohérent avec l'app.** Thèmes clair et sombre, menus contextuels avec icônes, densité et typographie actuelles.
- **Seulement les outils utiles.** Pas de diagramme ni d'option hors de la liste ci-dessous.

## 3. Lot 1 — Éditeur de base et schéma libre

### 3.1 Éditeur

- Formes de base : rectangle, rectangle arrondi, ellipse, losange, cylindre, note, texte libre, conteneur (zone qui regroupe d'autres formes).
- Liens entre formes : droits ou coudés, avec ou sans flèche à chaque extrémité, trait plein ou pointillé, étiquette sur le lien. Un lien reste accroché quand on déplace les formes.
- Manipulation : sélection simple et multiple, déplacement, redimensionnement, duplication, copier-coller, suppression, groupement, ordre d'empilement.
- Aide au placement : grille magnétique, alignement et répartition, guides.
- Navigation : zoom, déplacement dans la zone de dessin, ajustement à l'écran.
- Annuler et rétablir, raccourcis clavier, menu au clic droit.
- Styles sobres : un jeu de couleurs limité qui reste lisible dans les deux thèmes, épaisseur de trait, taille de texte.
- Enregistrement automatique.
- Changement de mode dans l'éditeur : la palette change, le schéma en cours est conservé.

### 3.2 Schéma dans un cours

- Nouveau type de bloc « schéma », insérable comme les autres blocs.
- Création et modification sur place, avec un affichage agrandi pour travailler confortablement.
- En lecture, le schéma s'affiche comme une figure : légende, et même comportement que les figures actuelles partout où elles apparaissent.
- Les images déjà présentes dans les cours ne changent pas.

### 3.3 Export

- Export de tout schéma en **SVG** et en **PDF**, fidèle à l'affichage, sur fond clair.

### 3.4 Accès par l'IA

- Lire un schéma sous une forme structurée (éléments, textes, liens).
- Créer un schéma et le modifier (ajouter, changer, retirer des éléments et des liens).
- Mise en page automatique quand l'IA ne donne pas de positions.
- La description du format des schémas est disponible pour l'IA, comme l'est celle du contenu des cours.

## 4. Lot 2 — Module Modélisation : projets et données (Merise)

### 4.1 Projets

- Nouveau module, au même niveau que les modules existants.
- Liste des projets ; créer, renommer, décrire, archiver, supprimer un projet.
- Chaque projet a des **rubriques fixes** :
  - **Notes**
  - **Documents**
  - **Données**
  - **UML** (lot 3)
  - **Schémas**
- Deux rubriques viendront plus tard, **Planning** et **Méthode** : la structure doit pouvoir les accueillir.

### 4.2 Notes

- Plusieurs notes par projet, titrées, avec la même expérience de rédaction que les cours.

### 4.3 Documents

- Rangement des documents recueillis pendant le projet (documents du client, etc.).
- Dossiers, dépôt de fichiers, aperçu, téléchargement, renommage, déplacement, suppression.
- Même comportement que l'espace de fichiers déjà présent dans l'app, s'il existe.

### 4.4 Schémas

- Schémas libres du projet (architecture, déploiement…), avec l'éditeur du lot 1.

### 4.5 Données

Une chaîne unique : **dictionnaire ↔ MCD → MLD → MPD → script SQL**. Le MCD et le dictionnaire sont la source ; tout le reste en découle.

**Dictionnaire de données**

- Pour chaque donnée : nom, description, type (texte, nombre entier, nombre décimal, date, date et heure, booléen…), longueur, caractère obligatoire, règle ou contrainte, donnée calculée (avec sa règle de calcul), remarque.
- Tri, filtre et recherche.
- Pour chaque donnée, indication de l'entité ou de l'association qui la porte.
- Lien dans les deux sens avec le MCD : un attribut créé dans le MCD apparaît au dictionnaire, une donnée du dictionnaire peut être affectée à une entité, un renommage se répercute partout.

**MCD**

- Entités : nom, attributs, identifiant.
- Associations : nom, attributs portés, liens vers les entités avec leurs cardinalités (0,1 – 1,1 – 0,n – 1,n).
- Associations réflexives avec rôles, associations entre plus de deux entités.
- Identification relative (entité dont l'identifiant dépend d'une autre).
- Notation Merise habituelle.

**Vérifications**

- Liste d'alertes, mise à jour au fil de l'eau ; un clic mène à l'élément concerné.
- Au minimum : entité sans identifiant, cardinalité manquante, association reliée à une seule entité sans être réflexive, nom en double, attribut présent dans plusieurs entités, donnée du dictionnaire non utilisée, donnée calculée stockée (simple avertissement).

**MLD**

- **Dérivé automatiquement du MCD, en lecture seule.** Pour le changer, on change le MCD.
- Règles de passage classiques : une entité devient une table et son identifiant une clé primaire ; une association « un à plusieurs » devient une clé étrangère ; une association « plusieurs à plusieurs » ou entre plus de deux entités devient une table avec une clé composée et ses attributs ; une association « un à un » devient une clé étrangère unique ; les réflexives et l'identification relative sont traitées.
- Deux affichages : diagramme relationnel et notation textuelle.
- La disposition du diagramme peut être arrangée à la main et reste conservée.

**MPD**

- Dérivé du MLD pour un système de base de données cible : **MySQL** et **PostgreSQL**. Ajouter une cible plus tard doit rester simple.
- **Ajustable** : noms physiques des tables et des colonnes, type précis, caractère nul ou non, valeur par défaut, unicité, index, comportement des clés étrangères à la suppression et à la mise à jour.
- Convention de nommage par défaut appliquée automatiquement.
- Les ajustements sont **conservés quand le MCD change**. Un ajustement dont l'élément d'origine a disparu est signalé, pas supprimé en silence.

**Script SQL**

- Script de création généré à partir du MPD, pour la cible choisie ; consultable, copiable, téléchargeable.

**Export**

- Diagrammes en SVG et PDF ; dictionnaire en PDF.

### 4.6 Accès par l'IA

- Lire, créer et modifier : projets, notes, dictionnaire, MCD.
- Lire : MLD, MPD, script SQL, liste d'alertes.
- Ajuster le MPD.
- Lister et lire les documents du projet.

## 5. Lot 3 — UML

Cinq diagrammes, pas plus :

| Diagramme | Éléments attendus |
|---|---|
| Cas d'utilisation | acteurs, cas, frontière du système, associations, inclusion, extension, généralisation |
| Classes | classes, attributs et opérations avec visibilité, interfaces, classes abstraites, énumérations, association avec multiplicités et rôles, agrégation, composition, héritage, réalisation, dépendance |
| Séquence | participants, lignes de vie, messages synchrones, asynchrones et de retour, activations, création et destruction, fragments (alternative, option, boucle) |
| Activité | début, fin, actions, décisions et fusions, parallélisme, couloirs |
| États-transitions | états initial et final, états, transitions avec événement, condition et action, états composites |

- Plusieurs diagrammes par projet, nommés, rangés par type dans la rubrique UML.
- Les éléments sont typés (modèle), avec des vérifications légères : éléments sans nom, liens incomplets.
- **Aucun lien automatique avec le MCD** pour l'instant.
- Export SVG et PDF, accès par l'IA, comme pour les autres diagrammes.

## 6. Lot 4 — Arbres

- Mode « Arbre », pensé d'abord pour les arbres syntaxiques des cours.
- Construction **par structure** : ajouter un enfant ou un frère, réordonner, déplacer une branche, replier.
- Mise en page automatique ; étiquettes sur les nœuds et, au besoin, sur les branches.
- L'IA peut créer un arbre à partir de sa seule structure.

## 7. Modes disponibles dans les cours

Les modes Merise, UML et Arbre sont aussi proposés dans le bloc schéma des cours, à mesure qu'ils arrivent. Dans un cours, ils servent à **illustrer** : même notation, mais pas de dictionnaire, pas de dérivation, pas de lien avec un projet.

## 8. Hors périmètre

À ne pas réaliser, mais à ne pas rendre impossible :

- Planning de projet.
- Méthodes de développement : Scrum d'abord, puis Kanban, cycle en V, cascade.
- Pont entre le diagramme de classes et le MCD.
- Insertion d'un diagramme de projet dans un cours.
- Héritage dans le MCD.
- Autres systèmes de base de données.

Non prévu : modèles de traitements Merise (MCT, MOT). Le déroulé des traitements passe par UML.

## 9. Critères de réussite

- **Lot 1** : je dessine un schéma dans un cours, je le retrouve en lecture dans les deux thèmes, je l'exporte en SVG et en PDF ; Claude en crée un par le connecteur et je le retouche à la main.
- **Lot 2** : je crée un projet, j'y range des documents, je saisis un dictionnaire et un MCD ; le MLD se met à jour seul ; j'ajuste le MPD, je modifie le MCD et mes ajustements sont toujours là ; j'obtiens un script SQL valide pour MySQL et pour PostgreSQL.
- **Lot 3** : je produis les cinq diagrammes UML d'un projet et je les exporte.
- **Lot 4** : je construis un arbre syntaxique sans placer un seul nœud à la main.

Chaque lot est livrable et utilisable seul, dans cet ordre.
