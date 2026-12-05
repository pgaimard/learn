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
  | 'system';

// « free » est le schéma libre, « merise » le modèle conceptuel de données, « use-case » le
// diagramme de cas d'utilisation d'UML.
export type DiagramMode = 'free' | 'merise' | 'use-case';

// Nature d'un lien d'un diagramme de cas d'utilisation ; sans elle, c'est une association
// entre un acteur et un cas.
export type UseCaseRelation = 'include' | 'extend' | 'generalization';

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
  // Mode cas d'utilisation : inclusion, extension ou généralisation. Elle fixe le dessin
  // du lien, quelles que soient ses pointes.
  relation?: UseCaseRelation;
}

// L'ordre des formes est leur ordre d'empilement : la dernière est au-dessus.
export interface Diagram {
  version: 1;
  mode: DiagramMode;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
}
