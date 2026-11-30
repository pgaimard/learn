import type { CellStyle } from '@maxgraph/core';
import { DiagramColor, DiagramEdge, DiagramNode, NodeShape, TextSize } from './diagram';

// Traduit le style d'une forme ou d'un lien entre le format des schémas et celui de la
// bibliothèque de dessin, dans les deux sens. Les couleurs sont des variables de la feuille
// de style : le dessin suit le thème sans être refait.

// Formes propres à l'application, sous le nom où elles sont inscrites dans la bibliothèque.
export const NOTE_SHAPE = 'diagramNote';
export const TEXT_SHAPE = 'diagramText';
export const GROUP_SHAPE = 'diagramGroup';
// Hauteur du bandeau qui porte le titre d'un conteneur.
export const CONTAINER_TITLE_HEIGHT = 26;

const FONT_FAMILY = 'IBM Plex Sans, system-ui, sans-serif';
const TEXT_COLOR = 'var(--color-text)';
const SURFACE = 'var(--color-surface)';
// Tracé coudé dont chaque segment se déplace à la souris.
const ORTHOGONAL = 'segmentEdgeStyle';
// Tracé coudé calculé seul, sans segment à déplacer : celui des premiers schémas.
const ROUTED = 'orthogonalEdgeStyle';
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
};

function textStyle(size: TextSize | undefined, color = TEXT_COLOR): CellStyle {
  return { fontFamily: FONT_FAMILY, fontColor: color, fontSize: FONT_SIZES[size ?? 'medium'] };
}

export function nodeStyle(node: Pick<DiagramNode, 'shape' | keyof StyleFields>): CellStyle {
  const tones = TONES[node.color ?? 'neutral'];
  // Un texte libre n'a pas de contour : sa couleur est celle de ses lettres.
  const tinted = node.shape === 'text' && node.color !== undefined && node.color !== 'neutral';
  return {
    ...textStyle(node.textSize, tinted ? tones.stroke : TEXT_COLOR),
    fillColor: tones.fill,
    strokeColor: tones.stroke,
    strokeWidth: node.strokeWidth ?? 1,
    ...SHAPE_STYLES[node.shape],
  };
}

export function edgeStyle(edge: Partial<DiagramEdge>): CellStyle {
  return {
    ...textStyle(edge.textSize),
    strokeColor: TONES[edge.color ?? 'neutral'].stroke,
    strokeWidth: edge.strokeWidth ?? 1,
    labelBackgroundColor: SURFACE,
    startArrow: edge.startArrow === true ? 'classic' : 'none',
    endArrow: edge.endArrow === false ? 'none' : 'classic',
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
export function nodeFields(style: CellStyle): Pick<DiagramNode, 'shape'> & StyleFields {
  const shape = SHAPES_BY_NAME[String(style.shape)] ?? (style.rounded ? 'rounded' : 'rectangle');
  if (shape === 'group') {
    return { shape };
  }
  return { shape, ...styleFields(style, shape === 'text' ? style.fontColor : style.strokeColor) };
}

type EdgeFields = Pick<DiagramEdge, 'routing' | 'startArrow' | 'endArrow' | 'dashed'> & StyleFields;

// Tracé et style d'un lien, relus dans le style que lui a donné edgeStyle.
export function edgeFields(style: CellStyle): EdgeFields {
  return {
    ...(style.edgeStyle === ORTHOGONAL || style.edgeStyle === ROUTED
      ? { routing: 'orthogonal' as const }
      : {}),
    ...(style.startArrow === 'classic' ? { startArrow: true } : {}),
    ...(style.endArrow === 'none' ? { endArrow: false } : {}),
    ...(style.dashed === true ? { dashed: true } : {}),
    ...styleFields(style, style.strokeColor),
  };
}
