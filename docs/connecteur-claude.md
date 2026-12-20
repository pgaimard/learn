# Connecteur de Claude

Claude (Cowork, application de bureau, claude.ai) accède aux données de l'application par son
serveur MCP, à l'adresse `https://<nom-de-domaine>/api/mcp`. Le connecteur est appelé depuis le
cloud d'Anthropic : il ne fonctionne qu'avec l'application en production, pas avec `localhost`.

## Brancher Claude

1. Dans l'application : menu du compte → Administration → « Accès de l'IA ». Saisir le mot de
   passe et créer un jeton. Copier la valeur de l'en-tête affichée : elle ne le sera plus.
2. Dans Claude : Réglages → Connecteurs → ajouter un connecteur personnalisé.
   - Adresse : celle affichée dans l'écran Administration.
   - Authentification : « Aucune connexion » (le serveur utilise une clé, pas OAuth).
   - En-tête de requête : nom `x-api-key`, à choisir dans la liste, et valeur copiée à
     l'étape 1 (`learn_…`). Claude n'accepte que les noms de cette liste et réserve
     `Authorization` à OAuth.
3. Dans une conversation où le connecteur est activé, demander « liste mes UE ».

## Outils offerts

Les outils de lecture ne modifient rien. Les autres écrivent : Claude demande une
confirmation avant de les appeler, et chaque écriture se défait par l'écran des versions du cours.

