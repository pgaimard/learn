// Format d'un schéma tel qu'il est stocké. Il ne dépend pas de la bibliothèque de dessin :
// l'éditeur le traduit à l'ouverture et à l'enregistrement.

export const DIAGRAM_VERSION = 1;

// Un mode apporte sa palette et ses règles ; « free » est le schéma libre, « merise » le
// modèle conceptuel de données (entités, associations, cardinalités), « use-case » le
// diagramme de cas d'utilisation d'UML, « class » son diagramme de classes, « state » son
// diagramme d'états-transitions.
export const DIAGRAM_MODES = [
  'free',
  'merise',
  'use-case',
  'class',
  'state',
] as const;
export type DiagramMode = (typeof DIAGRAM_MODES)[number];

// « group » rassemble des formes sans rien dessiner ; « container » est une zone titrée.
export const NODE_SHAPES = [
  'rectangle',
  'rounded',
  'ellipse',
  'diamond',
  'cylinder',
  'note',
  'text',
  'container',
  'group',
  'entity',
  'association',
  'constraint',
  'actor',
  'use-case',
  'system',
  'class',
  'state',
  'initial',
  'final',
  'choice',
] as const;
type NodeShape = (typeof NODE_SHAPES)[number];

// Formes de chaque mode. Un schéma Merise garde la note et le texte libre, pour l'annoter.
// « constraint » est une contrainte entre associations : un rond qui porte son sigle (X, T,
// XT, I, S, =), relié aux associations concernées et à leur entité pivot.
export const MODE_SHAPES: Record<DiagramMode, readonly NodeShape[]> = {
  free: [
    'rectangle',
    'rounded',
    'ellipse',
    'diamond',
    'cylinder',
    'note',
    'text',
    'container',
    'group',
  ],
  merise: ['entity', 'association', 'constraint', 'note', 'text'],
  // « system » est la frontière du système : elle contient ses cas d'utilisation.
  'use-case': ['actor', 'use-case', 'system', 'note', 'text'],
  // « class » est une classe, une interface ou une énumération, selon « classKind ».
  class: ['class', 'note', 'text'],
  // « initial » et « final » sont les pseudo-états de début et de fin : un disque plein,
  // un disque cerclé. « choice » est un point de choix : un losange d'où partent des
  // transitions gardées.
  state: ['state', 'initial', 'final', 'choice', 'note', 'text'],
};

// Activités internes d'un état : à l'entrée, pendant, à la sortie.
export const STATE_ACTIVITIES = ['entry', 'do', 'exit'] as const;

// Nature d'une classe ; sans elle, c'est une classe concrète.
export const CLASS_KINDS = ['abstract', 'interface', 'enumeration'] as const;

// Un membre est un attribut ou une opération. Les attributs d'une énumération sont ses
// valeurs : seul leur nom s'affiche.
export const MEMBER_KINDS = ['attribute', 'operation'] as const;

// Visibilité d'un membre : +, -, # et ~ dans la notation.
export const VISIBILITIES = [
  'public',
  'private',
  'protected',
  'package',
] as const;

// Nature d'un lien d'un diagramme de cas d'utilisation ; sans elle, c'est une association
// entre un acteur et un cas. Elle fixe le dessin du lien : pointillé et flèche ouverte pour
// une inclusion ou une extension, trait plein et triangle vide pour une généralisation.
export const USE_CASE_RELATIONS = [
  'include',
  'extend',
  'generalization',
] as const;

// Nature d'un lien d'un diagramme de classes ; sans elle, c'est une association. Elle fixe
// aussi le dessin du lien : losange vide (agrégation) ou plein (composition) du côté du
// départ, qui est le tout ; triangle vide à l'arrivée pour un héritage (generalization), en
// pointillé pour une réalisation ; pointillé et flèche ouverte pour une dépendance.
export const CLASS_RELATIONS = [
  'aggregation',
  'composition',
  'generalization',
  'realization',
  'dependency',
] as const;

export const EDGE_RELATIONS = [
  ...new Set([...USE_CASE_RELATIONS, ...CLASS_RELATIONS]),
];

// Natures d'un lien de classes qui gardent des bouts d'association : multiplicité, rôle et
// navigabilité.
export const WHOLE_RELATIONS: readonly string[] = [
  'aggregation',
  'composition',
];

// Sens dans lequel une association se parcourt, marqué d'une flèche ouverte : vers
// l'arrivée, vers le départ ou dans les deux sens. Absente : non précisée.
export const NAVIGABILITIES = ['forward', 'backward', 'both'] as const;

// Formes Merise qui portent des attributs.
export const ATTRIBUTE_SHAPES: readonly string[] = ['entity', 'association'];

// Cardinalité d'un lien entre une entité et une association : minimum, maximum.
export const CARDINALITIES = ['0,1', '1,1', '0,n', '1,n'] as const;

// Formes qui peuvent en contenir d'autres.
export const PARENT_SHAPES: readonly string[] = [
  'container',
  'group',
  'system',
];

// Noms de couleur : leur teinte dépend du thème, à l'affichage.
export const DIAGRAM_COLORS = [
  'neutral',
  'teal',
  'blue',
  'amber',
  'purple',
  'pink',
  'green',
] as const;

