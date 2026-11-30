import type { CellStyle } from '@maxgraph/core';
import { DiagramColor, DiagramEdge, DiagramNode, NodeShape, TextSize } from './diagram';

// Traduit le style d'une forme ou d'un lien du format des schémas vers celui de la
// bibliothèque de dessin. Les couleurs sont des variables de la feuille de style : le
// dessin suit le thème sans être refait.

export const NOTE_SHAPE = 'note';
// Hauteur du bandeau qui porte le titre d'un conteneur.
export const CONTAINER_TITLE_HEIGHT = 26;

const FONT_FAMILY = 'IBM Plex Sans, system-ui, sans-serif';
const TEXT_COLOR = 'var(--color-text)';
const SURFACE = 'var(--color-surface)';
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

const SHAPE_STYLES: Record<NodeShape, CellStyle> = {
  rectangle: {},
  rounded: { rounded: true },
  ellipse: { shape: 'ellipse', perimeter: 'ellipsePerimeter' },
  diamond: { shape: 'rhombus', perimeter: 'rhombusPerimeter' },
  cylinder: { shape: 'cylinder' },
  note: { shape: NOTE_SHAPE },
  text: { fillColor: 'none', strokeColor: 'none' },
  container: {
    shape: 'swimlane',
    startSize: CONTAINER_TITLE_HEIGHT,
    foldable: false,
    swimlaneFillColor: SURFACE,
  },
  group: { fillColor: 'none', strokeColor: 'none' },
};

function textStyle(size: TextSize | undefined): CellStyle {
  return { fontFamily: FONT_FAMILY, fontColor: TEXT_COLOR, fontSize: FONT_SIZES[size ?? 'medium'] };
}

export function nodeStyle(node: DiagramNode): CellStyle {
  const tones = TONES[node.color ?? 'neutral'];
  return {
    ...textStyle(node.textSize),
    fillColor: tones.fill,
    strokeColor: tones.stroke,
    strokeWidth: node.strokeWidth ?? 1,
    ...SHAPE_STYLES[node.shape],
  };
}

export function edgeStyle(edge: DiagramEdge): CellStyle {
  return {
    ...textStyle(edge.textSize),
    strokeColor: TONES[edge.color ?? 'neutral'].stroke,
    strokeWidth: edge.strokeWidth ?? 1,
    labelBackgroundColor: SURFACE,
    startArrow: edge.startArrow === true ? 'classic' : 'none',
    endArrow: edge.endArrow === false ? 'none' : 'classic',
    dashed: edge.dashed === true,
    ...(edge.routing === 'orthogonal' ? { edgeStyle: 'orthogonalEdgeStyle' } : {}),
  };
}
