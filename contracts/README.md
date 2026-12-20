# Contrats partagés

## Contenu d'un cours

`course-content.example.json` est un cours d'exemple qui utilise tous les blocs, marques et attributs
produits par l'éditeur. Il est testé des deux côtés :

- le front vérifie que l'éditeur le relit et le réécrit à l'identique (`course-extensions.spec.ts`) ;
- l'API vérifie que sa liste blanche l'accepte (`validate-content.spec.ts`).

Ajouter un bloc à l'éditeur impose donc de l'ajouter ici, puis à la liste blanche de l'API.

`exercises-content.example.json` joue le même rôle pour les exercices d'un cours : c'est le seul
document où se placent les QCM et les exercices. L'API l'accepte comme exercices, et le refuse
comme texte de cours.

L'attribut `id` d'un titre (huit lettres minuscules ou chiffres) désigne sa section et ne change pas
quand le titre est renommé. L'éditeur l'attribue à la création du titre ; l'API en donne un à tout
titre qui n'en a pas (import d'un paquet, écriture de l'IA). Il ne s'écrit pas dans le Markdown.

L'attribut `pinned` (paragraphe, listes, citation, bloc de code, tableau, image, encadré) date de
l'ancienne fiche de révision, calculée à partir des blocs épinglés. Il n'a plus d'effet, mais reste
accepté : les cours déjà enregistrés le portent. La fiche de révision est désormais un document
rédigé à part (voir « Fiche de révision »).

## Paquet de cours

Un paquet de cours est une archive `.zip` qui contient :

- `cours.md` : le cours en Markdown, dont `cours.example.md` montre toutes les constructions acceptées ;
- `images/` : un fichier par figure du cours (`fig-01.svg`, `fig-02.png`…) ou d'une définition
  (`def-commutation-01.svg`…), en SVG, PNG ou JPEG ;
- `fiche.md` (facultatif) : la fiche de révision du chapitre (voir « Fiche de révision ») ;
- `exercices.md` (facultatif) : les exercices du chapitre, QCM compris (voir « Exercices du
  chapitre ») ;
- `termes.json` (facultatif) : les termes du chapitre (définitions et acronymes), rangés dans
  l'UE du chapitre.
- `commandes.json` (facultatif) : les outils et les commandes appris dans le chapitre (voir
  « Outils et commandes »).
- `sources/` (facultatif) : les documents qui ont servi à rédiger le cours (voir « Documents
  sources »).

Règles de `cours.md` :