export const STROKE_WIDTHS = [1, 2, 3] as const;
export const TEXT_SIZES = ['small', 'medium', 'large'] as const;
export const EDGE_ROUTINGS = ['straight', 'orthogonal'] as const;

// Pointe d'un bout de lien : flèche pleine, flèche ouverte (deux traits), triangle vide,
// losange vide ou plein.
export const ARROW_KINDS = [
  'none',
  'arrow',
  'open',
  'triangle',
  'diamond',
  'diamond-filled',
] as const;

export const MAX_DIAGRAM_NODES = 500;
export const MAX_DIAGRAM_EDGES = 1000;
export const MAX_EDGE_POINTS = 20;
export const MAX_NODE_TEXT = 1000;
export const MAX_EDGE_LABEL = 200;
export const MAX_COORDINATE = 100000;
export const MAX_NODE_SIZE = 10000;
export const MAX_NODE_ATTRIBUTES = 60;
export const MAX_ATTRIBUTE_NAME = 100;
export const MAX_EDGE_ROLE = 100;
export const MAX_EDGE_MULTIPLICITY = 20;
export const MAX_NODE_MEMBERS = 60;
export const MAX_MEMBER_NAME = 100;
export const MAX_MEMBER_TYPE = 100;
export const MAX_MEMBER_PARAMETERS = 10;
export const MAX_STATE_ACTIVITY = 100;
export const MAX_TRANSITION_TEXT = 100;

export interface DiagramPoint {
  x: number;
  y: number;
}

interface DiagramStyle {
  // Absents : « neutral », 1 et « medium ».
  color?: (typeof DIAGRAM_COLORS)[number];
  strokeWidth?: (typeof STROKE_WIDTHS)[number];
  textSize?: (typeof TEXT_SIZES)[number];
}

// Attribut d'une entité ou d'une association. Son identifiant est unique dans le schéma.
export interface DiagramAttribute {
  id: string;
  name: string;
  // Fait partie de l'identifiant de l'entité ; absent : non.
  identifier?: boolean;
}

// Paramètre d'une opération.
export interface ClassParameter {
  name: string;
  type?: string;
}

// Attribut ou opération d'une classe. Son identifiant est unique dans le schéma. Chaque
// partie de sa signature est une donnée à part : rien n'est à relire dans un texte.
export interface ClassMember {
  id: string;
  kind: (typeof MEMBER_KINDS)[number];
  name: string;
  // Absente : non précisée.
  visibility?: (typeof VISIBILITIES)[number];
  // Type de l'attribut, ou type de retour de l'opération.
  type?: string;
  // Paramètres d'une opération, dans l'ordre.
  parameters?: ClassParameter[];
}

// Activités internes d'un état ; chacune est facultative.
export type StateActivities = Partial<
  Record<(typeof STATE_ACTIVITIES)[number], string>
>;

// Position absolue du coin haut gauche, quelle que soit la forme parente.
export interface DiagramNode extends DiagramStyle {
  id: string;
  shape: (typeof NODE_SHAPES)[number];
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
  classKind?: (typeof CLASS_KINDS)[number];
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
  routing?: (typeof EDGE_ROUTINGS)[number];
  startArrow?: (typeof ARROW_KINDS)[number];
  endArrow?: (typeof ARROW_KINDS)[number];
  dashed?: boolean;
  label?: string;
  // Points de passage posés à la main, de la source vers la cible.
  points?: DiagramPoint[];
  // Mode Merise, entre une entité et une association : la cardinalité, le rôle de l'entité
  // (association réflexive) et l'identification relative, qui demande la cardinalité 1,1.
  cardinality?: (typeof CARDINALITIES)[number];
  role?: string;
  relative?: boolean;
  // Cas d'utilisation : inclusion, extension ou généralisation. Diagramme de classes :
  // agrégation, composition, héritage, réalisation ou dépendance.
  relation?: (typeof EDGE_RELATIONS)[number];
  // Diagramme de classes, sur une association, une agrégation ou une composition :
  // multiplicité et rôle de chaque bout, et sens de parcours.
  sourceMultiplicity?: string;
  targetMultiplicity?: string;
  sourceRole?: string;
  targetRole?: string;
  navigability?: (typeof NAVIGABILITIES)[number];
  // Diagramme d'états-transitions : ce qui déclenche la transition, la condition pour la
  // franchir et ce qu'elle fait. L'application écrit « événement [garde] / action ».
  event?: string;
  guard?: string;
  action?: string;
}

// Forme d'une ébauche : sa position et sa taille peuvent manquer.
export type DiagramNodeDraft = Omit<
  DiagramNode,
  'x' | 'y' | 'width' | 'height'
> &
  Partial<Pick<DiagramNode, 'x' | 'y' | 'width' | 'height'>>;

// Schéma tel que l'IA peut l'envoyer, sans placer les formes : la mise en page le complète.
export interface DiagramDraft extends Omit<Diagram, 'nodes'> {
  nodes: DiagramNodeDraft[];
}

// L'ordre des formes est leur ordre d'empilement : la dernière est au-dessus.
export interface Diagram {
  version: typeof DIAGRAM_VERSION;
  mode: (typeof DIAGRAM_MODES)[number];
  nodes: DiagramNode[];
  edges: DiagramEdge[];
}
