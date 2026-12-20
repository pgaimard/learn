import type { CellStyle } from '@maxgraph/core';
import {
  ArrowKind,
  Cardinality,
  ClassKind,
  ClassMember,
  DiagramAttribute,
  DiagramColor,
  DiagramEdge,
  DiagramMode,
  DiagramNode,
  EdgeRelation,
  Navigability,
  NodeShape,
  StateActivities,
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
export const ACTOR_SHAPE = 'diagramActor';
export const USE_CASE_SHAPE = 'diagramUseCase';
export const CLASS_SHAPE = 'diagramClass';
export const STATE_SHAPE = 'diagramState';
export const INITIAL_SHAPE = 'diagramInitial';
export const FINAL_SHAPE = 'diagramFinal';
// Lien d'un diagramme de classes qui écrit multiplicités et rôles près de ses bouts.
export const CLASS_LINK_SHAPE = 'diagramClassLink';
// Contour d'accroche d'un acteur, inscrit sous ce nom dans la bibliothèque (diagram-graph).
export const ACTOR_PERIMETER = 'diagramActorPerimeter';
const BOLD = 1;
const ITALIC = 2;

// Ce que le style d'une cellule porte en plus pour un schéma Merise. La bibliothèque garde
// ces propriétés sans les lire : elles suivent la cellule quand on la copie ou qu'on annule.
export type MeriseStyle = CellStyle & {
  attributes?: DiagramAttribute[];
  cardinality?: Cardinality;
  role?: string;
  relative?: boolean;
  // Cas d'utilisation : nature du lien, et marque de la frontière du système, dessinée
  // comme un conteneur.
  relation?: EdgeRelation;
  system?: boolean;
  // Diagramme de classes : bouts d'une association.
  sourceMultiplicity?: string;
  targetMultiplicity?: string;
  sourceRole?: string;
  targetRole?: string;
  navigability?: Navigability;
  // Diagramme de classes : nature de la classe et membres, dessinés sous son nom.
  classKind?: ClassKind;
  members?: ClassMember[];
  // Diagramme d'états-transitions : activités internes de l'état, dessinées sous son nom ;
  // marque du point de choix, dessiné comme un losange ; parties de l'étiquette d'une
  // transition.
  activities?: StateActivities;
  choice?: boolean;
  event?: string;
  guard?: string;
  action?: string;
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
  // Un bonhomme, son nom écrit dessous.
  // Un acteur garde sa taille : il ne se redimensionne pas.
  actor: {
    shape: ACTOR_SHAPE,
    perimeter: ACTOR_PERIMETER,
    verticalLabelPosition: 'bottom',
    verticalAlign: 'top',
    resizable: false,
  },
  'use-case': { shape: USE_CASE_SHAPE, perimeter: 'ellipsePerimeter' },
  // Frontière du système : un cadre qui porte son nom en haut et contient ses cas.
  system: {
    shape: 'swimlane',
    startSize: CONTAINER_TITLE_HEIGHT,
    foldable: false,
    swimlaneLine: false,
    swimlaneFillColor: SURFACE,
    fontStyle: BOLD,
    system: true,
  } as CellStyle,
  // Le nom est en gras, en haut de la forme ; les membres sont dessinés dessous.
  class: { shape: CLASS_SHAPE, fontStyle: BOLD, verticalAlign: 'top', spacingTop: 4 },
  // Un rectangle aux coins arrondis ; le nom se centre tant que l'état n'a pas d'activités.
  state: { shape: STATE_SHAPE, rounded: true, absoluteArcSize: true, arcSize: 20 },
  // Les pseudo-états gardent leur taille ; un nom éventuel s'écrit dessous.
  initial: {
    shape: INITIAL_SHAPE,
    perimeter: 'ellipsePerimeter',
    verticalLabelPosition: 'bottom',
    verticalAlign: 'top',
    resizable: false,
  },
  final: {
    shape: FINAL_SHAPE,
    perimeter: 'ellipsePerimeter',
    verticalLabelPosition: 'bottom',
    verticalAlign: 'top',
    resizable: false,
  },
  choice: {
    shape: 'rhombus',
    perimeter: 'rhombusPerimeter',
    verticalLabelPosition: 'bottom',
    verticalAlign: 'top',
    resizable: false,
    choice: true,
  } as CellStyle,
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
  [ACTOR_SHAPE]: 'actor',
  [USE_CASE_SHAPE]: 'use-case',
  [CLASS_SHAPE]: 'class',
  [STATE_SHAPE]: 'state',
  [INITIAL_SHAPE]: 'initial',
  [FINAL_SHAPE]: 'final',
};

// Dessin imposé par la nature d'un lien, et ce qu'il affiche.
interface RelationDrawing {
  start: ArrowKind;
  end: ArrowKind;
  dashed: boolean;
  label: string;
}

const RELATIONS: Record<EdgeRelation, RelationDrawing> = {
  include: { start: 'none', end: 'open', dashed: true, label: '«include»' },
  extend: { start: 'none', end: 'open', dashed: true, label: '«extend»' },
  generalization: { start: 'none', end: 'triangle', dashed: false, label: '' },
  // Le losange est du côté du tout, qui est le départ.
  aggregation: { start: 'diamond', end: 'none', dashed: false, label: '' },
  composition: { start: 'diamond-filled', end: 'none', dashed: false, label: '' },
  realization: { start: 'none', end: 'triangle', dashed: true, label: '' },
  dependency: { start: 'none', end: 'open', dashed: true, label: '' },
};

// Natures d'un lien de classes qui gardent des bouts d'association.
const WHOLE_RELATIONS: EdgeRelation[] = ['aggregation', 'composition'];

// Vrai si un lien de cette nature porte multiplicités, rôles et navigabilité.
export function hasAssociationEnds(relation: EdgeRelation | undefined): boolean {
  return relation === undefined || WHOLE_RELATIONS.includes(relation);
}

type AssociationEnds = Pick<
  DiagramEdge,
  'sourceMultiplicity' | 'targetMultiplicity' | 'sourceRole' | 'targetRole' | 'navigability'
>;

// Bouts d'association d'un lien ou d'un style ; les textes vides sont omis.
function associationEnds(from: AssociationEnds & { relation?: EdgeRelation }): AssociationEnds {
  if (!hasAssociationEnds(from.relation)) {
    return {};
  }
  return {
    ...(from.sourceMultiplicity ? { sourceMultiplicity: from.sourceMultiplicity } : {}),
    ...(from.targetMultiplicity ? { targetMultiplicity: from.targetMultiplicity } : {}),
    ...(from.sourceRole ? { sourceRole: from.sourceRole } : {}),
    ...(from.targetRole ? { targetRole: from.targetRole } : {}),
    ...(from.navigability ? { navigability: from.navigability } : {}),
  };
}

type TransitionTexts = Pick<DiagramEdge, 'event' | 'guard' | 'action'>;

// Événement, garde et action d'une transition ou d'un style ; les textes vides sont omis.
function transitionTexts(from: TransitionTexts): TransitionTexts {
  return {
    ...(from.event ? { event: from.event } : {}),
    ...(from.guard ? { guard: from.guard } : {}),
    ...(from.action ? { action: from.action } : {}),
  };
}

// Ce qu'une transition écrit : « événement [garde] / action », sans les parties absentes.
export function transitionLabel(transition: TransitionTexts): string {
  return [
    transition.event ?? '',
    transition.guard ? `[${transition.guard}]` : '',
    transition.action ? `/ ${transition.action}` : '',
  ]
    .filter((part) => part !== '')
    .join(' ');
}

// Pointes d'un lien : celles de sa nature, puis la flèche ouverte de sa navigabilité, sinon
// celles qu'il donne.
function arrows(
  edge: Partial<DiagramEdge>,
  ends: AssociationEnds,
  defaultEnd: ArrowKind,
): { start: ArrowKind; end: ArrowKind } {
  const typed = edge.relation ? RELATIONS[edge.relation] : null;
  const way = ends.navigability;
  const free = way ? 'none' : null;
  return {
    start:
      typed?.start ?? (way && way !== 'forward' ? 'open' : (free ?? edge.startArrow ?? 'none')),
    end: way && way !== 'backward' ? 'open' : (typed?.end ?? free ?? edge.endArrow ?? defaultEnd),
  };
}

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

type NodeStyleFields = Pick<
  DiagramNode,
  'shape' | 'attributes' | 'classKind' | 'members' | 'activities' | keyof StyleFields
>;

export function nodeStyle(node: NodeStyleFields): MeriseStyle {
  const tones = TONES[node.color ?? 'neutral'];
  // Un texte libre n'a pas de contour : sa couleur est celle de ses lettres.
  const tinted = node.shape === 'text' && node.color !== undefined && node.color !== 'neutral';
  const attributes = node.attributes ?? [];
  const hasActivities = Object.keys(node.activities ?? {}).length > 0;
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
    // Le nom d'une classe abstraite s'écrit en italique.
    ...(node.classKind === 'abstract' ? { fontStyle: BOLD + ITALIC } : {}),
    ...(node.classKind ? { classKind: node.classKind } : {}),
    ...(node.members?.length ? { members: node.members } : {}),
    // Le nom d'un état qui a des activités monte en haut de la forme, au-dessus d'elles.
    ...(hasActivities
      ? { activities: node.activities, verticalAlign: 'top' as const, spacingTop: 4 }
      : {}),
  };
}