- un en-tête entre deux lignes `---`, avec `ue` (code de l'UE), `titre` et `ordre` ;
- le chapitre est reconnu par son `titre` dans l'UE, sans tenir compte de la casse : réimporter
  un paquet de même titre propose de remplacer le chapitre, qui garde sa place ;
- `ordre` ne sert qu'à placer un nouveau chapitre : il prend ce rang parmi ceux de l'UE (la fin
  si le rang dépasse leur nombre) et les suivants reculent. L'ordre se change ensuite en faisant
  glisser les cours dans la liste ;
- des titres de niveau 2 à 5 (`##` à `#####`) ; le niveau 1 est réservé au titre du chapitre ;
- un encadré est une citation dont la première ligne est son marqueur : `[!retenir]`, `[!change]`,
  `[!attention]`, `[!definition]`, `[!savoir]`, `[!noter]` ou `[!astuce]` (voir « Encadrés ») ;
- une image est seule dans son paragraphe : `![texte alternatif](images/fig-01.svg "Légende")` ;
- un schéma dessiné dans l'application est un bloc de code de langage `schema` (voir « Schéma ») ;
- le HTML n'est pas interprété : il reste du texte.

### Encadrés

| Marqueur | Libellé affiché | À utiliser pour |
|---|---|---|
| `[!retenir]` | À retenir | L'essentiel d'une section, ce qu'il faut savoir par cœur. |
| `[!change]` | Ce qui a changé | Une évolution par rapport au support d'origine ou à une ancienne pratique. |
| `[!attention]` | Attention | Un piège, une confusion fréquente, une erreur à éviter. |
| `[!definition]` | Définition | La définition d'une notion, à l'endroit où le cours l'introduit. |
| `[!savoir]` | À savoir | Une information utile autour du sujet : contexte, ordre de grandeur, usage courant. Elle éclaire le cours sans être à apprendre par cœur. |
| `[!noter]` | À noter | Une précision ou une nuance sur ce qui vient d'être dit : cas particulier, limite, convention d'écriture. |
| `[!astuce]` | Astuce | Un moyen pratique : raccourci, moyen mnémotechnique, méthode pour aller plus vite ou éviter une erreur. |

```markdown
> [!definition]
> Un **processus** est un programme en cours d'exécution, avec son contexte.
```

- le libellé (« Définition ») est affiché par l'application : il ne s'écrit pas dans l'encadré ;
- un encadré « Définition » pose la notion dans le fil du cours ; il ne crée pas d'entrée dans les
  termes de l'UE. La notion qui mérite d'y figurer est aussi listée dans `termes.json` ;
- le terme défini s'écrit en gras à sa première mention dans l'encadré.
- choisir le type par ce que l'encadré apporte au lecteur : « À retenir » pour ce qui doit être su,
  « Attention » pour ce qui fait se tromper, « À savoir » pour ce qui informe, « À noter » pour ce
  qui précise, « Astuce » pour ce qui aide à faire. Un encadré reste court : il ne remplace pas le
  texte du cours, et une page n'en aligne pas plusieurs à la suite.

### Diaporama

Un diaporama montre un déroulement image par image. Dans le cours, il apparaît par sa première
image ; un clic ouvre une fenêtre où l'on passe d'une étape à l'autre, l'explication de chaque
étape sous son image.

À utiliser quand le support d'origine déroule un mécanisme sur une suite d'images presque
identiques, où seul un état change : exécution d'une instruction dans l'unité centrale, échange de
trames, évolution d'une pile ou d'une table. Ne pas en faire pour deux ou trois figures
indépendantes, ni pour remplacer un texte : les figures ordinaires suffisent.

```markdown
> [!diaporama] Exécution d'une instruction
>
> ![Unité centrale, état initial](images/etape-01.svg "Étape 1 : état initial")
>
> Le **compteur ordinal** contient l'adresse de la prochaine instruction.
>
> ![Unité centrale, lecture](images/etape-02.svg "Étape 2 : lecture de l'instruction")
>
> L'adresse passe sur le bus d'adresses :
>
> - la mémoire répond ;
> - le registre d'instruction est chargé.
```

- le diaporama s'écrit comme un encadré, avec le marqueur `[!diaporama]`, suivi sur la même ligne
  de son titre (facultatif, 200 caractères au plus) ;
- une ligne `>` vide sépare le marqueur de la première image, et chaque bloc du suivant ;
- chaque image ouvre une étape : elle est seule dans son paragraphe, comme toute figure. Sa légende
  (entre guillemets) est le titre de l'étape ; son texte alternatif décrit ce que montre l'image ;
- ce qui suit l'image, jusqu'à l'image suivante, est l'explication de l'étape : des paragraphes et
  des listes, avec gras, italique, code en ligne et liens. Pas de tableau, de bloc de code,
  d'encadré ni de titre dans une étape ;
- le diaporama commence par une image : aucun texte entre le marqueur et elle ;
- 60 étapes au plus ; chaque image est un fichier du dossier `images/`, aux mêmes formats et
  limites que les autres ;
- toutes les images d'un diaporama ont les mêmes dimensions et le même cadrage : d'une étape à
  l'autre, seul ce qui change doit bouger. Les redessiner en SVG à partir d'un même gabarit est le
  plus sûr ;
- un diaporama se place au premier niveau du cours ou de la fiche : pas dans un encadré, une
  liste ou un tableau.

### QCM

Un QCM se fait dans les exercices du chapitre : chaque question montre ses choix, à cocher. Un clic
sur « Valider » corrige toutes les questions, dit lesquelles sont justes et affiche l'explication de
chacune.

À utiliser pour tout QCM du support d'origine. Il s'écrit dans `exercices.md`, jamais dans
`cours.md` ni dans `fiche.md` (voir « Exercices du chapitre »). Le corrigé n'est plus un tableau à
part : la bonne réponse et sa justification s'écrivent avec la question.

```markdown
> [!qcm] Autour des processus
>
> 1. Un processus est :
>    - [x] la dynamique de l'exécution d'un programme
>    - [ ] un programme exécutable
>    - [ ] un logiciel
>
>    Un programme n'est que du code rangé sur disque ; le **processus** est ce programme en
>    cours d'exécution, avec son état.
>
> 2. Une ressource critique :
>    - [ ] est une ressource qui peut être partagée entre plusieurs processus
>    - [x] est une ressource qui ne peut pas être partagée entre plusieurs processus
>    - [x] est une ressource à un seul point d'accès
>    - [x] est une ressource accédée en exclusion mutuelle
>
>    Les trois dernières formulations disent la même chose : un seul processus à la fois.
```

- le QCM s'écrit comme un encadré, avec le marqueur `[!qcm]`, suivi sur la même ligne de son titre
  (facultatif, 200 caractères au plus) ;
- une ligne `>` vide sépare le marqueur de la liste, puis chaque question de la suivante ;
- le QCM est une liste numérotée : chaque élément est une question, 50 au plus. Rien d'autre que
  cette liste dans le QCM ;
- une question commence par son énoncé, mot pour mot celui du support : un ou plusieurs
  paragraphes, des listes, un bloc de code ou une image, indentés sous le numéro ;
- viennent ensuite ses choix : une liste à puces dont chaque élément commence par `[x]` (bonne
  réponse) ou `[ ]` (mauvaise réponse), suivi d'une espace et du texte du choix, sur une ligne.
  De 2 à 10 choix, dont au moins une bonne réponse ; le texte d'un choix accepte gras, italique,
  code en ligne et liens ;
- ce qui suit les choix, dans le même élément numéroté, est l'explication : pourquoi la ou les
  bonnes réponses sont justes, et si utile pourquoi les autres sont fausses. Elle garde la longueur
  et la richesse d'un corrigé rédigé : paragraphes, listes, tableaux, blocs de code, images,
  citations et encadrés, indentés sous le numéro comme l'énoncé. Seuls un titre, un diaporama et
  un autre QCM y sont refusés. Elle est facultative mais attendue ;
- toutes les questions se présentent avec des cases à cocher, qu'elles aient une ou plusieurs
  bonnes réponses : rien n'indique combien il y en a. Si le support le précise (« une seule
  réponse », « plusieurs réponses possibles »), l'écrire dans l'énoncé. Une question est juste
  quand les choix cochés sont exactement les bonnes réponses ;
- ne pas écrire « Question 1 : » dans l'énoncé : l'application numérote les questions ;
- un QCM se place au premier niveau de `exercices.md` : pas dans un encadré, une liste ou un
  tableau.

### Exercice

Un exercice se fait dans une fenêtre : l'énoncé à gauche, la réponse à droite. Dans les exercices
du chapitre, on ne voit que son énoncé ; son corrigé reste caché tant que la réponse n'est pas
validée, puis s'affiche à côté d'elle.

À utiliser pour chaque exercice du support d'origine qui n'est pas un QCM. Il s'écrit dans
`exercices.md`, jamais dans `cours.md` ni dans `fiche.md` (voir « Exercices du chapitre »). Le
corrigé n'est plus dans une section « Corrigés » à part : il s'écrit avec son exercice.

