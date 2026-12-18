// Format d'un schéma tel que l'API le stocke et le valide (api/src/diagrams). Il ne dépend
// pas de la bibliothèque de dessin : il est traduit pour elle à l'affichage.

export type NodeShape =
  | 'rectangle'
  | 'rounded'
  | 'ellipse'
  | 'diamond'
  | 'cylinder'
  | 'note'
  | 'text'
  | 'container'
  | 'group'
  // Mode Merise.
  | 'entity'
  | 'association'
  // Contrainte entre associations : un rond qui porte son sigle.
  | 'constraint'
  // Mode cas d'utilisation : acteur, cas, frontière du système (qui contient ses cas).
  | 'actor'
  | 'use-case'
  | 'system'
  // Diagramme de classes : classe, interface ou énumération, selon sa nature.
  | 'class'
  // Diagramme d'états-transitions : état, état initial (disque plein), état final (disque
  // cerclé), point de choix (losange).
  | 'state'
  | 'initial'
  | 'final'
  | 'choice';

// « free » est le schéma libre, « merise » le modèle conceptuel de données, « use-case » le
// diagramme de cas d'utilisation d'UML, « class » son diagramme de classes, « state » son
// diagramme d'états-transitions.
export type DiagramMode = 'free' | 'merise' | 'use-case' | 'class' | 'state';

// Activités internes d'un état : à l'entrée, pendant, à la sortie. Chacune est facultative.
export type StateActivities = Partial<Record<'entry' | 'do' | 'exit', string>>;

// Nature d'une classe ; sans elle, c'est une classe concrète.
export type ClassKind = 'abstract' | 'interface' | 'enumeration';

// Visibilité d'un membre : +, -, # et ~ dans la notation.
export type Visibility = 'public' | 'private' | 'protected' | 'package';

// Paramètre d'une opération.
export interface ClassParameter {
  name: string;
  type?: string;
}

// Attribut ou opération d'une classe ; son identifiant est unique dans le schéma. Chaque
// partie de sa signature est une donnée à part : rien n'est à relire dans un texte. Les
// attributs d'une énumération sont ses valeurs : seul leur nom s'affiche.
export interface ClassMember {
  id: string;
  kind: 'attribute' | 'operation';
  name: string;
  // Absente : non précisée.
  visibility?: Visibility;
  // Type de l'attribut, ou type de retour de l'opération.
  type?: string;
  // Paramètres d'une opération, dans l'ordre.
  parameters?: ClassParameter[];
}

// Nature d'un lien d'un diagramme de cas d'utilisation ; sans elle, c'est une association
// entre un acteur et un cas.
export type UseCaseRelation = 'include' | 'extend' | 'generalization';

// Nature d'un lien d'un diagramme de classes ; sans elle, c'est une association. Le départ
// d'une agrégation ou d'une composition est le tout ; « generalization » est l'héritage.
export type ClassRelation =
  'aggregation' | 'composition' | 'generalization' | 'realization' | 'dependency';

export type EdgeRelation = UseCaseRelation | ClassRelation;

// Sens dans lequel une association se parcourt, marqué d'une flèche ouverte : vers
// l'arrivée, vers le départ ou dans les deux sens.
export type Navigability = 'forward' | 'backward' | 'both';

// Cardinalité d'une entité dans une association : minimum, maximum.
export type Cardinality = '0,1' | '1,1' | '0,n' | '1,n';

// Attribut d'une entité ou d'une association ; son identifiant est unique dans le schéma.
export interface DiagramAttribute {
  id: string;
  name: string;
  // Fait partie de l'identifiant de l'entité ; absent : non.
  identifier?: boolean;
}

// Noms de couleur : leur teinte dépend du thème.
export type DiagramColor = 'neutral' | 'teal' | 'blue' | 'amber' | 'purple' | 'pink' | 'green';

export type TextSize = 'small' | 'medium' | 'large';

// Pointe d'un bout de lien : flèche pleine, flèche ouverte (deux traits), triangle vide,
// losange vide ou plein.
export type ArrowKind = 'none' | 'arrow' | 'open' | 'triangle' | 'diamond' | 'diamond-filled';

export interface DiagramPoint {
  x: number;
  y: number;
}

interface DiagramStyle {
  // Absents : « neutral », 1 et « medium ».
  color?: DiagramColor;
  strokeWidth?: 1 | 2 | 3;
  textSize?: TextSize;
}

// Position absolue du coin haut gauche, quelle que soit la forme parente.
export interface DiagramNode extends DiagramStyle {
  id: string;
  shape: NodeShape;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  // Conteneur ou groupe qui porte la forme ; absent au premier niveau.
  parent?: string;
  // Mode Merise : attributs d'une entité ou d'une association, dans l'ordre d'affichage.
  attributes?: DiagramAttribute[];
  // Diagramme de classes : nature de la classe, puis ses attributs et ses opérations,
  // dans l'ordre d'affichage de chaque compartiment.
  classKind?: ClassKind;
  members?: ClassMember[];
  // Diagramme d'états-transitions : activités internes d'un état, écrites sous son nom.
  activities?: StateActivities;
}

export interface DiagramEdge extends DiagramStyle {
  id: string;
  source: string;
  target: string;
  // Absents : tracé droit, pas de pointe au départ (« none »), une flèche pleine à
  // l'arrivée (« arrow »), trait plein. Dans un schéma Merise, un lien sans « endArrow »
  // n'a pas de pointe.
  routing?: 'straight' | 'orthogonal';
  startArrow?: ArrowKind;
  endArrow?: ArrowKind;
  dashed?: boolean;
  label?: string;
  // Points de passage posés à la main, de la source vers la cible.
  points?: DiagramPoint[];
  // Mode Merise, entre une entité et une association : la cardinalité, le rôle de l'entité
  // et l'identification relative, qui demande la cardinalité 1,1.
  cardinality?: Cardinality;
  role?: string;
  relative?: boolean;
  // Cas d'utilisation : inclusion, extension ou généralisation. Diagramme de classes :
  // agrégation, composition, héritage, réalisation ou dépendance. Elle fixe le dessin du
  // lien, quelles que soient ses pointes.
  relation?: EdgeRelation;
  // Diagramme de classes, sur une association, une agrégation ou une composition :
  // multiplicité et rôle de chaque bout, et sens de parcours.
  sourceMultiplicity?: string;
  targetMultiplicity?: string;
  sourceRole?: string;
  targetRole?: string;
  navigability?: Navigability;
  // Diagramme d'états-transitions : ce qui déclenche la transition, la condition pour la
  // franchir et ce qu'elle fait, écrits « événement [garde] / action ».
  event?: string;
  guard?: string;
  action?: string;
}

// L'ordre des formes est leur ordre d'empilement : la dernière est au-dessus.
export interface Diagram {
  version: 1;
  mode: DiagramMode;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
}
