// Format d'un schéma tel qu'il est stocké. Il ne dépend pas de la bibliothèque de dessin :
// l'éditeur le traduit à l'ouverture et à l'enregistrement.

export const DIAGRAM_VERSION = 1;

// Un mode apporte sa palette et ses règles ; « free » est le schéma libre.
export const DIAGRAM_MODES = ['free'] as const;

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
] as const;

// Formes qui peuvent en contenir d'autres.
export const PARENT_SHAPES: readonly string[] = ['container', 'group'];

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
}

export interface DiagramEdge extends DiagramStyle {
  id: string;
  source: string;
  target: string;
  // Absents : tracé droit, pas de pointe au départ (« none »), une flèche pleine à
  // l'arrivée (« arrow »), trait plein.
  routing?: (typeof EDGE_ROUTINGS)[number];
  startArrow?: (typeof ARROW_KINDS)[number];
  endArrow?: (typeof ARROW_KINDS)[number];
  dashed?: boolean;
  label?: string;
  // Points de passage posés à la main, de la source vers la cible.
  points?: DiagramPoint[];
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