| Outil | Rôle |
|---|---|
| `list_ues` | Les UE, avec leur nombre de cours, de termes et de fichiers. |
| `list_courses` | Les cours d'une UE, dans leur ordre. |
| `get_course_outline` | Le plan d'un cours : révision, sections du cours, de la fiche et des exercices, clés des exercices ; ou le plan d'un seul document. |
| `read_course_document` | Un document d'un cours en Markdown, en entier ou une section désignée par l'identifiant de son titre, avec ce qu'une réécriture perdrait. Un diaporama y est réduit à son titre, sauf demande. |
| `read_blocks` | Les blocs d'une section (sous-sections comprises), ou de l'énoncé ou du corrigé d'un exercice, un par un, chacun avec son rang et son empreinte ; en aperçu, une ligne par bloc ; tous, ou ceux d'une plage de rangs. |
| `find_blocks` | Les blocs d'un type dans tout un cours (par exemple les encadrés « À retenir »), chacun avec sa section ou son exercice, son rang et son empreinte. |
| `read_content_format` | La référence du format (`contracts/README.md`). |
| `list_terms` | Les termes d'une UE, filtrables par cours et par type. |
| `read_term` | Un terme aux clés de `termes.json`, et sa définition en Markdown. |
| `list_tools` | Les outils, avec les UE où ils servent. |
| `read_tool` | Un outil aux clés de `commandes.json`, la liste de ses commandes et sa fiche en Markdown. |
| `read_commands` | Toutes les commandes d'un outil, aux clés de `commandes.json`. |
| `list_exercise_answers` | Les réponses données aux exercices et aux QCM d'un cours : brouillons, tentatives validées, dates et notes. |
| `read_exercise_answer` | Une réponse, en Markdown, avec ses corrections et ses blocs numérotés ; pour un QCM, les cases cochées et les choix attendus. Lecture seule. |
| `correct_exercise_answer` | Corrige une réponse validée à un exercice : blocs de correction (« Correction de Claude »), erreurs soulignées ou surlignées, note sur 20. La réponse elle-même ne change pas ; un nouvel appel remplace les corrections précédentes de Claude, pas celles de l'utilisateur. |
| `view_image` | Une image d'un contenu (cours, réponse, terme, document de projet), à partir de son adresse dans le Markdown. |
| `search` | La recherche de l'interface : cours, définitions, acronymes, fichiers, outils, commandes. |
| `list_projects` | Les projets du module Modélisation, archivés compris. |
| `read_project` | Un projet et ce qu'il contient, sans le contenu : documents, schémas, pièces jointes, résumé du modèle de données. |
| `read_project_document` | Un document d'un projet en Markdown, avec sa révision. |
| `read_project_attachment` | Le texte d'une pièce jointe d'un projet (texte, PDF, Word, Excel, PowerPoint, OpenDocument), par tranches. |
| `read_project_diagram` | Un schéma d'un projet (schéma libre ou diagramme UML) : formes, liens, mode et révision. |
| `read_project_model` | Le modèle de données d'un projet : dictionnaire, MCD, révision et alertes des vérifications. |
| `read_project_mld` | Le MLD d'un projet, calculé à partir de son MCD. |
| `replace_section` | Remplace une section d'un document par du Markdown, sans toucher au reste. |
| `insert_section` | Insère une section après une autre, ou à la fin du document. |
| `delete_section` | Supprime une section et ses sous-sections. |
| `replace_block` | Remplace un seul bloc d'une section, ou de l'énoncé ou du corrigé d'un exercice, désigné par son rang et son empreinte. |
| `insert_block` | Insère des blocs après un bloc désigné, ou en tête. |
| `delete_block` | Supprime un seul bloc. Titres, QCM et exercices ne se retouchent pas ainsi. |
| `edit_diagram` | Retouche un schéma par opérations : ajouter, changer ou retirer une forme ou un lien, sans le réécrire. |
| `edit_blocks` | Plusieurs retouches de blocs d'un même document en un appel : tout ou rien, une seule révision et une seule version gardée. |
| `create_course` | Crée un cours dans une UE, à la suite des autres, avec son texte en Markdown. |
| `set_course_document` | Pose en entier la fiche ou les exercices d'un cours : les crée, ou les remplace. |
| `add_exercises` | Ajoute des QCM ou des exercices à la fin des exercices d'un cours, créés s'il n'en a pas. |
| `set_exercise_solution` | Remplace le corrigé d'un exercice désigné par sa clé, sans toucher à son énoncé. |
| `create_project` | Crée un projet de modélisation vide. |
| `update_project` | Renomme ou décrit un projet. |
| `create_project_document` | Crée un document dans un projet, avec son texte en Markdown s'il est donné. |
| `set_project_document` | Change le titre d'un document de projet, ou remplace tout son texte, sur la révision lue. |
| `create_project_diagram` | Crée un schéma vide dans un projet : schéma libre, diagramme de cas d'utilisation ou diagramme de classes. |
| `edit_project_diagram` | Retouche un schéma d'un projet par opérations (formes et liens), toutes ou aucune, sur la révision lue. |
| `edit_project_model` | Retouche le dictionnaire et le MCD d'un projet par opérations, toutes ou aucune, sur la révision lue. |
| `list_tests` | Liste les tests d'une UE, avec leur nombre de QCM et d'exercices et le total de leurs points et la dernière note. |
| `read_test` | Rend un test en entier, bonnes réponses et corrigés compris, avec les points de chaque partie et la liste de ses copies. |
| `create_test` | Crée un test dans une UE, avec ses QCM, ses exercices et leurs points, ou vide : un entraînement, ou un examen à durée limitée (deux heures par défaut). |
| `set_test_content` | Pose en entier le contenu d'un test et ses points, à la place de celui qu'il a. Refusé dès qu'une copie est commencée. |
| `read_test_paper` | Une copie d'un test : énoncés, corrigés, réponses aux blocs numérotés, cases cochées, points obtenus et commentaire. |
| `correct_test_paper` | Corrige une copie rendue : annotations et points des exercices, commentaire d'ensemble. Les réponses et les points des QCM ne changent pas ; la note sur 20 se calcule seule. |
| `read_test_review` | Le bilan d'une UE : ce qui est fragile, les notions à retravailler, et sa date. |
| `write_test_review` | Écrit le bilan d'une UE, à la place du précédent, qui n'est pas gardé. |
| `upload_test_image` | Enregistre un schéma SVG, assaini, dans un test et rend l'adresse à écrire dans le Markdown. |
| `upload_course_image` | Enregistre un schéma SVG, assaini, dans un cours et rend l'adresse à écrire dans le Markdown. |

