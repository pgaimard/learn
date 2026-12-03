import type { CellStyle } from '@maxgraph/core';
import {
  ArrowKind,
  Cardinality,
  DiagramAttribute,
  DiagramColor,
  DiagramEdge,
  DiagramMode,
  DiagramNode,
  NodeShape,
  TextSize,
} from './diagram';

// Traduit le style d'une forme ou d'un lien entre le format des schémas et celui de la
// bibliothèque de dessin, dans les deux sens. Les couleurs sont des variables de la feuille
// de style : le dessin suit le thème sans être refait.

// Formes propres à l'application, sous le nom où elles sont inscrites dans la bibliothèque.
export const NOTE_SHAPE = 'diagramNote';
export const TEXT_SHAPE = 'diagramText';
export const GROUP_SHAPE = 'diagramGroup';
export const ENTITY_SHAPE = 'diagramEntity';
export const ASSOCIATION_SHAPE = 'diagramAssociation';
export const CONSTRAINT_SHAPE = 'diagramConstraint';
const BOLD = 1;

// Ce que le style d'une cellule porte en plus pour un schéma Merise. La bibliothèque garde
// ces propriétés sans les lire : elles suivent la cellule quand on la copie ou qu'on annule.
export type MeriseStyle = CellStyle & {
  attributes?: DiagramAttribute[];
  cardinality?: Cardinality;
  role?: string;
  relative?: boolean;
};

// Hauteur du bandeau qui porte le titre d'un conteneur.
export const CONTAINER_TITLE_HEIGHT = 26;

const FONT_FAMILY = 'IBM Plex Sans, system-ui, sans-serif';
const TEXT_COLOR = 'var(--color-text)';
const SURFACE = 'var(--color-surface)';
// Tracé coudé de l'application, inscrit sous ce nom dans la bibliothèque (diagram-anchors).
export const ORTHOGONAL = 'diagramOrthogonal';
const FONT_SIZES: Record<TextSize, number> = { small: 11, medium: 13, large: 16 };

interface Tones {
  stroke: string;
  fill: string;
}

function callout(name: string): Tones {
  return { stroke: `var(--color-callout-${name})`, fill: `var(--color-callout-${name}-soft)` };
}

// Les teintes sont celles des encadrés des cours : elles existent déjà dans les deux thèmes.
const TONES: Record<DiagramColor, Tones> = {
  neutral: { stroke: 'var(--color-text-muted)', fill: SURFACE },
  teal: callout('retenir'),
  blue: callout('change'),
  amber: callout('attention'),
  purple: callout('definition'),
  pink: callout('savoir'),
  green: callout('astuce'),
};

export const DIAGRAM_COLORS = Object.keys(TONES) as DiagramColor[];

// Trait et fond d'une couleur, pour la montrer dans la barre de styles.
export function colorTones(color: DiagramColor): Tones {
  return TONES[color];
}

const SHAPE_STYLES: Record<NodeShape, CellStyle> = {
  rectangle: {},
  rounded: { rounded: true },
  ellipse: { shape: 'ellipse', perimeter: 'ellipsePerimeter' },
  diamond: { shape: 'rhombus', perimeter: 'rhombusPerimeter' },
  cylinder: { shape: 'cylinder' },
  note: { shape: NOTE_SHAPE },
  // Un texte libre n'a ni fond ni bord, mais toute sa surface répond à la souris.
  text: { shape: TEXT_SHAPE, fillColor: 'none', strokeColor: 'none', pointerEvents: true },
  container: {
    shape: 'swimlane',
    startSize: CONTAINER_TITLE_HEIGHT,
    foldable: false,
    swimlaneFillColor: SURFACE,
  },
  group: { shape: GROUP_SHAPE, fillColor: 'none', strokeColor: 'none' },
  // Le nom est en gras, en haut de la forme ; les attributs sont dessinés dessous.
  entity: { shape: ENTITY_SHAPE, fontStyle: BOLD, verticalAlign: 'top', spacingTop: 4 },
  association: {
    shape: ASSOCIATION_SHAPE,
    rounded: true,
    absoluteArcSize: true,
    arcSize: 28,
    fontStyle: BOLD,
    verticalAlign: 'top',
    spacingTop: 4,
  },
  // Un rond autour du sigle de la contrainte, auquel les liens s'accrochent.
  constraint: { shape: CONSTRAINT_SHAPE, perimeter: 'ellipsePerimeter', fontStyle: BOLD },
};