```markdown
> [!exercice] Exercice 1 : ordonnancement
>
> On considère trois processus, soumis dans l'ordre P1, P2, P3.
>
> | Processus | Temps d'exécution |
> |-----------|-------------------|
> | P1        | 3                 |
> | P2        | 2                 |
> | P3        | 1                 |
>
> **Question 1.** Dessinez l'ordonnancement FIFO.
>
> **Question 2.** Donnez le temps de réponse moyen.
>
> > [!corrige]
> > **La méthode.** Dresser la file des processus prêts, puis dessiner le diagramme de Gantt.
> >
> > | Processus | 0   | 1   | 2   | 3   | 4   | 5   |
> > |-----------|-----|-----|-----|-----|-----|-----|
> > | P1        | [x] | [x] | [x] | [ ] | [ ] | [ ] |
> > | P2        | [ ] | [ ] | [ ] | [x] | [x] | [ ] |
> > | P3        | [ ] | [ ] | [ ] | [ ] | [ ] | [x] |
> >
> > Temps de réponse : 3, 5 et 6, soit une moyenne de **4,67**.
```

- l'exercice s'écrit comme un encadré, avec le marqueur `[!exercice]`, suivi sur la même ligne de
  son titre (200 caractères au plus). Donner à chaque exercice du chapitre un titre différent,
  et le garder d'un paquet à l'autre : c'est par lui que l'application retrouvera plus tard les
  réponses déjà données, après un réimport ;
- une ligne `>` vide sépare le marqueur de l'énoncé, puis chaque bloc du suivant ;
- l'énoncé reprend celui du support, mot pour mot : paragraphes, listes, tableaux, grilles à
  cocher, blocs de code, images, citations, encadrés. Ses questions s'écrivent en gras en tête de
  paragraphe (`**Question 1.**`), pas en titres : un titre est refusé dans un exercice ;
- le corrigé est un encadré `[!corrige]` imbriqué (`> >`), placé en dernier dans l'exercice. Il
  accepte les mêmes blocs que l'énoncé, et garde la longueur d'un corrigé rédigé : la méthode, le
  raisonnement pas à pas, le résultat. Un chronogramme s'y écrit en grille à cocher ;
- un seul corrigé par exercice, et rien après lui. Un exercice sans `[!corrige]` est accepté :
  son corrigé reste à rédiger dans l'application ;
- un `[!corrige]` hors d'un exercice fait refuser le paquet ;
- un exercice se place au premier niveau de `exercices.md` : pas dans un encadré, une liste
  ou un tableau, ni dans un QCM ou un autre exercice.

### Grille à cocher

Une grille à cocher est un tableau dont la première ligne et la première colonne nomment les
colonnes et les lignes, et dont toutes les autres cellules sont des cases, remplies ou vides. Dans
le cours, une case remplie est une cellule colorée : plusieurs cases remplies à la suite dessinent
une barre.

À utiliser pour un chronogramme ou un diagramme de Gantt (un processus par ligne, une unité de
temps par colonne), une table de vérité, une matrice de droits ou d'allocation : partout où la
réponse tient en « oui / non » par case. Ne pas en faire pour un tableau qui porte du texte ou des
nombres dans son corps.

```markdown
| Processus | 0   | 1   | 2   | 3   | 4   | 5   |
|-----------|-----|-----|-----|-----|-----|-----|
| P1        | [x] | [x] | [x] | [ ] | [ ] | [ ] |
| P2        | [ ] | [ ] | [ ] | [x] | [x] | [ ] |
| P3        | [ ] | [ ] | [ ] | [ ] | [ ] | [x] |
```

- c'est un tableau Markdown ordinaire : il devient une grille quand, sous la ligne d'en-tête,
  chaque cellule après la première colonne vaut exactement `[x]` (case remplie) ou `[ ]` (case
  vide, avec une espace entre les crochets) ;
- la première colonne nomme chaque ligne ; la ligne d'en-tête nomme chaque colonne (sa première
  cellule nomme la première colonne, ou reste vide) ;
- une seule cellule du corps qui porte autre chose (du texte, un nombre, rien du tout) et le
  tableau reste un tableau ordinaire, où `[x]` s'affiche tel quel ;
- garder des en-têtes de colonne courts (un nombre, une lettre) : les colonnes ont toutes la même
  largeur. 60 colonnes au plus pour rester lisible ;
- une grille n'a qu'un état par case. Pour distinguer plusieurs états (prêt, élu, bloqué), faire
  une ligne par état, ou une grille par état ;
- une grille se place partout où un tableau est accepté, y compris dans l'explication d'une
  question de QCM.

### Exercices du chapitre

`exercices.md` rassemble les exercices du chapitre : c'est un document à part, comme la fiche de
révision. Dans l'application, il s'ouvre par le bouton « Exercices » du cours.
`exercices.example.md` en montre la forme.

- pas d'en-tête : le fichier commence directement par son contenu ; il est rattaché au chapitre de
  `cours.md` ;
- **c'est le seul fichier où s'écrivent les QCM (`[!qcm]`) et les exercices (`[!exercice]`)**. Un
  QCM ou un exercice dans `cours.md` ou dans `fiche.md` fait refuser tout le paquet. `cours.md` n'a
  donc plus de sections « Exercices » ni « Corrigés » ;
- y mettre tous les exercices du support d'origine, énoncés mot pour mot, chacun avec son corrigé ;
- autour des QCM et des exercices, les mêmes constructions que `cours.md` : titres de niveau 2 à 5
  pour ranger les séries (« 1. QCM », « 2. Exercices »), paragraphes de consigne, listes,
  tableaux, grilles à cocher, blocs de code, encadrés, images ;
- une image s'écrit comme dans le cours, et son fichier est dans le dossier `images/` du paquet. Le
  préfixe `exo-` évite toute collision avec les figures du cours ;