Une écriture est refusée si le cours a changé depuis la révision lue, s'il est ouvert dans
l'éditeur, ou si elle ferait perdre des réponses déjà enregistrées (exercice renommé ou retiré,
QCM déplacé). Avant chaque écriture, l'état du cours est gardé : il se retrouve sous « Avant une
modification par l'IA » dans les versions du cours.

Un cours créé par l'IA n'a pas d'état d'avant : il n'a pas d'instantané, et se supprime dans
l'application. Le texte d'un cours existant ne se pose pas en entier : il se modifie section par
section. L'IA ne peut supprimer ni cours, ni UE, ni fichier.

Un document de projet se modifie sur la révision lue : l'écriture est refusée s'il a changé
depuis. Son état d'avant se retrouve dans ses versions (icône « Versions précédentes » du
document), d'où il se restaure. L'IA ne peut ni archiver ni supprimer un projet, ni supprimer
un document.

Le modèle de données d'un projet se retouche de même sur la révision lue. L'IA modifie ce que
dit le modèle (données, entités, associations, liens), pas ce qui est dessiné : ni les vues du
MCD, ni la disposition du MLD. Un élément qu'elle ajoute n'apparaît dans aucune vue tant qu'il
n'y est pas posé à la main. L'état d'avant, vues comprises, se retrouve dans les versions du
modèle (icône « Versions précédentes » du dictionnaire et du MCD).

Un schéma d'un projet, diagramme UML compris, se retouche lui aussi sur la révision lue, par
les opérations de `edit_diagram` (ajouter, changer ou retirer une forme ou un lien). Une forme
ajoutée sans place est posée sous le dessin, sans déplacer les autres. Dans un diagramme de
classes, l'IA donne à une classe sa nature et ses membres (attributs et opérations), et à un
lien sa nature, ses multiplicités, ses rôles et son sens de parcours ; une classe prend
d'elle-même la hauteur de ses membres. L'état d'avant se
retrouve dans les versions du schéma (icône « Versions précédentes » de sa carte, sur la page
du projet), d'où il se restaure. L'IA ne peut ni renommer ni supprimer un schéma.

Le texte d'une pièce jointe est extrait à la demande, sans rien enregistrer : fichiers texte,
PDF, `.docx`, `.xlsx`, `.pptx`, `.odt`, `.ods`, `.odp`. Seul le texte est rendu, par tranches de
50 000 caractères au plus. Un PDF scanné (sans texte), un format ancien (`.doc`, `.xls`,
`.ppt`) ou un fichier abîmé sont refusés avec leur raison. Un PDF n'est lu que sur ses 500
premières pages, et un document bureautique que si son contenu décompressé tient en 50 Mo.

Un schéma envoyé par l'IA passe par le même assainissement que les images de l'éditeur. Tant
qu'aucune écriture ne le place dans un document, il est effacé au prochain enregistrement du
cours ; l'envoi est refusé pendant que le cours est ouvert dans l'éditeur. Seul le SVG est
accepté : les PNG et JPEG viennent avec les documents sources (8.6).

## Révoquer l'accès

Écran Administration → « Révoquer l'accès » : le jeton cesse aussitôt de fonctionner. Créer un
nouveau jeton révoque aussi le précédent ; il faut alors mettre à jour l'en-tête du connecteur.

## À savoir

- Le jeton est conservé par Anthropic dans la configuration du connecteur. Toute conversation
  où le connecteur est activé peut appeler les outils.
- Le jeton ne donne accès qu'au serveur MCP : ni au reste de l'API, ni au compte, ni à l'export.
- L'écran Administration affiche la date de dernière utilisation du jeton.

## Essayer en local

Avec l'API lancée sur le poste, un client MCP local (Claude Code, par exemple) joint
`http://localhost:3000/api/mcp` avec le même en-tête.