// Nom de forme de la bibliothèque → forme du format ; sans nom, un rectangle.
const SHAPES_BY_NAME: Record<string, NodeShape> = {
  ellipse: 'ellipse',
  rhombus: 'diamond',
  cylinder: 'cylinder',
  swimlane: 'container',
  [NOTE_SHAPE]: 'note',
  [TEXT_SHAPE]: 'text',
  [GROUP_SHAPE]: 'group',
  [ENTITY_SHAPE]: 'entity',
  [ASSOCIATION_SHAPE]: 'association',
  [CONSTRAINT_SHAPE]: 'constraint',
};

// Pointe de la bibliothèque pour chaque pointe du format : son nom, si elle est pleine, sa taille.
interface Marker {
  name: string;
  filled: boolean;
  size: number;
}

const MARKERS: Record<Exclude<ArrowKind, 'none'>, Marker> = {
  arrow: { name: 'classic', filled: true, size: 6 },
  open: { name: 'open', filled: false, size: 8 },
  triangle: { name: 'block', filled: false, size: 10 },
  diamond: { name: 'diamond', filled: false, size: 10 },
  'diamond-filled': { name: 'diamond', filled: true, size: 10 },
};

export const ARROW_KINDS: ArrowKind[] = ['none', ...(Object.keys(MARKERS) as ArrowKind[])];

function markerStyle(end: 'start' | 'end', kind: ArrowKind): CellStyle {
  if (kind === 'none') {
    return { [`${end}Arrow`]: 'none' };
  }
  const marker = MARKERS[kind];
  return {
    [`${end}Arrow`]: marker.name,
    [`${end}Fill`]: marker.filled,
    [`${end}Size`]: marker.size,
  };
}

// Pointe du format pour une pointe de la bibliothèque ; null quand le style n'en dit rien.
function arrowKind(name: unknown, filled: unknown): ArrowKind | null {
  if (name === 'none') {
    return 'none';
  }
  const kinds = Object.keys(MARKERS) as Exclude<ArrowKind, 'none'>[];
  return (
    kinds.find(
      (kind) => MARKERS[kind].name === name && MARKERS[kind].filled === (filled !== false),
    ) ??
    kinds.find((kind) => MARKERS[kind].name === name) ??
    null
  );
}

function textStyle(size: TextSize | undefined, color = TEXT_COLOR): CellStyle {
  return { fontFamily: FONT_FAMILY, fontColor: color, fontSize: FONT_SIZES[size ?? 'medium'] };
}

type NodeStyleFields = Pick<DiagramNode, 'shape' | 'attributes' | keyof StyleFields>;

export function nodeStyle(node: NodeStyleFields): MeriseStyle {
  const tones = TONES[node.color ?? 'neutral'];
  // Un texte libre n'a pas de contour : sa couleur est celle de ses lettres.
  const tinted = node.shape === 'text' && node.color !== undefined && node.color !== 'neutral';
  const attributes = node.attributes ?? [];
  return {
    ...textStyle(node.textSize, tinted ? tones.stroke : TEXT_COLOR),
    fillColor: tones.fill,
    strokeColor: tones.stroke,
    strokeWidth: node.strokeWidth ?? 1,
    ...SHAPE_STYLES[node.shape],
    // Une association sans attribut n'a que son nom : il se centre dans la forme.
    ...(node.shape === 'association' && attributes.length === 0
      ? { verticalAlign: 'middle' as const, spacingTop: 0 }
      : {}),
    ...(attributes.length > 0 ? { attributes } : {}),
  };
}