- les exercices ont leurs propres titres et leur propre sommaire ;
- un `exercices.md` vide, invalide, ou qui référence une image absente fait refuser tout le
  paquet.

Ce que fait l'import :

- un paquet avec `exercices.md` crée les exercices du chapitre, ou remplace ceux qui existent ;
- un paquet sans `exercices.md` ne touche pas aux exercices du chapitre : réimporter le cours seul
  les garde ;
- les réponses déjà enregistrées restent attachées au chapitre. Celles d'un exercice se retrouvent
  tant que son titre ne change pas ; celles d'un QCM tiennent à son rang parmi les QCM du fichier
  (le premier, le deuxième…) : garder le même ordre d'un paquet à l'autre ;
- les exercices se retouchent dans l'application, avec le même éditeur que le cours ;
- le Markdown collé, sans paquet, ne transporte pas d'exercices.

`exercices.example.md` est lu par les tests de l'API (`exercise-from-blocks.spec.ts`).

### Fiche de révision

`fiche.md` est la fiche de révision du chapitre : un document à part, rédigé pour réviser, et non
un extrait du cours. `fiche.example.md` en montre la forme.

- pas d'en-tête : le fichier commence directement par son contenu ; la fiche est rattachée au
  chapitre de `cours.md` ;
- mêmes constructions que `cours.md` : titres de niveau 2 à 5, paragraphes, listes, tableaux, blocs
  de code, citations, encadrés (`[!retenir]`, `[!change]`, `[!attention]`, `[!definition]`),
  images ;
- une image s'écrit comme dans le cours, seule dans son paragraphe, et son fichier est dans le
  dossier `images/` du paquet : `![Texte alternatif](images/fiche-01.svg "Légende")`. Le préfixe
  `fiche-` évite toute collision avec les figures du cours ; un même fichier peut servir au cours
  et à la fiche ;
- la fiche a ses propres titres et son propre sommaire : elle ne reprend pas forcément le plan du
  cours. Elle va à l'essentiel — définitions, schémas de synthèse, tableaux comparatifs, méthodes,
  pièges — sans renvoyer au cours pour être comprise ;
- un `fiche.md` vide, invalide, ou qui référence une image absente fait refuser tout le paquet.

Ce que fait l'import :

- un paquet avec `fiche.md` crée la fiche du chapitre, ou remplace celle qui existe (ses anciennes
  images sont supprimées) ;
- un paquet sans `fiche.md` ne touche pas à la fiche du chapitre : réimporter le cours seul garde
  la fiche déjà en place ;
- la fiche se relit par le bouton « Fiche de révision » du cours et se retouche dans l'application,
  avec le même éditeur que le cours ;
- le Markdown collé, sans paquet, ne transporte pas de fiche.

`fiche.example.md` est importé par les tests de l'API (`course-imports.e2e-spec.ts`).

### Documents sources

Chaque cours a, dans les fichiers de son UE, un dossier à son nom. Le paquet y dépose les
documents qui ont servi à rédiger le cours : supports fournis (PDF, diaporama, document Word),
sujets, annexes. Ils y restent consultables à côté du cours réécrit.

- Les placer dans le dossier `sources/` du paquet, directement dedans : un sous-dossier fait
  refuser le paquet.
- Y mettre les documents d'origine tels qu'ils ont été fournis, sous leur nom d'origine, sans les
  convertir ni les renommer. Ne pas y remettre `cours.md`, `fiche.md`, `exercices.md` ni les figures
  de `images/`.
- Un nom de fichier ne contient ni « / », ni « \ », ni caractère de contrôle, et fait 255
  caractères au plus. Tous les formats sont acceptés : un document source n'est jamais affiché
  ni exécuté par l'application, seulement téléchargé.
- Le paquet entier, sources comprises, fait 50 Mo au plus une fois décompressé et 500 fichiers
  au plus. Un support trop lourd est laissé hors du paquet, à déposer à la main dans le dossier
  du cours.
- Au réimport d'un chapitre, un document de même nom (sans tenir compte de la casse) est
  remplacé ; les autres documents du dossier sont gardés, y compris ceux déposés à la main.
- Le dossier porte le titre du chapitre (`titre` de l'en-tête) : il est créé à l'import et suit
  le titre si le cours est renommé. Il n'y a rien à déclarer dans `cours.md`.

### Renvois vers une section

En lecture, l'application rend cliquable un renvoi vers une section du même cours. Il n'y a
aucune syntaxe à écrire : il suffit de rédiger le renvoi comme ci-dessous.

- Les titres portent leur numéro au début de leur texte : `## 3. Ordonnancement`,
  `### 3.4 Tourniquet`. Un titre sans numéro ne peut pas être la cible d'un renvoi.
- Dans le texte, le numéro est précédé de l'un de ces mots : « section », « § », « partie »,
  « chapitre », « voir », « cf. », « réf. » (au singulier ou au pluriel, avec ou sans majuscule).
  Exemples : « voir section 3.4 », « cf. 3.4 », « (réf. 3.4) », « § 3.4 », « sections 3.4 et 3.5 ».
- Le numéro cité est exactement celui du titre : « 3.4 » mène au titre qui commence par « 3.4 ».
  S'il ne correspond à aucun titre du cours, le texte reste du texte.
- Un numéro sans l'un de ces mots devant lui n'est pas un renvoi (« 3.4 GHz », « version 2.1 »).
  Rien n'est reconnu dans les titres ni dans le code.
- Un renvoi ne désigne qu'une section du même cours. Pour citer un autre chapitre, écrire son
  titre plutôt que « chapitre 3 », qui mènerait à la section 3 du cours en cours de lecture.

### Termes cliquables dans le texte

En lecture, l'application rend cliquable, dans le texte du cours, chaque terme de l'UE du
cours : un clic ouvre sa définition complète. Il n'y a aucune syntaxe à écrire, et le terme n'a
pas besoin de venir du même paquet : il suffit qu'il appartienne à la même UE. Un terme d'une
autre UE n'est pas reconnu.

- Le terme est reconnu par son `libelle`, en mot entier : écrire dans le cours le libellé tel
  qu'il figure dans `termes.json`. « processus » est reconnu pour le libellé « Processus » ;
  un pluriel ou une autre forme (« ordonnanceurs » pour « Ordonnanceur ») ne l'est pas.
- Une définition est reconnue sans tenir compte des majuscules ; un acronyme l'est avec ses
  majuscules exactes (« PCB », pas « pcb »).
- Quand deux libellés se recouvrent, le plus long l'emporte (« commutation de contexte » plutôt
  que « contexte »).
