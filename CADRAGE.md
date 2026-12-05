# Cadrage — Espace de travail d'études (mini web app auto-hébergée)

Document de référence pour le développement avec Claude Code.
Toute décision listée ici est figée : ne pas la remettre en cause sans demande explicite.

## 1. Besoin

Un espace personnel, mono-utilisateur, pour rassembler les contenus d'études d'ingénieur informatique (CNAM) : cours, fichiers, définitions, et pouvoir retrouver une information rapidement.

Priorité absolue : être utilisable vite. Simplicité avant exhaustivité.

## 2. Contraintes

- Un seul utilisateur. Pas d'inscription, pas de rôles, pas de partage.
- Données hébergées à domicile, sur un petit serveur (Dell Optiplex).
- Application exposée sur Internet en HTTPS : la sécurité fait partie de la V1 (voir section 6).
- Interface en français.
- Utilisation principale sur ordinateur ; lecture correcte sur mobile.

## 3. Stack

| Couche | Choix |
|---|---|
| Front | Angular (dernière version stable) |
| API | NestJS (Node.js, TypeScript) |
| Base | PostgreSQL |
| Accès aux données | ORM avec migrations versionnées |
| Dépôt | Monorepo : `front/`, `api/`, `docker/` |
| Exécution | Docker Compose, identique en local et en production |

Conteneurs : reverse proxy (HTTPS automatique), front (fichiers statiques), API, base.
Seul le reverse proxy est accessible de l'extérieur ; la base n'est jamais exposée.

## 4. Modèle de données

### V1