// defaultEnd : pointe d'arrivée d'un lien qui n'en donne pas, selon le mode du schéma.
export function edgeStyle(
  edge: Partial<DiagramEdge>,
  defaultEnd: ArrowKind = 'arrow',
): MeriseStyle {
  return {
    ...(edge.cardinality ? { cardinality: edge.cardinality } : {}),
    ...(edge.role ? { role: edge.role } : {}),
    ...(edge.relative === true ? { relative: true } : {}),
    ...textStyle(edge.textSize),
    strokeColor: TONES[edge.color ?? 'neutral'].stroke,
    strokeWidth: edge.strokeWidth ?? 1,
    labelBackgroundColor: SURFACE,
    ...markerStyle('start', edge.startArrow ?? 'none'),
    ...markerStyle('end', edge.endArrow ?? defaultEnd),
    dashed: edge.dashed === true,
    ...(edge.routing === 'orthogonal' ? { edgeStyle: ORTHOGONAL } : {}),
  };
}

type StyleFields = Pick<DiagramNode, 'color' | 'strokeWidth' | 'textSize'>;

// Couleur, trait et taille de texte lus dans un style ; les valeurs par défaut sont omises.
function styleFields(style: CellStyle, tone: unknown): StyleFields {
  const colors = Object.keys(TONES) as DiagramColor[];
  const color = colors.find((name) => name !== 'neutral' && TONES[name].stroke === tone);
  const sizes = Object.keys(FONT_SIZES) as TextSize[];
  const textSize = sizes.find((name) => name !== 'medium' && FONT_SIZES[name] === style.fontSize);
  return {
    ...(color ? { color } : {}),
    ...(style.strokeWidth === 2 || style.strokeWidth === 3
      ? { strokeWidth: style.strokeWidth }
      : {}),
    ...(textSize ? { textSize } : {}),
  };
}

// Forme et style d'une forme, relus dans le style que lui a donné nodeStyle.
export function nodeFields(style: MeriseStyle): NodeStyleFields {
  const shape = SHAPES_BY_NAME[String(style.shape)] ?? (style.rounded ? 'rounded' : 'rectangle');
  if (shape === 'group') {
    return { shape };
  }
  return {
    shape,
    ...styleFields(style, shape === 'text' ? style.fontColor : style.strokeColor),
    ...(style.attributes?.length ? { attributes: style.attributes } : {}),
  };
}

type EdgeFields = Pick<
  DiagramEdge,
  'routing' | 'startArrow' | 'endArrow' | 'dashed' | 'cardinality' | 'role' | 'relative'
> &
  StyleFields;

// Tracé et style d'un lien, relus dans le style que lui a donné edgeStyle.
export function edgeFields(style: MeriseStyle, defaultEnd: ArrowKind = 'arrow'): EdgeFields {
  const start = arrowKind(style.startArrow, style.startFill) ?? 'none';
  // Un lien tracé sans style prend la pointe par défaut du mode.
  const end = arrowKind(style.endArrow, style.endFill) ?? defaultEnd;
  return {
    ...(style.edgeStyle === ORTHOGONAL ? { routing: 'orthogonal' as const } : {}),
    ...(start === 'none' ? {} : { startArrow: start }),
    ...(end === defaultEnd ? {} : { endArrow: end }),
    ...(style.dashed === true ? { dashed: true } : {}),
    ...(style.cardinality ? { cardinality: style.cardinality } : {}),
    ...(style.role ? { role: style.role } : {}),
    ...(style.relative === true ? { relative: true } : {}),
    ...styleFields(style, style.strokeColor),
  };
}

// Pointe d'arrivée d'un lien qui n'en donne pas : une flèche, sauf dans un schéma Merise.
export function defaultEndArrow(mode: DiagramMode): ArrowKind {
  return mode === 'merise' ? 'none' : 'arrow';
}

// Ce qu'un lien Merise affiche : sa cardinalité, entre parenthèses pour une identification
// relative, puis le rôle de l'entité, puis son étiquette.
export function linkLabel(style: MeriseStyle, label: string): string {
  const cardinality = style.relative === true ? `(${style.cardinality})` : style.cardinality;
  return [style.cardinality ? cardinality : '', style.role ?? '', label]
    .filter((part) => part !== '')
    .join('\n');
}