- Rien n'est reconnu dans les titres ni dans le code.

### Les termes appartiennent à l'UE du chapitre

Il n'y a pas de dictionnaire ni de glossaire commun à toutes les UE : chaque terme appartient à
une UE, celle du `ue` de l'en-tête de `cours.md`. Le même libellé peut donc exister dans deux UE
avec deux définitions différentes (« PID » en systèmes et en automatique).

- Rédiger chaque définition pour l'UE du chapitre, sans chercher à couvrir le sens que le terme
  a dans une autre matière.
- Lister dans `termes.json` tout terme utile au chapitre, même s'il a déjà été défini dans le
  paquet d'une autre UE : il n'y est pas visible depuis celle-ci.
- Un terme déjà défini dans un autre chapitre de la même UE n'a pas à être répété : il est
  reconnu dans le texte, et le répéter le signalerait comme doublon.

Règles de `termes.json`, dont `termes.example.json` montre les quatre formes d'entrée
(définition, acronyme défini, acronyme seul, définition riche) :

- une liste de 500 entrées au plus, chacune avec `type` (`definition` ou `acronyme`) et `libelle` ;
- `forme_developpee` est obligatoire pour un acronyme et interdite pour une définition ;
- `definition` est du Markdown de 10 000 caractères au plus, avec les mêmes constructions que
  `cours.md`, images comprises ; elle est obligatoire pour une définition, facultative pour un
  acronyme ;
- toute autre clé est refusée, ainsi que deux entrées de même type et de même libellé ;
- un terme déjà présent dans l'UE du chapitre (même type, même libellé sans tenir compte de la
  casse) est signalé à l'aperçu. Par défaut il est laissé tel quel ; en cochant « Remplacer leur
  définition par celle du paquet », sa définition, sa forme développée et ses images sont
  remplacées par celles du paquet, et il est rattaché au cours importé. Son libellé ne change pas.

### Définition riche

Une définition (ou la définition d'un acronyme) peut être un mini-cours : paragraphes, listes,
tableaux, blocs de code, citations, encadrés `[!retenir]`, `[!change]`, `[!attention]`, `[!definition]`, titres de
niveau 2 à 5, et images. Dans le JSON, les sauts de ligne du Markdown s'écrivent `\n` et un bloc
est séparé du suivant par une ligne vide (`\n\n`).

Un schéma ou une image s'insère comme dans `cours.md` :

```markdown
![Texte alternatif](images/def-commutation-01.svg "Légende facultative")
```

- l'image est seule dans son paragraphe ;
- son fichier est dans le dossier `images/` du paquet, avec ceux du cours. Le nom est libre
  (lettres sans accent, chiffres, `.`, `_`, `-`) ; le préfixe `def-` suivi du terme évite toute
  collision avec les figures du cours ;
- formats SVG, PNG ou JPEG, 5 Mo au plus par image ; un SVG est assaini à l'import (scripts et
  contenus externes retirés) ;
- une image référencée mais absente du paquet, ou d'un format refusé, fait refuser tout le paquet
  avec un message qui nomme le terme et le fichier ;
- un même fichier peut servir au cours et à une ou plusieurs définitions : chacun en reçoit sa copie ;
- les images d'un terme déjà présent dans l'application ne sont importées que si l'on demande le
  remplacement de sa définition ; ses anciennes images sont alors supprimées.

Un paquet sans image de définition reste valide : rien n'est à changer dans les paquets existants.
Le Markdown collé, sans paquet, ne transporte toujours ni image ni terme.

`termes.example.json` est lu par les tests de l'API (`parse-terms.spec.ts`,
`course-imports.e2e-spec.ts`).

`cours.example.md` est importé par les tests de l'API (`markdown-to-content.spec.ts`,
`course-imports.e2e-spec.ts`).

## Outils et commandes

`commandes.json` décrit les outils (bash, Cisco IOS, git…) et les commandes apprises. Il s'importe
de deux façons :

- dans un paquet de cours, à côté de `cours.md` : ses commandes sont rattachées au chapitre importé ;
- seul, par le bouton « Importer » de la page Outils : rien n'est rattaché à un cours.

`commandes.example.json` montre toutes les clés acceptées. Le fichier est une liste d'outils :

| Clé d'un outil | Rôle |
|---|---|
| `outil` | Nom de l'outil, requis (100 caractères au plus). |
| `presentation` | Une phrase (300 caractères au plus). |
| `fonctionnement` | Fiche en Markdown, comme un cours (titres `##` à `#####`, listes, tableaux, code, encadrés), **sans image**, 20 000 caractères au plus. |
| `modes` | Liste de `{ "nom", "invite", "entree" }` : modes d'un terminal, dans l'ordre où on les traverse. |
| `declinaisons` | Liste de noms : variantes de l'outil (`"bash"`, `"zsh"`). |
| `commandes` | Liste des commandes (300 au plus). |