| Entité | Champs principaux | Notes |
|---|---|---|
| Utilisateur | identifiant, hash du mot de passe | Un seul compte, créé par script d'initialisation |
| UE | code (ex. UTC502), intitulé, description, ordre | Conteneur principal |
| Cours | UE, titre, ordre, contenu (format structuré de l'éditeur), texte brut dérivé pour la recherche, fiche de révision (optionnelle, même format que le contenu), exercices (optionnels, même format), marque-page de lecture (optionnel), dates de création et de modification, numéro de révision, augmenté à chaque enregistrement | Un cours = un chapitre |
| Image de cours | cours, chemin de stockage, type MIME, taille, texte alternatif | Schémas (SVG, PNG) et captures d'écran ; contenu sur disque |
| Dossier | UE, dossier parent (optionnel), nom, cours (optionnel) | Arborescence par UE ; chaque cours a son dossier, rattaché à l'UE mais affiché dans le cours |
| Fichier | UE, dossier (optionnel), nom d'origine, chemin de stockage, type MIME, taille | Contenu sur disque, métadonnées en base |
| Terme | type (définition ou acronyme), libellé, forme développée (acronymes), définition (format structuré de l'éditeur, comme un cours), texte brut dérivé pour la recherche, UE, cours d'origine (optionnel) | Appartient à une UE ; libellé unique par UE et par type |
| Image de terme | terme, chemin de stockage, type MIME, taille, texte alternatif | Mêmes règles que les images de cours |
| Tentative d'exercice | cours, clé de l'exercice ou du QCM, genre (exercice ou QCM), réponse (format structuré de l'éditeur pour un exercice ; cases cochées pour un QCM, en cours comme validé), note et barème, date de validation | Sans date de validation, c'est le brouillon en cours : un au plus par exercice ou par QCM. Supprimée avec le cours |

Définitions et acronymes sont la même entité Terme, distinguée par son type. Il n'y a pas de dictionnaire ni de glossaire commun : les termes se consultent dans l'onglet Termes de leur UE, où un filtre sépare les deux types.

### Agenda et tâches (tranche 6)

| Entité | Champs principaux |
|---|---|
| Événement | UE (optionnelle), titre, type (cours ou échéance), début, fin |
| Tâche | UE (optionnelle), titre, échéance, état (fait ou non), date de rappel |

Les rappels par e-mail ne sont pas à développer avant demande.

### Outils et commandes (tranche 7)

| Entité | Champs principaux | Notes |
|---|---|---|
| Outil | nom, phrase de présentation, fonctionnement (format structuré de l'éditeur, comme un cours), texte brut dérivé pour la recherche, UE où il sert (zéro, une ou plusieurs) | Ce que l'on apprend à utiliser : bash, PowerShell, Cisco IOS, git, npm |
| Mode d'outil | outil, nom, invite, façon d'y entrer, ordre | Facultatif : modes d'un terminal (Cisco IOS) |
| Déclinaison d'outil | outil, nom, ordre | Facultatif : variantes d'un même outil (bash et zsh pour « Shell Unix ») |
| Commande | outil, nom, phrase de description, syntaxe, mode requis (facultatif), déclinaisons concernées (aucune = toutes), notes, thèmes (étiquettes libres), UE et cours où elle sert | Une commande appartient à un seul outil ; son nom y est unique |
| Option de commande | commande, texte, description, déclinaisons concernées (aucune = toutes), ordre | |
| Exemple de commande | commande, ligne de commande, explication, sortie (facultative), ordre | |

### Accès de l'IA et protection des données (tranche 8)

| Entité | Champs principaux | Notes |
|---|---|---|
| Instantané | type d'objet (cours, terme, outil, commande), objet, état complet avant la modification, origine (IA, remplacement par un paquet, restauration), date | Pris avant toute écriture de l'IA, avant le remplacement d'un chapitre par un paquet et avant une restauration. Pour un cours : titre, contenu, fiche de révision et exercices. Une création par l'IA est inscrite sans état antérieur. Les instantanés d'un cours sont supprimés avec lui |
| Jeton d'accès de l'IA | empreinte du jeton, date de création, date de dernière utilisation | Un seul à la fois ; en générer un nouveau révoque le précédent. Le jeton n'est affiché qu'à sa création |

### Schémas (tranche 10)

Un schéma de cours n'est pas une entité : son dessin est porté par le bloc « schéma » du contenu du cours, comme le texte. Il n'a ni table ni fichier à lui.

### Modélisation (tranche 11)

| Entité | Champs principaux | Notes |
|---|---|---|
| Projet | nom, description, date d'archivage (optionnelle) | Indépendant des UE. Un projet archivé reste consultable ; il sort de la liste courante |
| Document de projet | projet, titre, ordre, contenu (format structuré de l'éditeur), texte brut dérivé pour la recherche, numéro de révision | Images comme pour les définitions |
| Schéma de projet | projet, nom, schéma (format des schémas), numéro de révision | Schémas libres du projet |
| Modèle de données | projet, document JSON versionné, numéro de révision | Un seul par projet : dictionnaire, MCD, vues, disposition du MLD |

Les dossiers et les fichiers appartiennent soit à une UE, soit à un projet, jamais aux deux.

## 5. Décisions fonctionnelles

- **Cours — édition** : éditeur riche de type WYSIWYG, construit sur une bibliothèque d'édition existante (ne pas écrire d'éditeur maison). On édite directement la page telle qu'elle s'affiche, sans syntaxe à connaître.
- **Cours — blocs à gérer** : titres sur quatre niveaux (section, sous-section, sous-sous-section, point), paragraphes, listes, tableaux, blocs de code avec coloration, images avec légende, encadrés typés (« À retenir », « Ce qui a changé », « Attention », « Définition », « À savoir », « À noter », « Astuce »), citations, liens, diaporamas (suite d'étapes faites d'une image et de son explication), QCM (questions à choix avec leurs bonnes réponses et leur explication), exercices (énoncé et corrigé). Paragraphes et titres s'alignent à gauche (par défaut), au centre, à droite ou se justifient. La barre de l'éditeur a deux lignes : en haut ce qu'on édite (UE, titre) et ses actions (Terminer, Enregistrer, supprimer) ; en dessous les outils, dans l'ordre texte, alignement, listes, insertion, historique.
- **Cours — fichiers** : chaque cours a un onglet « Fichiers », à côté de sa fiche et de ses exercices. Il montre le contenu du dossier du cours, où l'on dépose des fichiers et où l'on crée des sous-dossiers ; c'est là qu'arrivent les documents sources d'un import et les dépôts de l'IA. Ce dossier appartient à l'UE mais ne s'affiche pas dans ses fichiers, réservés à ce qui concerne toute l'UE. « Déplacer vers… » propose les dossiers de l'UE et ceux de ses cours, dans les deux sens. Un fichier de cours trouvé par la recherche mène à l'onglet du cours. À la suppression d'un cours, son dossier est supprimé ou gardé, au choix ; gardé, il redevient un dossier de l'UE.
- **Cours — images** : insertion par collage direct d'une capture d'écran, par glisser-déposer ou par sélection de fichier. Formats PNG, JPEG, SVG. Chaque image est enregistrée comme fichier rattaché au cours ; jamais encodée dans le contenu. Les SVG sont assainis à l'envoi.
- **Cours — lecture** : présentation soignée (largeur de ligne limitée, typographie lisible), sommaire automatique cliquable construit à partir des titres, numérotation des sections conservée telle qu'écrite. Sur grand écran, trois colonnes : à gauche le fil d'Ariane, le titre et le sommaire, qui suit la lecture ; au centre le cours, qui défile avec la page ; à droite les actions, les termes et les commandes du chapitre. Les colonnes latérales restent en place pendant la lecture.
- **Cours — marque-page** : en lecture, un clic droit dans une section propose « Marquer ma page ». Le marque-page, un par cours, est enregistré en base sur le titre de la section ; un point vert le signale devant ce titre, dans le sommaire et devant le cours dans la liste de l'UE. Quand la lecture quitte la section marquée, un bouton « Revenir à ma page » y ramène ; après un renvoi vers une section, « Revenir à ma lecture » passe avant. À la réouverture, le cours s'affiche à cet endroit.
- **Cours — fiche de révision** : chaque cours peut avoir une fiche de révision rédigée, second document au même format que le cours (texte, schémas, tableaux, encadrés). En lecture, un bouton l'affiche à la place du cours, avec son propre sommaire. Elle se rédige et se modifie avec l'éditeur des cours, et s'importe par le paquet.
- **Cours — exercices** : chaque cours peut avoir ses exercices, troisième document au même format que le cours. C'est le seul où se placent les QCM et les exercices : ils sont refusés dans le texte du cours, dans sa fiche de révision, dans une définition et dans la fiche d'un outil. En lecture, un bouton « Exercices » les affiche à la place du cours, avec leur propre sommaire. Ils se rédigent et se modifient avec l'éditeur des cours, où le QCM et l'exercice ne sont proposés que là, et s'importent par le paquet.
- **Cours — diaporama** : pour suivre un déroulement image par image. En lecture, il apparaît par sa première image ; un clic ouvre une fenêtre où l'on passe d'une étape à l'autre (boutons ou flèches du clavier), l'explication sous l'image. En édition, ses étapes s'affichent l'une sous l'autre et se modifient comme le reste : image, titre d'étape, explication, ordre. Soixante étapes au plus ; il ne se place qu'au premier niveau du cours.
- **Cours — QCM** : pour s'exercer. En lecture, chaque question montre ses choix avec des cases à cocher, sans indiquer combien sont justes ; « Valider » corrige toutes les questions, signale les bonnes et les mauvaises réponses et affiche l'explication de chacune ; « Recommencer » efface les réponses. Un QCM commencé se reprend plus tard : ses cases cochées s'enregistrent à chaque clic et se retrouvent au retour sur le cours, jusqu'à la validation ou à « Recommencer ». Le score de chaque validation est gardé, avec les cases cochées : « Historique » donne la liste datée des scores, et les cases servent à l'export des réponses. Un QCM est désigné par son rang parmi ceux des exercices du cours. En édition, on rédige l'énoncé, les choix et l'explication de chaque question et on coche les bonnes réponses ; l'explication accepte les blocs du cours (tableaux, code, images, encadrés), sauf les titres. Cinquante questions au plus, de deux à dix choix par question ; il ne se place que dans les exercices du cours, au premier niveau.
- **Cours — exercice** : un bloc fait d'un titre, d'un énoncé et d'un corrigé, qui acceptent les blocs du cours sauf les titres. En lecture, le cours montre l'énoncé ; « Faire l'exercice » ouvre une fenêtre plein écran, l'énoncé à gauche, la réponse à droite, saisie avec l'éditeur des cours (texte, tableaux, grilles à cocher, code, images). Une image d'une réponse est une image du cours, gardée tant qu'un brouillon ou une tentative la montre. « Fermer », dans la barre de la réponse, interrompt l'exercice en gardant le brouillon. « Valider », sous la réponse, demande confirmation, puis fige la réponse et affiche le corrigé à côté d'elle. « Modifier ma réponse » rouvre une réponse validée : elle redevient le brouillon, quitte l'historique et perd sa note. Le brouillon de la réponse s'enregistre au fil de la saisie et se retrouve à la réouverture. Une réponse validée devient une tentative, que l'on note soi-même sur 20, au demi-point ; un historique par exercice permet de rouvrir une ancienne tentative avec son corrigé, et de repartir d'elle. En édition, on rédige l'énoncé et le corrigé l'un sous l'autre. L'exercice ne se place que dans les exercices du cours, au premier niveau.
- **Cours — export des réponses** : depuis les exercices d'un cours, « Exporter mes réponses » met en page, pour l'impression, ce que l'on a répondu : pour chaque exercice, la dernière réponse validée, à défaut le brouillon, signalé comme tel ; pour chaque QCM, ses questions avec les cases cochées, sans dire lesquelles sont justes. Ni les énoncés des exercices, ni les corrigés, ni les notes n'y figurent. On décoche les réponses à laisser de côté ; un exercice sans réponse n'apparaît pas. Le PDF est produit par l'impression du navigateur, toujours en thème clair.
- **Cours — tableaux** : à la création, on choisit le nombre de lignes et de colonnes (d'un geste sur une grille ou par saisie) et les en-têtes, ligne et colonne. En édition, un bouton « + » sous le tableau ajoute une ligne et un autre à sa droite ajoute une colonne ; des poignées déplacent lignes et colonnes ; le clic droit insère, supprime, bascule les en-têtes, fusionne les cellules sélectionnées en glissant de l'une à l'autre, scinde une cellule fusionnée. Dans un tableau, un menu de la barre d'outils, voisin de celui de l'alignement du texte, aligne le contenu d'une cellule en haut (par défaut), au milieu ou en bas.
- **Cours — grille à cocher** : un tableau dont la première ligne et la première colonne sont des en-têtes et dont les autres cellules sont des cases, remplies de couleur ou vides, pour les chronogrammes et les matrices. On la crée depuis le panneau du tableau en donnant les noms des lignes et des colonnes (des libellés, ou une plage de nombres) ; en édition, un clic sur une case la remplit ou la vide ; en lecture, elle s'affiche telle quelle. Lignes et colonnes s'ajoutent comme dans tout tableau.
- **Schémas — éditeur** : les schémas se dessinent dans l'application, avec un seul éditeur décliné en modes : schéma libre d'abord, puis Merise, UML et arbre. Il est construit sur une bibliothèque de dessin existante (maxGraph), chargée à la demande ; ne pas écrire de moteur de dessin maison. Ce que l'éditeur et le module Modélisation doivent permettre est décrit dans `docs/schemas-et-modelisation.md`.
- **Schémas — liens coudés** : un lien coudé fait le moins de coudes possible sans traverser d'autre forme : aucun entre deux formes en regard, un seul (en équerre) entre deux formes en diagonale, deux quand la voie est barrée. Il quitte et atteint toujours une forme perpendiculairement à son côté. Ses segments se déplacent à la souris, le lien changeant de côté pour suivre le segment tiré ; déplacer ou redimensionner une de ses formes efface les coudes posés à la main et recalcule le tracé. Son point d'attache sur une forme est toujours calculé, jamais posé à la main : un lien seul sur un côté part de son milieu, ou se met à la hauteur de l'autre bout quand cela lui permet d'arriver tout droit ; plusieurs liens se partagent le côté, rangés pour ne pas se couper. Ce calcul est refait à l'affichage et n'est pas enregistré.
- **Schémas — format** : un schéma est enregistré dans un format JSON versionné, propre à l'application et indépendant de la bibliothèque de dessin : son mode, ses formes (identifiant, forme, position, taille, texte, couleur, forme parente) et ses liens (source, cible, tracé droit ou coudé, pointe de chaque bout, trait plein ou pointillé, étiquette). Une pointe est une flèche pleine, une flèche ouverte, un triangle vide, un losange vide ou un losange plein. Les positions sont absolues ; l'ordre des formes est leur ordre d'empilement. Les couleurs sont des noms pris dans un jeu limité, traduits selon le thème à l'affichage. L'API valide ce format par liste blanche ; `contracts/diagram.example.json` en est l'exemple partagé.
- **Schémas — dans un cours** : un bloc « schéma » s'insère comme les autres blocs. Son dessin fait partie du contenu du cours : il est enregistré avec lui et suit sa révision, ses instantanés et son verrou d'édition ; ses textes alimentent la recherche. Il se crée et se modifie sur place, avec un affichage agrandi. En lecture, il s'affiche comme une figure, avec sa légende, dans les deux thèmes. Les images déjà présentes ne changent pas.
- **Schémas — export** : tout schéma s'exporte en SVG et en PDF, sur fond clair. L'export est produit dans le navigateur.
- **Schémas — accès de l'IA** : dans le Markdown du contrat, un schéma est un bloc de code de langage « schema » : sa légende sur la ligne d'ouverture, son format JSON dans le corps. L'IA le lit et l'écrit donc par les mêmes opérations que les autres blocs. Elle peut l'écrire sans positions ni tailles : l'API estime les tailles et place les formes, en rangeant tout le schéma si aucune forme n'est placée, ou en posant les nouvelles sous le dessin si certaines le sont. Elle peut aussi le retoucher sans le réécrire, par opérations (ajouter, changer, retirer une forme ou un lien), appliquées toutes ou pas du tout. La description du format lui est fournie avec celle du contenu des cours.
- **Schémas — mode Merise** : le format des schémas a un mode « merise », pour dessiner un MCD. Ses formes sont l'entité (nom, attributs, identifiant souligné), l'association (rectangle arrondi, avec les attributs qu'elle porte), et pour annoter la note et le texte libre. Le MCD ne montre pas les types. Un lien relie une entité et une association ; il porte la cardinalité de l'entité (0,1 – 1,1 – 0,n – 1,n), écrite près d'elle, un rôle facultatif, et la marque d'une identification relative, dont la cardinalité s'écrit « (1,1) ». Il n'a pas de pointe. Une association prend la largeur de son nom, qui passe sur deux lignes au-delà d'une largeur maximale ; sans attribut, elle n'a que la hauteur de son nom. Dans un cours, un MCD est un dessin : ni dictionnaire, ni dérivation. Il se saisit dans l'éditeur de schémas : un schéma encore vide choisit son mode, libre ou MCD ; un panneau de propriétés liste les attributs de la forme sélectionnée et règle la cardinalité, le rôle et l'identification relative du lien sélectionné. Une contrainte entre associations est un rond qui porte son sigle, choisi dans le panneau de propriétés : X (exclusion), T (totalité), XT (partition), I (inclusion), S (simultanéité), = (égalité) ; des liens en pointillé la relient aux associations concernées et à l'entité pivot, avec une pointe pour le sens d'une inclusion. C'est un dessin, rien n'en vérifie le sens ; le MCD d'un projet ne porte pas de contraintes.
- **Modélisation — projets** : le module Modélisation range le travail d'analyse par projet. Un projet a des rubriques fixes : documents (rédigés dans l'application), pièces jointes (fichiers déposés), schémas, et modélisation, qui réunit tous les modèles du projet : dictionnaire de données, MCD, MLD, puis les diagrammes UML. La modélisation des données s'arrête au MLD : ni MPD, ni script SQL. Il se crée, se renomme, se décrit, s'archive et se supprime ; le supprimer supprime tout ce qu'il contient.
- **Modélisation — modèle de données** : un projet a un seul modèle de données, enregistré comme un document JSON versionné et validé par liste blanche, comme un schéma. Une donnée du dictionnaire et un attribut du MCD sont le même objet : l'entité ou l'association ne garde que l'identifiant de ses données. Les types du dictionnaire forment une liste fermée : texte, texte long, entier, décimal, date, heure, date et heure, booléen. Une donnée a un nom, unique dans le projet, un type, une longueur pour un texte ou un décimal (et ses chiffres après la virgule), un caractère obligatoire, une description, une règle ou contrainte, une marque « calculée » avec sa règle de calcul, et une remarque. Une donnée peut exister sans type : elle est alors « à qualifier », listée à part au-dessus du dictionnaire, et y entre quand elle reçoit son type ; c'est ainsi qu'arrive un attribut nommé dans le MCD. Le modèle se modifie par opérations (ajouter, changer, retirer), les mêmes pour l'interface et pour l'IA, appliquées toutes ou pas du tout sur la révision lue.
- **Modélisation — vues** : pour rester lisible sur un gros projet, le MCD se dessine en plusieurs vues nommées, une par domaine ou par fonctionnalité. Une vue ne montre que les entités et les associations qu'on y pose ; un même élément peut figurer dans plusieurs vues, et le modifier dans l'une le modifie partout. Les vérifications et le MLD portent sur le modèle entier. Dans le modèle, une entité et une association désignent leurs attributs par l'identifiant de la donnée, et une donnée n'est portée que par un seul élément ; un lien relie une entité et une association. Une vue garde la place et la taille de ce qu'on y pose, et le tracé de ses liens : ce qui est dessiné appartient à la vue, ce qui est dit (noms, attributs, cardinalités) au modèle. Retirer un élément du modèle le retire de toutes les vues avec ses liens ; retirer une donnée du dictionnaire la détache de l'élément qui la portait.
- **Modélisation — dérivations** : le MLD et les vérifications sont calculés à partir du MCD à chaque lecture, jamais enregistrés. Seule l'est la disposition du diagramme du MLD. Règles de passage du MLD : une entité donne une table ; une association dont une patte ne participe qu'une fois (0,1 ou 1,1) donne une clé étrangère dans l'entité de cette patte, avec les données de l'association, unique si l'autre patte ne participe qu'une fois elle aussi ; à choisir entre deux pattes, celle qui est identifiée par l'association l'emporte, puis celle en 1,1, puis la première ; toute autre association donne une table dont la clé réunit celles des entités reliées ; l'identification relative fait entrer la clé étrangère dans la clé primaire. Une association incomplète ne donne rien. Une table porte l'identifiant de son entité ou de son association, une colonne celui de sa donnée, précédé pour une clé étrangère de celui du lien suivi. Le diagramme du MLD se dessine dans l'éditeur de schémas verrouillé : chaque table y montre ses colonnes avec le type du dictionnaire, chaque clé étrangère est une flèche vers la table désignée ; on y déplace les tables et on y retrace les flèches, sans rien créer, écrire ni supprimer. Sa disposition (`logical` dans le modèle : place des tables, tracé des flèches) s'enregistre d'un bloc ; une table sans place se range sous les autres, et la place d'un élément retiré du modèle est oubliée. Les vérifications distinguent les erreurs (entité sans identifiant, lien sans cardinalité, association reliée à moins de deux pattes, deux éléments du même nom) des avertissements (donnée portée par aucun élément, donnée restant à qualifier, donnée calculée et pourtant stockée) ; chaque alerte désigne l'élément concerné, et l'API les renvoie avec le modèle à chaque lecture et à chaque écriture.
- **Modélisation — export** : les diagrammes du MCD et du MLD s'exportent en SVG et en PDF depuis l'éditeur de schémas. Le dictionnaire de données et la notation textuelle du MLD s'exportent ensemble, sur une page mise en forme pour l'impression : le navigateur en fait le PDF. Les données à qualifier y sont listées à part.
- **Modélisation — accès de l'IA** : l'IA lit, crée et modifie les projets, les documents, le dictionnaire et le MCD ; elle lit le MLD et les alertes. Elle liste les pièces jointes d'un projet et en lit le texte, y compris celui des PDF et des fichiers bureautiques (formats récents : .docx, .xlsx, .pptx, OpenDocument) ; le texte est extrait à la demande, dans des limites de taille, et n'est pas enregistré. Un instantané est pris avant chacune de ses écritures sur un document ou sur le modèle. Un document s'écrit en Markdown, en entier, sur la révision lue ; ses versions se listent et se restaurent depuis le document, comme celles d'un terme. Elle retouche le modèle par les opérations de l'interface, sur la révision lue, sans toucher aux vues du MCD ni à la disposition du MLD ; les versions du modèle, vues comprises, se listent et se restaurent depuis le dictionnaire et le MCD. L'IA ne supprime ni projet ni document.
- **Cours — stockage** : contenu dans le format structuré natif de l'éditeur ; une version texte brut est dérivée à chaque enregistrement pour alimenter la recherche.
- **Données — source de vérité** : ce qui est enregistré en base fait foi. Un cours, ses termes et ses commandes se créent et se retouchent dans l'application, par l'éditeur ou par l'IA, sans régénérer ni réimporter le chapitre.
- **Accès de l'IA** : Claude, guidé par le skill de réécriture et par les consignes de la conversation, lit et modifie les données par un serveur MCP, point d'entrée de l'API. Il peut lire les UE, les cours, les termes, les outils, les commandes et la recherche, ainsi que les réponses données aux exercices et aux QCM (brouillons, tentatives et notes, sans pouvoir les modifier). Il voit les images des contenus qu'il lit. Il peut créer un cours avec sa fiche de révision et ses exercices, modifier un cours, et créer ou modifier termes, outils et commandes. Il ne peut pas supprimer un cours, une UE, un fichier ni une tentative d'exercice, ni supprimer un exercice qui a des tentatives. Il n'a accès ni au compte, ni à la configuration, ni à l'export.
- **Cours — sections** : une section est un titre et tout ce qui le suit jusqu'au prochain titre de niveau égal ou supérieur. C'est une vue du document, pas une entité. Chaque titre porte un identifiant stable, qui ne change pas quand on le renomme.
- **Cours — édition par l'IA** : l'IA lit et écrit le Markdown du contrat, jamais le format de l'éditeur. Elle agit par opérations ciblées : lire le plan d'un document, lire une section, la remplacer, en insérer ou en supprimer une, ajouter un exercice ou un QCM, poser ou remplacer le corrigé d'un exercice désigné par sa clé. Les mêmes opérations valent pour la fiche de révision. Elle peut aussi retoucher un seul bloc (paragraphe, liste, tableau, code, image, encadré) dans une section, ou dans l'énoncé ou le corrigé d'un exercice : lire les blocs un par un, en remplacer un, en insérer ou en supprimer un. Un bloc se désigne par son rang et par une empreinte de son contenu, et l'écriture est refusée si l'empreinte ne correspond pas. Un titre, un QCM ou un exercice ne se retouchent pas ainsi. Elle peut chercher dans tout un cours les blocs d'un type (par exemple les encadrés « À retenir »), rendus avec leur section, leur rang et leur empreinte. Plusieurs retouches de blocs d'un même document peuvent être envoyées en un lot : il est appliqué en entier ou pas du tout, en une seule révision et une seule version gardée. Une opération ne touche que ce qu'elle vise. La lecture d'une section signale ce que le Markdown ne sait pas exprimer et qu'une réécriture perdrait. La clé d'un exercice existant ne change jamais. Toute écriture passe par la liste blanche du contenu.
- **Cours — révision** : toute écriture d'un cours indique la révision lue. Si le cours a changé depuis, elle est refusée, celle de l'éditeur comprise. Un cours ouvert dans l'éditeur est en édition : tant qu'il l'est, l'IA, le remplacement par un paquet et la restauration d'une version sont refusés, avec un message demandant de fermer le cours.
- **Termes, outils et commandes — édition par l'IA** : l'IA les écrit aux formats du paquet (`termes.json`, `commandes.json`), avec les mêmes règles de doublons.
- **Instantanés** : un écran liste les instantanés d'un objet, datés, avec leur origine, et en restaure un, images comprises. Une image encore référencée par un instantané n'est pas effacée.
- **Export** : un écran d'administration télécharge une archive de toute la donnée, soit l'export de la base et tous les fichiers envoyés, au format de la sauvegarde quotidienne. La réinjection se fait sur le serveur par la procédure de restauration, pas depuis l'interface.
- **Mise à jour depuis l'interface** : l'écran d'administration indique la version en service et, sur demande, la dernière version publiée. Si elle est plus récente, un bouton lance la mise à jour, après confirmation par le mot de passe. Une sauvegarde est prise juste avant. L'écran suit l'avancement étape par étape (demande, sauvegarde, récupération de la version, construction des images, migrations, redémarrage, vérification) et affiche le résultat ; en cas d'échec, il marque l'étape en cause, affiche l'erreur et ne tente aucune réparation. Revenir à une version antérieure ne se fait pas depuis l'interface.
- **Import** : un cours se crée en déposant un « paquet de cours », archive .zip produite par Claude en même temps que le cours réécrit. Aucun passage par Word. Après import, le cours reste entièrement éditable.
- **Format du paquet de cours** (contrat entre Claude et l'application, à respecter strictement des deux côtés) :
  - `cours.md` : le contenu en Markdown. En-tête de métadonnées : code de l'UE, titre du chapitre, ordre. Titres de niveau 2 à 5 pour sections et sous-sections. Encadrés notés par un marqueur de type en première ligne de citation (`retenir`, `change`, `attention`, `definition`, `savoir`, `noter`, `astuce`). Images référencées par chemin relatif, avec légende. Diaporamas notés comme un encadré de marqueur `diaporama` : chaque image y ouvre une étape, le texte qui la suit l'explique. Grille à cocher notée comme un tableau dont le corps, hors première colonne, n'est fait que de cases `[x]` ou `[ ]`.
  - `fiche.md` (optionnel) : la fiche de révision du chapitre, en Markdown sans en-tête, avec les mêmes constructions que `cours.md` ; ses images sont des fichiers du dossier `images/`. Un paquet sans `fiche.md` garde la fiche déjà en place.
  - `exercices.md` (optionnel) : les exercices du chapitre, en Markdown sans en-tête. C'est le seul fichier où s'écrivent les QCM et les exercices ; ailleurs, ils font refuser le paquet. QCM notés comme un encadré de marqueur `qcm` : une liste numérotée de questions, chacune avec ses choix précédés de `[x]` (bonne réponse) ou `[ ]`, puis son explication. Exercice noté comme un encadré de marqueur `exercice`, son corrigé dans un encadré `corrige` imbriqué en dernier. Un paquet sans `exercices.md` ne touche pas aux exercices déjà en place.
  - `images/` : un fichier par figure (SVG pour les schémas redessinés, PNG ou JPEG pour les figures d'origine et captures), nommé de façon stable (`fig-01.svg`, `fig-02.png`).
  - `termes.json` (optionnel) : les entrées du glossaire du chapitre (type, libellé, forme développée, définition en Markdown, dont les images sont des fichiers du dossier `images/`), importées dans les Termes de l'UE du chapitre en signalant les doublons de cette UE : ils sont laissés tels quels, ou leur définition est remplacée si l'import le demande.
  - `sources/` (optionnel) : les documents qui ont servi à rédiger le cours (supports d'origine, sujets, annexes), sans sous-dossier. L'import les range dans le dossier de fichiers du cours ; au réimport, un document de même nom est remplacé et les autres sont gardés.
  - `commandes.json` (optionnel) : les outils et les commandes appris dans le chapitre (outil avec présentation, fonctionnement en Markdown sans image, modes et déclinaisons ; commandes avec syntaxe, mode, déclinaisons, thèmes, notes, options et exemples). Les outils absents sont créés ; un outil déjà présent ne reçoit que les modes et déclinaisons qui lui manquent. Les commandes sont rattachées au chapitre importé ; les doublons sont laissés tels quels, ou remplacés si l'import le demande. Le même fichier s'importe aussi seul, depuis la page des outils.
- **Import — comportement** : aperçu avant validation (titre, nombre de sections, d'images, de termes et de documents sources détectés) ; réimporter un chapitre existant propose de le remplacer, et un instantané du chapitre est pris avant ; une case à cocher propose de remplacer la définition des termes déjà présents ; l'aperçu annonce aussi les outils et les commandes détectés, avec une case à cocher pour remplacer les commandes déjà présentes ; un paquet invalide est refusé avec un message précis.
- **Import simple** : coller du Markdown seul reste possible pour un contenu sans image.
- **Fichiers** : envoi, téléchargement, renommage, déplacement, suppression, dans une arborescence de dossiers par UE. Chaque cours a un dossier à son nom, créé avec lui : il suit son titre et ne se renomme, ne se déplace ni ne se supprime à la main. À la suppression du cours, un dossier vide disparaît avec lui ; s'il contient des fichiers, l'application demande s'il faut les supprimer ou garder le dossier comme dossier ordinaire.
- **Termes** : dans chaque UE, liste alphabétique avec filtre instantané et création rapide depuis l'onglet Termes. Le même libellé peut exister dans deux UE. Dans un cours, seuls les termes de son UE sont reconnus dans le texte. Une définition s'édite comme un mini-cours, avec l'éditeur et les blocs des cours (code, images, tableaux, encadrés).
- **Recherche** : une barre globale, accessible au clavier. Recherche plein texte PostgreSQL en configuration française, insensible aux accents, sur les cours (titre et contenu), les termes, les noms de fichiers, les outils et les commandes. Résultats groupés par type avec extrait surligné.
- **Tâches** : liste à cocher, filtrable par UE ; les tâches faites sont gardées et masquées par défaut. Sans e-mail, la date de rappel fait apparaître la tâche dans un encart « À faire maintenant » et dans une pastille de l'en-tête.
- **Agenda** : une semaine à la fois, les jours en liste. Un événement peut être répété chaque semaine jusqu'à une date : chaque occurrence est ensuite un événement indépendant. Les tâches apparaissent à la date de leur échéance.
- **Outils et commandes** : on entre par l'outil. Sa page a deux volets : « Fonctionnement » (la fiche rédigée et, s'il en a, ses modes) et « Commandes » (la liste, avec une recherche sur le nom et la description et des filtres par thème, par mode et par déclinaison). Une même commande existe autant de fois qu'il y a d'outils où elle sert (`ping` dans bash, dans PowerShell, dans Cisco IOS) ; sa fiche renvoie aux commandes de même nom des autres outils. Une commande ou une option qui n'existe que dans certaines déclinaisons de l'outil le signale par une pastille ; sans pastille, elle vaut pour toutes. La fiche d'une commande est colorée (nom, options, arguments) et ses exemples se copient. Seules les commandes apprises sont saisies : la liste n'a pas vocation à être exhaustive. Outils et commandes s'importent aussi par le paquet produit par Claude.
- **Navigation** : accueil = liste des UE ; page UE = onglets Cours, Fichiers, Termes de l'UE, Commandes de l'UE (celles étiquetées avec l'UE ou un de ses cours, rangées par outil) ; page d'un cours = ses termes et ses commandes en marge ; l'agenda, les tâches et les outils ont chacun leur écran ; l'agenda et les tâches ont un filtre par UE.

## 6. Sécurité (application exposée sur Internet)

- Tout est derrière authentification, sauf la page de connexion.
- Mot de passe haché avec un algorithme actuel (Argon2id).
- Session par cookie HttpOnly, Secure, SameSite strict.
- Limitation du nombre de tentatives de connexion.
- Aucun point d'entrée de création de compte.
- Validation stricte de toutes les entrées de l'API.
- Contenu des cours et SVG assainis contre l'injection de scripts, à l'import comme à l'affichage.
- Fichiers envoyés : taille limitée, stockés hors du répertoire servi, nom de stockage généré, jamais exécutés, servis en téléchargement via l'API authentifiée.
- En-têtes de sécurité HTTP standards.
- Secrets dans des variables d'environnement, jamais dans le dépôt.
- L'accès de l'IA a sa propre authentification, distincte de la session et révocable depuis l'interface. Son secret n'est ni dans le dépôt ni dans les journaux, et le nombre d'appels est limité. Cet accès se fait par un jeton, généré depuis l'écran d'administration et envoyé dans un en-tête par le connecteur de Claude ; seule son empreinte est conservée.
- L'export n'est accessible que par la session, jamais par l'accès de l'IA.
- La mise à jour depuis l'interface ne donne à l'application aucun pouvoir sur le serveur : elle dépose une demande, qu'un service du serveur exécute. Ce service n'installe qu'une version publiée (tag `v1.2.3` rattaché à `main`) et plus récente que celle en service. L'application n'a accès ni à Docker, ni au dépôt, ni à un secret de déploiement. La demande n'est accessible que par la session, jamais par l'accès de l'IA.

## 7. Exploitation

- Sauvegarde automatique quotidienne : export de la base et copie du dossier de fichiers vers un second disque, avec rotation.
- Procédure de restauration documentée et testée une fois.
- Export manuel de toute la donnée depuis l'interface, restaurable par la même procédure que la sauvegarde quotidienne.
- Mise à jour : reconstruction des images puis redémarrage par Docker Compose, par un script lancé sur le serveur, à la main ou à la demande de l'écran d'administration. Aucun accès entrant n'est nécessaire : le serveur va chercher la version.

## 8. Découpage en tranches

Chaque tranche est livrée de bout en bout (base, API, écran) et validée avant la suivante.

| Tranche | Contenu |
|---|---|
| 0 | Socle : monorepo, Docker Compose, base, migrations, authentification, gabarit de l'interface |
| 1 | UE et cours : liste, lecture, éditeur riche avec images, import d'un paquet de cours |
| 2 | Termes : dictionnaire et glossaire |
| 3 | Recherche globale |
| 4 | Fichiers par UE |
| 5 | Mise en production sur le serveur, HTTPS, sauvegardes |
| 6 | Agenda et tâches |
| 7 | Outils et commandes : outils avec fonctionnement, modes et déclinaisons ; commandes avec options et exemples ; liens vers les UE et les cours ; recherche ; import |
| 8 | Accès de l'IA par MCP et protection des données, en six étapes : export complet ; révision des cours et instantanés ; MCP en lecture seule ; écritures sur les cours ; écritures sur les termes, outils et commandes ; documents sources |
| 9 | Mise à jour depuis l'écran d'administration : service du serveur qui exécute les demandes, état et demandes par l'API, écran |
| 10 | Schémas : éditeur de base et schéma libre, bloc « schéma » dans les cours, export SVG et PDF, accès de l'IA |
| 11 | Module Modélisation : projets (documents, pièces jointes, schémas) et données Merise (dictionnaire, MCD, vérifications, MLD) |
| 12 | UML : cas d'utilisation, classes, séquence, activité, états-transitions |
| 13 | Arbres : mode à construction par structure |
| Plus tard | Rappels par e-mail ; assistant intégré à l'application, par l'API de Claude : les mêmes opérations que par MCP, question posée depuis un cours, aide à la réalisation des exercices |

## 9. Hors périmètre

Multi-utilisateur, collaboration, édition simultanée, application mobile native, mode hors ligne.
