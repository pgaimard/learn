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
  | 'group';

// Noms de couleur : leur teinte dépend du thème.
export type DiagramColor = 'neutral' | 'teal' | 'blue' | 'amber' | 'purple' | 'pink' | 'green';

export type TextSize = 'small' | 'medium' | 'large';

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
}

export interface DiagramEdge extends DiagramStyle {
  id: string;
  source: string;
  target: string;
  // Absents : tracé droit, flèche à l'arrivée seulement, trait plein.
  routing?: 'straight' | 'orthogonal';
  startArrow?: boolean;
  endArrow?: boolean;
  dashed?: boolean;
  label?: string;
  // Points de passage posés à la main, de la source vers la cible.
  points?: DiagramPoint[];
}

// L'ordre des formes est leur ordre d'empilement : la dernière est au-dessus.
export interface Diagram {
  version: 1;
  mode: 'free';
  nodes: DiagramNode[];
  edges: DiagramEdge[];
}