| Clé d'une commande | Rôle |
|---|---|
| `nom` | Requis, unique dans l'outil sans tenir compte de la casse (`"ping"`, `"show ip route"`). |
| `description` | Une phrase (300 caractères au plus). |
| `syntaxe` | Forme générale : entre crochets ce qui est facultatif, entre chevrons ce qu'il faut fournir (`ping [-c <nombre>] <hôte>`). |
| `mode` | Nom d'un des `modes` de l'outil où la commande se tape. |
| `declinaisons` | Déclinaisons où la commande existe ; absent : toutes. |
| `themes` | Étiquettes libres (10 au plus, 40 caractères chacune). |
| `notes` | Texte libre (5 000 caractères au plus). |
| `options` | Liste de `{ "texte", "description", "declinaisons" }` ; seul `texte` est requis. |
| `exemples` | Liste de `{ "ligne", "explication", "sortie" }` ; seule `ligne` est requise. `sortie` est ce que le terminal répond. |

Règles :

- un `mode` ou une déclinaison cités par une commande ou une option doivent être déclarés dans
  `modes` et `declinaisons` du même outil, même si l'outil existe déjà dans l'application ;
- une clé inconnue, un nom en double (outil dans le fichier, commande dans l'outil) ou un texte
  trop long font refuser tout le fichier — et tout le paquet de cours qui le contient — avec un
  message qui dit où : `commandes.json, outil 1, commande 2 : « nom » est requis.` ;
- la coloration (nom, options, valeurs à fournir) est calculée à l'affichage : le fichier ne
  contient que du texte.

Ce que fait l'import :

- un outil est reconnu par son nom, sans tenir compte de la casse. Absent, il est créé avec sa
  présentation, sa fiche, ses modes et ses déclinaisons. Déjà présent, sa présentation et sa fiche
  ne sont pas touchées ; seuls les modes et les déclinaisons qui lui manquent sont ajoutés ;
- une commande est reconnue par son nom dans son outil. Absente, elle est créée. Déjà présente,
  elle est laissée telle quelle, ou remplacée par celle du fichier si l'import le demande (case à
  cocher de l'aperçu) ; elle garde alors ses UE et ses cours ;
- dans un paquet de cours, toutes les commandes du fichier, nouvelles ou déjà présentes, sont
  rattachées au chapitre importé.

`commandes.example.json` est lu par les tests de l'API (`parse-commands.spec.ts`,
`command-imports.e2e-spec.ts`).

## Schéma

`diagram.example.json` est un schéma d'exemple, en mode libre, qui utilise toutes les formes et
toutes les propriétés du format. `diagram-merise.example.json` en est un en mode Merise : un
modèle conceptuel de données, avec une association réflexive et une identification relative.
`diagram-use-case.example.json` est un diagramme de cas d'utilisation UML : acteurs, cas rangés
dans la frontière du système, et un lien de chaque nature (association, inclusion, extension,
généralisation).
`diagram-class.example.json` est un diagramme de classes UML : une classe, une classe abstraite,
une interface et une énumération, avec leurs membres, et un lien de chaque nature.
`diagram-state.example.json` est un diagramme d'états-transitions UML : un état initial, deux
états dont un avec ses activités internes, un état final et leurs transitions.
L'API vérifie que sa liste blanche accepte les cinq (`validate-diagram.spec.ts`).

Dans un cours, un schéma est un bloc `diagram` : son attribut `diagram` porte le dessin dans ce
format et son contenu est la légende, comme pour une image. `course-content.example.json` en
contient un.

### Schéma en Markdown

Un schéma s'écrit comme un bloc de code de langage `schema`. Sa légende suit le mot `schema` sur
la ligne d'ouverture ; le corps est le schéma en JSON :

````markdown
```schema Figure 2 : élection et préemption
{
  "version": 1,
  "mode": "free",
  "nodes": [
    {"id":"pret","shape":"rounded","text":"Prêt","color":"teal"},
    {"id":"elu","shape":"rounded","text":"Élu","color":"blue"}
  ],
  "edges": [
    {"id":"election","source":"pret","target":"elu","label":"élection"},
    {"id":"preemption","source":"elu","target":"pret","routing":"orthogonal","dashed":true,"label":"préemption"}
  ]
}
```
````

Règles :

- **positions et tailles facultatives à l'écriture** : une forme peut être donnée sans `x`, `y`,
  `width` ni `height`. L'application estime la taille d'après le texte et place les formes. Si
  aucune forme n'a de position, toutes sont rangées de gauche à droite en suivant les liens. Si
  certaines en ont une, elles ne bougent pas et les autres sont posées sous le dessin. `x` et `y`
  se donnent ensemble ;
- le plus simple est donc de ne placer aucune forme et de laisser l'application faire : elle rend
  ensuite le schéma complet, avec ses positions, que l'on peut retoucher ;
- un lien n'a pas à donner son tracé : `routing: "orthogonal"` suffit pour un lien coudé, dont
  l'application calcule les coudes et les points d'attache à l'affichage. `points` ne sert qu'à
  garder des coudes posés à la main dans l'éditeur ;
- le texte d'une forme ne revient pas à la ligne tout seul : écrire `\n` là où il doit être coupé ;
- la légende tient sur la ligne d'ouverture, sans mise en forme ni accent grave ;
- un bloc `schema` dont le JSON est mal formé, ou sort du format décrit plus bas, fait refuser
  l'écriture, avec un message qui dit ce qui ne va pas ;
- à préférer à une image SVG pour tout schéma fait de boîtes et de flèches : il suit le thème de
  l'application et se retouche ensuite à la main.

Par le connecteur, un schéma se crée en insérant ce bloc (`insert_block`, ou dans le Markdown
d'une section ou d'un cours), se lit avec `read_blocks`, et se retouche sans le réécrire avec
`edit_diagram` : ajouter, changer ou retirer une forme ou un lien.

Le format ne dépend pas de la bibliothèque de dessin :