// defaultEnd : pointe d'arrivée d'un lien qui n'en donne pas, selon le mode du schéma.
export function edgeStyle(
  edge: Partial<DiagramEdge>,
  defaultEnd: ArrowKind = 'arrow',
): MeriseStyle {
  const typed = edge.relation ? RELATIONS[edge.relation] : null;
  const ends = associationEnds(edge);
  const { start, end } = arrows(edge, ends, defaultEnd);
  const labelled = Object.keys(ends).some((key) => key !== 'navigability');
  return {
    ...(edge.relation ? { relation: edge.relation } : {}),
    ...ends,
    ...(labelled ? { shape: CLASS_LINK_SHAPE } : {}),
    ...(edge.cardinality ? { cardinality: edge.cardinality } : {}),
    ...(edge.role ? { role: edge.role } : {}),
    ...(edge.relative === true ? { relative: true } : {}),
    ...transitionTexts(edge),
    ...textStyle(edge.textSize),
    strokeColor: TONES[edge.color ?? 'neutral'].stroke,
    strokeWidth: edge.strokeWidth ?? 1,
    labelBackgroundColor: SURFACE,
    ...markerStyle('start', start),
    ...markerStyle('end', end),
    dashed: typed ? typed.dashed : edge.dashed === true,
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
  const named = SHAPES_BY_NAME[String(style.shape)] ?? (style.rounded ? 'rounded' : 'rectangle');
  const marked = style.choice === true ? 'choice' : named;
  const shape = style.system === true ? 'system' : marked;
  if (shape === 'group') {
    return { shape };
  }
  return {
    shape,
    ...styleFields(style, shape === 'text' ? style.fontColor : style.strokeColor),
    ...(style.attributes?.length ? { attributes: style.attributes } : {}),
    ...(style.classKind ? { classKind: style.classKind } : {}),
    ...(style.members?.length ? { members: style.members } : {}),
    ...(style.activities ? { activities: style.activities } : {}),
  };
}

type EdgeFields = Pick<
  DiagramEdge,
  | 'routing'
  | 'startArrow'
  | 'endArrow'
  | 'dashed'
  | 'cardinality'
  | 'role'
  | 'relative'
  | 'relation'
  | keyof AssociationEnds
  | keyof TransitionTexts
> &
  StyleFields;

// Tracé et style d'un lien, relus dans le style que lui a donné edgeStyle.
export function edgeFields(style: MeriseStyle, defaultEnd: ArrowKind = 'arrow'): EdgeFields {
  const ends = associationEnds(style);
  // La nature d'un lien fixe ses pointes et son trait : ils ne s'enregistrent pas.
  if (style.relation) {
    return {
      ...(style.edgeStyle === ORTHOGONAL ? { routing: 'orthogonal' as const } : {}),
      relation: style.relation,
      ...ends,
      ...styleFields(style, style.strokeColor),
    };
  }
  const start = arrowKind(style.startArrow, style.startFill) ?? 'none';
  // Un lien tracé sans style prend la pointe par défaut du mode.
  const end = arrowKind(style.endArrow, style.endFill) ?? defaultEnd;
  return {
    ...(style.edgeStyle === ORTHOGONAL ? { routing: 'orthogonal' as const } : {}),
    // La navigabilité d'une association fixe ses pointes, elle aussi.
    ...(start === 'none' || ends.navigability ? {} : { startArrow: start }),
    ...(end === defaultEnd || ends.navigability ? {} : { endArrow: end }),
    ...(style.dashed === true ? { dashed: true } : {}),
    ...ends,
    ...(style.cardinality ? { cardinality: style.cardinality } : {}),
    ...(style.role ? { role: style.role } : {}),
    ...(style.relative === true ? { relative: true } : {}),
    ...transitionTexts(style),
    ...styleFields(style, style.strokeColor),
  };
}

// Pointe d'arrivée d'un lien qui n'en donne pas : une flèche dans un schéma libre, aucune
// dans un MCD ou un diagramme de cas d'utilisation, où un trait simple est une association.
export function defaultEndArrow(mode: DiagramMode): ArrowKind {
  // Une transition va d'un état à l'autre : flèche ouverte.
  if (mode === 'state') {
    return 'open';
  }
  return mode === 'free' ? 'arrow' : 'none';
}

// Ce qu'un lien affiche avant son étiquette : pour un lien Merise, sa cardinalité, entre
// parenthèses pour une identification relative, puis le rôle de l'entité ; pour une
// transition, son événement, sa garde et son action.
export function linkLabel(style: MeriseStyle, label: string): string {
  const cardinality = style.relative === true ? `(${style.cardinality})` : style.cardinality;
  const relation = style.relation ? RELATIONS[style.relation].label : '';
  return [
    relation,
    style.cardinality ? cardinality : '',
    style.role ?? '',
    transitionLabel(style),
    label,
  ]
    .filter((part) => part !== '')
    .join('\n');
}