- `version` vaut 1 ; `mode` vaut `free` (schéma libre), `merise` (voir « Schéma Merise »),
  `use-case` (voir « Diagramme de cas d'utilisation »), `class` (voir « Diagramme de
  classes ») ou `state` (voir « Diagramme d'états-transitions ») ;
- `nodes` : les formes, dans leur ordre d'empilement (la dernière est au-dessus). Chacune a un
  `id` unique dans le schéma (lettres, chiffres, `-` et `_`, 40 caractères au plus), une `shape`
  (`rectangle`, `rounded`, `ellipse`, `diamond`, `cylinder`, `note`, `text`, `container`, `group`),
  une position `x`, `y` et une taille `width`, `height`. La position est celle du coin haut
  gauche, toujours absolue, même pour une forme placée dans une autre ;
- `text` est le texte de la forme ; `parent` désigne le conteneur (`container`, zone titrée) ou le
  groupe (`group`, qui ne dessine rien) qui la porte ;
- `edges` : les liens. Chacun a un `id`, une `source` et une `target`, qui sont des formes du
  schéma. `routing` vaut `straight` (par défaut) ou `orthogonal` (coudé) ; `startArrow` et
  `endArrow` donnent la pointe de chaque bout : `none` (aucune, par défaut au départ), `arrow`
  (flèche pleine, par défaut à l'arrivée), `open` (flèche ouverte), `triangle` (triangle vide),
  `diamond` (losange vide) ou `diamond-filled` (losange plein) ; `dashed` donne un trait pointillé ;
  `label` est l'étiquette ; `points` liste les points de passage posés à la main ;
- formes et liens acceptent `color` (`neutral` par défaut, `teal`, `blue`, `amber`, `purple`,
  `pink`, `green`), `strokeWidth` (1 par défaut, 2 ou 3) et `textSize` (`small`, `medium` par
  défaut, `large`). Une couleur est un nom : sa teinte dépend du thème.

Toute autre propriété fait refuser le schéma. Limites : 500 formes, 1000 liens, 1000 caractères
par texte, 200 par étiquette, 20 points de passage par lien.

### Schéma Merise

Avec `"mode": "merise"`, le schéma est un modèle conceptuel de données. Dans un cours, c'est un
dessin : il illustre, sans dictionnaire ni dérivation.

````markdown
```schema Figure 3 : un client passe des commandes
{
  "version": 1,
  "mode": "merise",
  "nodes": [
    {"id":"client","shape":"entity","text":"Client","attributes":[
      {"id":"client-numero","name":"numéro","identifier":true},
      {"id":"client-nom","name":"nom"}]},
    {"id":"passe","shape":"association","text":"passe"},
    {"id":"commande","shape":"entity","text":"Commande","attributes":[
      {"id":"commande-numero","name":"numéro","identifier":true},
      {"id":"commande-date","name":"date"}]}
  ],
  "edges": [
    {"id":"l1","source":"client","target":"passe","cardinality":"0,n"},
    {"id":"l2","source":"commande","target":"passe","cardinality":"1,1"}
  ]
}
```
````

- les formes sont `entity` (entité), `association`, `constraint` (contrainte entre associations),
  et pour annoter `note` et `text`. Les autres
  formes du schéma libre sont refusées, comme `entity` et `association` dans un schéma libre ;
- `text` est le nom de l'entité ou de l'association ; `attributes` liste ses attributs dans
  l'ordre d'affichage. Un attribut a un `id`, unique dans tout le schéma comme celui d'une forme,
  un `name`, et `identifier: true` s'il fait partie de l'identifiant de l'entité : il est alors
  souligné. Une association porte des attributs, jamais d'identifiant. Le MCD ne montre pas les
  types ;
- un lien relie une entité et une association. `cardinality` vaut `0,1`, `1,1`, `0,n` ou `1,n` :
  c'est la cardinalité de l'entité dans l'association, écrite près de l'entité. `role` nomme le
  rôle de l'entité, utile pour une association réflexive, que deux liens relient à la même
  entité. `relative: true` marque une identification relative : la cardinalité, qui doit être
  `1,1`, s'affiche entre parenthèses ;
- une association entre plus de deux entités a simplement un lien par entité ;
- une contrainte est un rond dont le `text` est le sigle : `X` (exclusion), `T` (totalité), `XT`
  (partition), `I` (inclusion), `S` (simultanéité) ou `=` (égalité). Des liens en pointillé
  (`dashed: true`) la relient aux associations concernées, et à l'entité pivot s'il y en a une ;
  pour une inclusion, `endArrow` donne le sens. Ces liens ne portent ni cardinalité ni rôle.
  C'est un dessin : rien n'en vérifie le sens ;
- un lien Merise n'a pas de pointe, sauf si `endArrow` en demande une. Un lien depuis une note
  ou un texte ne porte ni cardinalité ni rôle ;
- une association sans attribut est un rectangle bas, à la hauteur de son nom ;
- la taille d'une entité ou d'une association suit ses attributs : elle n'est jamais gardée plus
  petite que ce qu'il faut pour les montrer. 60 attributs au plus par forme, 100 caractères par
  nom d'attribut et par rôle.

### Diagramme de cas d'utilisation

Avec `"mode": "use-case"`, le schéma est un diagramme de cas d'utilisation UML. Il se range dans
la rubrique « UML » d'un projet du module Modélisation ; `diagram-use-case.example.json` en est
un exemple.

- les formes sont `actor` (acteur : un bonhomme de taille fixe, son nom dessous), `use-case`
  (cas d'utilisation : une ellipse), `system` (frontière du système : un cadre titré, qui porte
  ses cas par leur `parent`), et pour annoter `note` et `text`. Les autres formes sont
  refusées, comme `actor`, `use-case` et `system` hors de ce mode ;
- un lien sans `relation` est une association entre un acteur et un cas : un trait simple ;
- `relation` donne la nature des autres liens : `include` (le cas de départ comprend toujours le
  cas d'arrivée), `extend` (le cas de départ complète parfois le cas d'arrivée) ou
  `generalization` (le départ est un cas particulier de l'arrivée, entre deux acteurs ou deux
  cas). Le trait, la pointe et l'étiquette « include » ou « extend » en découlent : `dashed`,
  `startArrow`, `endArrow` et `label` sont inutiles sur un lien qui a une `relation` ;
- `relation` est refusée hors de ce mode.

### Diagramme de classes

Avec `"mode": "class"`, le schéma est un diagramme de classes UML, rangé lui aussi dans la
rubrique « UML » d'un projet ; `diagram-class.example.json` en est un exemple.

- les formes sont `class` et, pour annoter, `note` et `text`. Les autres formes sont refusées,
  comme `class` hors de ce mode ;
- `classKind` donne la nature d'une classe : `abstract` (son nom s'écrit en italique),
  `interface` ou `enumeration` (annoncées par leur stéréotype au-dessus du nom). Sans
  `classKind`, c'est une classe concrète ;
- `members` liste les membres d'une classe, dans l'ordre d'affichage : d'abord le compartiment
  des attributs, puis celui des opérations. Un membre a un `id`, unique dans tout le schéma
  comme celui d'une forme, un `kind` (`attribute` ou `operation`) et un `name`. Il peut porter
  une `visibility` (`public`, `private`, `protected` ou `package` : +, -, # et ~ dans la
  notation), un `type` (celui de l'attribut, ou le type de retour de l'opération) et, pour une
  opération seulement, des `parameters` : une liste de `{ "name", "type" }`, le type étant
  facultatif. Chaque partie de la signature est une donnée à part ; l'application écrit
  elle-même « + payer(montant : float) : boolean » ;
- les attributs d'une énumération sont ses valeurs : seul leur nom s'affiche ;
- `classKind` et `members` sont refusés sur une autre forme ;
- un lien sans `relation` est une association : un trait simple ;
- `relation` donne la nature des autres liens : `aggregation` et `composition` (le départ est
  le tout, l'arrivée la partie : losange vide ou plein au départ), `generalization` (héritage :
  le départ est un cas particulier de l'arrivée, triangle vide à l'arrivée), `realization` (le
  départ réalise l'interface d'arrivée : pointillé et triangle vide) ou `dependency` (le départ
  utilise l'arrivée : pointillé et flèche ouverte). Le trait et les pointes en découlent :
  `dashed`, `startArrow` et `endArrow` sont inutiles sur un lien qui a une `relation`. Les
  natures du diagramme de cas d'utilisation (`include`, `extend`) sont refusées ici, et celles-ci
  là-bas ;
- une association, une agrégation ou une composition peut porter, pour chaque bout,
  `sourceMultiplicity` et `targetMultiplicity` (`1`, `0..1`, `*`, `1..*`…) et `sourceRole` et
  `targetRole`, écrits près du bout concerné, de part et d'autre du trait ; `label` reste le nom
  de l'association ;
- `navigability` donne le sens dans lequel elle se parcourt, marqué d'une flèche ouverte :
  `forward` (vers l'arrivée), `backward` (vers le départ) ou `both`. Elle fixe les pointes
  d'une association. Une agrégation ou une composition, dont le losange occupe le départ,
  n'accepte que `forward` ;
- multiplicités, rôles et navigabilité sont refusés sur les autres liens et hors de ce mode.

Limites : 60 membres par classe, 10 paramètres par opération, 100 caractères par nom, type ou
rôle, 20 par multiplicité.

### Diagramme d'états-transitions

Avec `"mode": "state"`, le schéma est un diagramme d'états-transitions UML, rangé lui aussi dans
la rubrique « UML » d'un projet ; `diagram-state.example.json` en est un exemple.

- les formes sont `state` (un état : rectangle arrondi qui porte son nom), `initial` (l'état
  initial : un disque plein), `final` (l'état final : un disque cerclé), `choice` (un point de
  choix : un losange d'où partent des transitions gardées) et, pour annoter, `note` et `text`.
  Les autres formes sont refusées, comme celles-ci hors de ce mode ;
- `activities` donne les activités internes d'un état, écrites sous son nom : un objet dont les
  clés, toutes facultatives, sont `entry` (à l'entrée dans l'état), `do` (tant qu'on y est) et
  `exit` (à la sortie). L'application écrit elle-même « entry / réserver le stock ». Une
  activité vide ne s'écrit pas : on omet sa clé ;
- `activities` est refusé sur une autre forme ;
- un lien est une transition, tracée du départ vers l'arrivée. Sa pointe est, sans rien
  préciser, la flèche ouverte de la notation : `endArrow` ne sert que pour en changer ;
- `event` (ce qui déclenche la transition), `guard` (la condition pour la franchir) et `action`
  (ce qu'elle fait) sont trois textes facultatifs, chacun à part. L'application écrit elle-même
  « événement [garde] / action » sur le lien : ni crochets ni barre oblique dans les valeurs.
  Un `label` reste possible pour un texte libre, écrit à la ligne suivante ; ces trois
  propriétés sont refusées hors de ce mode ;
- une transition réflexive a le même état au départ et à l'arrivée ; ses `points` dessinent la
  boucle.

Limite : 100 caractères par activité, par événement, par garde et par action.

Par le connecteur, les schémas d'un projet, diagrammes UML compris, se lisent avec
`read_project_diagram`, se créent vides avec `create_project_diagram` et se retouchent avec
`edit_project_diagram`, par les mêmes opérations que `edit_diagram`. Dans une
modification (`update_node`, `update_edge`), `null` retire une propriété facultative : `parent`,
`classKind`, `relation`, une multiplicité, un rôle ou `navigability`. Une classe n'a pas besoin
de taille : elle prend la hauteur de ses membres, et s'élargit pour eux.
