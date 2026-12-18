import {
  AbstractCanvas2D,
  Cell,
  ConnectorShape,
  CylinderShape,
  EllipseShape,
  EventObject,
  Geometry,
  Graph,
  GraphPluginConstructor,
  InternalEvent,
  Perimeter,
  PerimeterFunction,
  PerimeterRegistry,
  Point,
  Rectangle,
  RectangleShape,
  Shape,
  ShapeRegistry,
} from '@maxgraph/core';
import { Diagram, DiagramEdge, DiagramMode, DiagramNode, DiagramPoint } from './diagram';
import { spreadAnchors } from './diagram-anchors';
import {
  ACTOR_PERIMETER,
  ACTOR_SHAPE,
  ASSOCIATION_SHAPE,
  CLASS_LINK_SHAPE,
  CLASS_SHAPE,
  CONSTRAINT_SHAPE,
  FINAL_SHAPE,
  INITIAL_SHAPE,
  STATE_SHAPE,
  defaultEndArrow,
  edgeFields,
  edgeStyle,
  ENTITY_SHAPE,
  GROUP_SHAPE,
  linkLabel,
  MeriseStyle,
  nodeFields,
  nodeStyle,
  NOTE_SHAPE,
  TEXT_SHAPE,
  USE_CASE_SHAPE,
} from './diagram-style';
import {
  CLASS_COMPARTMENT_PADDING,
  CLASS_MEMBER_HEIGHT,
  classCompartments,
  classSize,
  classStereotype,
  classTitleHeight,
  compartmentHeight,
  memberText,
} from './class-geometry';
import {
  activityLines,
  STATE_ACTIVITIES_PADDING,
  STATE_ACTIVITY_HEIGHT,
  STATE_TITLE_HEIGHT,
  stateSize,
} from './state-geometry';
import {
  associationSize,
  associationTitleHeight,
  MERISE_ATTRIBUTE_HEIGHT,
  MERISE_TITLE_HEIGHT,
  wrapAssociationName,
} from './merise-geometry';

// Passe un schéma du format de l'application au graphe de la bibliothèque de dessin, et
// retour. Le style d'une cellule est la seule source : rien n'est gardé à côté du graphe.

const NOTE_FOLD = 12;

// Note : un rectangle dont le coin haut droit est replié.
class NoteShape extends Shape {
  override paintVertexShape(c: AbstractCanvas2D, x: number, y: number, w: number, h: number): void {
    const fold = Math.min(NOTE_FOLD, w / 2, h / 2);
    c.translate(x, y);
    c.begin();
    c.moveTo(0, 0);
    c.lineTo(w - fold, 0);
    c.lineTo(w, fold);
    c.lineTo(w, h);
    c.lineTo(0, h);
    c.close();
    c.fillAndStroke();
    c.begin();
    c.moveTo(w - fold, 0);
    c.lineTo(w - fold, fold);
    c.lineTo(w, fold);
    c.stroke();
  }
}

// Part de la hauteur du couvercle sous laquelle commence le tube, là où passe son bord avant.
const CYLINDER_LID = 1.75;

// Cylindre dont le texte est centré dans le tube, sous le couvercle, et non dans toute la
// hauteur de la forme, où il toucherait l'ovale du haut.
class TubeShape extends CylinderShape {
  override getLabelMargins(rect: Rectangle | null): Rectangle | null {
    if (!rect) {
      return null;
    }
    const lid = this.getCylinderSize(rect.x, rect.y, rect.width, rect.height);
    return new Rectangle(0, CYLINDER_LID * lid, 0, 0);
  }
}

// Texte libre et groupe : des rectangles sans fond ni bord, inscrits sous leur propre nom
// pour être reconnus à la relecture.
class TextShape extends RectangleShape {}
class GroupShape extends RectangleShape {}
// Contrainte Merise : une ellipse, inscrite sous son propre nom pour la même raison.
class ConstraintShape extends EllipseShape {}
// Cas d'utilisation : une ellipse, sous son propre nom elle aussi.
class UseCaseShape extends EllipseShape {}

// Acteur : un bonhomme en traits, qui occupe toute la forme ; son nom s'écrit dessous.
class ActorShape extends Shape {
  override paintVertexShape(c: AbstractCanvas2D, x: number, y: number, w: number, h: number): void {
    const head = Math.min(w, h * 0.3) / 2;
    const middle = x + w / 2;
    const neck = y + 2 * head;
    const hips = y + h * 0.68;
    c.ellipse(middle - head, y, 2 * head, 2 * head);
    c.fillAndStroke();
    c.begin();
    c.moveTo(middle, neck);
    c.lineTo(middle, hips);
    c.moveTo(x, neck + (hips - neck) * 0.3);
    c.lineTo(x + w, neck + (hips - neck) * 0.3);
    c.moveTo(middle, hips);
    c.lineTo(x, y + h);
    c.moveTo(middle, hips);
    c.lineTo(x + w, y + h);
    c.stroke();
  }
}

// Un lien s'arrête au bord de l'acteur et de son nom, écrit dessous : il ne passe pas sur
// le texte.
const actorPerimeter: PerimeterFunction = (bounds, vertex, next, orthogonal) => {
  const whole = bounds.clone();
  const label = vertex.text?.boundingBox;
  if (label) {
    whole.add(label);
  }
  return Perimeter.RectanglePerimeter(whole, vertex, next, orthogonal);
};

export function cellText(cell: Cell | null | undefined): string {
  const value: unknown = cell?.getValue();
  return typeof value === 'string' ? value : '';
}

function isMeriseLink(source: Cell | null, target: Cell | null): boolean {
  const shapes = [source, target].map((cell) => String(cell?.getStyle().shape)).sort();
  const merise = shapes.filter((shape) => shape === ENTITY_SHAPE || shape === ASSOCIATION_SHAPE);
  return merise.length < 2 || (shapes[0] === ASSOCIATION_SHAPE && shapes[1] === ENTITY_SHAPE);
}

function isConstraint(cell: Cell | null | undefined): boolean {
  return cell?.getStyle().shape === CONSTRAINT_SHAPE;
}

function isAssociation(cell: Cell): boolean {
  return cell.isVertex() && cell.getStyle().shape === ASSOCIATION_SHAPE;
}

// Donne à une association la taille de son nom et de ses attributs, sans déplacer son centre.
export function fitAssociation(graph: Graph, cell: Cell): void {
  const geometry = cell.getGeometry();
  if (!geometry) {
    return;
  }
  const { attributes, textSize } = nodeFields(cell.getStyle());
  const size = associationSize(cellText(cell), attributes, textSize);
  const fitted = geometry.clone();
  fitted.x = Math.round(geometry.x + (geometry.width - size.width) / 2);
  fitted.y = Math.round(geometry.y + (geometry.height - size.height) / 2);
  fitted.width = size.width;
  fitted.height = size.height;
  graph.getDataModel().setGeometry(cell, fitted);
}

const NOTE_MARGIN = 12;
const NOTE_MIN_WIDTH = 80;
const NOTE_MIN_HEIGHT = 40;
// Hauteur d'une ligne de texte dans la bibliothèque, en proportion du corps.
const LINE_HEIGHT = 1.2;

// Donne à une note la taille de son texte, ligne par ligne, sans déplacer son coin haut
// gauche. Ne fait rien pour une autre forme.
export function fitNote(graph: Graph, cell: Cell): void {
  const geometry = cell.getGeometry();
  const style = cell.getStyle();
  if (!geometry || style.shape !== NOTE_SHAPE) {
    return;
  }
  const fontSize = style.fontSize ?? 13;
  const lines = cellText(cell).split('\n');
  const widest = Math.max(
    ...lines.map((line) => textWidth(line, fontSize, style.fontFamily ?? 'sans-serif')),
  );
  const fitted = geometry.clone();
  // Le coin replié mord sur la droite : le texte garde sa marge de ce côté aussi.
  fitted.width = Math.max(NOTE_MIN_WIDTH, Math.ceil(widest) + 2 * NOTE_MARGIN + NOTE_FOLD);
  fitted.height = Math.max(
    NOTE_MIN_HEIGHT,
    Math.ceil(lines.length * fontSize * LINE_HEIGHT) + 2 * NOTE_MARGIN,
  );
  graph.getDataModel().setGeometry(cell, fitted);
}

const ATTRIBUTE_MARGIN = 12;
const ATTRIBUTES_TOP = 8;
// Largeur moyenne d'un caractère, en proportion du corps : sert quand le navigateur ne sait
// pas mesurer un texte.
const CHARACTER_WIDTH = 0.58;
const UNDERLINE_OFFSET = 0.62;
let measurer: CanvasRenderingContext2D | null | undefined;

function textWidth(text: string, fontSize: number, fontFamily: string): number {
  measurer ??= document.createElement('canvas').getContext('2d');
  if (!measurer) {
    return text.length * fontSize * CHARACTER_WIDTH;
  }
  measurer.font = `${fontSize}px ${fontFamily}`;
  return measurer.measureText(text).width;
}

// Entité ou association : sous le nom, un trait puis une ligne par attribut. L'identifiant
// est souligné d'un trait dessiné, que tous les formats d'export rendent.
class MeriseShape extends RectangleShape {
  override paintForeground(c: AbstractCanvas2D, x: number, y: number, w: number, h: number): void {
    super.paintForeground(c, x, y, w, h);
    const style = this.style as MeriseStyle | null;
    const attributes = style?.attributes ?? [];
    if (!style || attributes.length === 0) {
      return;
    }
    const fontSize = style.fontSize ?? 13;
    const fontFamily = style.fontFamily ?? 'sans-serif';
    // Le bandeau d'une association grandit d'une ligne quand son nom est coupé en deux.
    const title =
      style.shape === ASSOCIATION_SHAPE
        ? associationTitleHeight(cellText(this.state?.cell), nodeFields(style).textSize)
        : MERISE_TITLE_HEIGHT;
    c.begin();
    c.moveTo(x, y + title);
    c.lineTo(x + w, y + title);
    c.stroke();
    c.setFontColor(style.fontColor ?? null);
    c.setFontFamily(fontFamily);
    c.setFontSize(fontSize);
    c.setFontStyle(0);
    c.setStrokeColor(style.fontColor ?? null);
    c.setStrokeWidth(1);
    c.setDashed(false);
    const left = x + ATTRIBUTE_MARGIN;
    for (const [index, attribute] of attributes.entries()) {
      const middle = y + title + ATTRIBUTES_TOP + (index + 0.5) * MERISE_ATTRIBUTE_HEIGHT;
      c.text(
        left,
        middle,
        0,
        0,
        attribute.name,
        'left',
        'middle',
        false,
        '',
        'visible',
        false,
        0,
        '',
      );
      if (attribute.identifier === true) {
        const under = middle + fontSize * UNDERLINE_OFFSET;
        c.begin();
        c.moveTo(left, under);
        c.lineTo(left + textWidth(attribute.name, fontSize, fontFamily), under);
        c.stroke();
      }
    }
  }
}

// Classe : sous le nom, un trait puis les attributs, un trait puis les opérations.
class ClassShape extends RectangleShape {
  override paintForeground(c: AbstractCanvas2D, x: number, y: number, w: number, h: number): void {
    super.paintForeground(c, x, y, w, h);
    const style = this.style as MeriseStyle | null;
    if (!style) {
      return;
    }
    const { attributes, operations } = classCompartments(style.members, style.classKind);
    c.setFontColor(style.fontColor ?? null);
    c.setFontFamily(style.fontFamily ?? 'sans-serif');
    c.setFontSize(style.fontSize ?? 13);
    c.setFontStyle(0);
    let top = y + classTitleHeight(style.classKind);
    for (const members of operations === null ? [attributes] : [attributes, operations]) {
      c.begin();
      c.moveTo(x, top);
      c.lineTo(x + w, top);
      c.stroke();
      for (const [index, member] of members.entries()) {
        const middle = top + CLASS_COMPARTMENT_PADDING + (index + 0.5) * CLASS_MEMBER_HEIGHT;
        const text = memberText(member, style.classKind);
        c.text(
          x + ATTRIBUTE_MARGIN,
          middle,
          0,
          0,
          text,
          'left',
          'middle',
          false,
          '',
          'visible',
          false,
          0,
          '',
        );
      }
      top += compartmentHeight(members.length);
    }
  }
}

function isClass(cell: Cell | null | undefined): cell is Cell {
  return cell?.isVertex() === true && cell.getStyle().shape === CLASS_SHAPE;
}

// Donne à une classe la hauteur de ses membres et l'élargit pour eux, sans la déplacer.
// Ne fait rien pour une autre forme.
export function fitClass(graph: Graph, cell: Cell): void {
  const geometry = cell.getGeometry();
  if (!geometry || !isClass(cell)) {
    return;
  }
  const { members, classKind, textSize } = nodeFields(cell.getStyle());
  const size = classSize(cellText(cell), members, classKind, textSize);
  const fitted = geometry.clone();
  fitted.width = Math.max(geometry.width, size.width);
  fitted.height = size.height;
  graph.getDataModel().setGeometry(cell, fitted);
}

// Écart d'un texte de bout de lien : le long du lien, pour dégager la forme et la pointe,
// puis de côté, pour dégager le trait.
const END_ALONG = 18;
const END_ASIDE = 11;

// Place du texte écrit près d'un bout de lien : `end` est le bout, `next` le point suivant
// du tracé, `side` le côté du trait (1 ou -1). Le texte, centré sur ce point, s'écarte
// d'autant plus qu'il est large dans la direction concernée.
export function endLabelPlace(
  end: DiagramPoint,
  next: DiagramPoint,
  width: number,
  side: 1 | -1,
): DiagramPoint {
  const length = Math.hypot(next.x - end.x, next.y - end.y) || 1;
  const along = { x: (next.x - end.x) / length, y: (next.y - end.y) / length };
  // La normale qui monte ; pour un trait vertical, celle qui part à droite.
  const up = along.x === 0 ? { x: 1, y: 0 } : { x: along.y, y: -along.x };
  const normal = up.y > 0 ? { x: -up.x, y: -up.y } : up;
  const forward = END_ALONG + (width / 2) * Math.abs(along.x);
  const aside = side * (END_ASIDE + (width / 2) * Math.abs(normal.x));
  return {
    x: end.x + along.x * forward + normal.x * aside,
    y: end.y + along.y * forward + normal.y * aside,
  };
}

// Lien d'un diagramme de classes : près de chaque bout, la multiplicité d'un côté du trait
// et le rôle de l'autre. Ils sont dessinés avec le lien : tous les formats d'export les
// rendent.
class ClassLinkShape extends ConnectorShape {
  override paintEdgeShape(c: AbstractCanvas2D, pts: Point[]): void {
    super.paintEdgeShape(c, pts);
    const style = this.style as MeriseStyle | null;
    if (!style || pts.length < 2) {
      return;
    }
    const fontSize = style.fontSize ?? 13;
    const fontFamily = style.fontFamily ?? 'sans-serif';
    c.setFontColor(style.fontColor ?? null);
    c.setFontFamily(fontFamily);
    c.setFontSize(fontSize);
    c.setFontStyle(0);
    const last = pts.length - 1;
    const ends = [
      { end: pts[0], next: pts[1], above: style.sourceMultiplicity, below: style.sourceRole },
      {
        end: pts[last],
        next: pts[last - 1],
        above: style.targetMultiplicity,
        below: style.targetRole,
      },
    ];
    for (const { end, next, above, below } of ends) {
      for (const [text, side] of [
        [above, 1],
        [below, -1],
      ] as const) {
        if (!text) {
          continue;
        }
        const place = endLabelPlace(end, next, textWidth(text, fontSize, fontFamily), side);
        c.text(
          place.x,
          place.y,
          0,
          0,
          text,
          'center',
          'middle',
          false,
          '',
          'visible',
          false,
          0,
          '',
        );
      }
    }
  }
}

// État : sous son nom, un trait puis ses activités internes, quand il en a.
class StateShape extends RectangleShape {
  override paintForeground(c: AbstractCanvas2D, x: number, y: number, w: number, h: number): void {
    super.paintForeground(c, x, y, w, h);
    const style = this.style as MeriseStyle | null;
    const lines = activityLines(style?.activities);
    if (!style || lines.length === 0) {
      return;
    }
    c.setFontColor(style.fontColor ?? null);
    c.setFontFamily(style.fontFamily ?? 'sans-serif');
    c.setFontSize(style.fontSize ?? 13);
    c.setFontStyle(0);
    c.begin();
    c.moveTo(x, y + STATE_TITLE_HEIGHT);
    c.lineTo(x + w, y + STATE_TITLE_HEIGHT);
    c.stroke();
    for (const [index, line] of lines.entries()) {
      const middle =
        y + STATE_TITLE_HEIGHT + STATE_ACTIVITIES_PADDING + (index + 0.5) * STATE_ACTIVITY_HEIGHT;
      c.text(
        x + ATTRIBUTE_MARGIN,
        middle,
        0,
        0,
        line,
        'left',
        'middle',
        false,
        '',
        'visible',
        false,
        0,
        '',
      );
    }
  }
}

// État initial : un disque plein, de la couleur du trait.
class InitialShape extends EllipseShape {
  override paintVertexShape(c: AbstractCanvas2D, x: number, y: number, w: number, h: number): void {
    c.setFillColor(this.style?.strokeColor ?? null);
    c.ellipse(x, y, w, h);
    c.fillAndStroke();
  }
}

// État final : un disque plein dans un cercle.
class FinalShape extends EllipseShape {
  override paintVertexShape(c: AbstractCanvas2D, x: number, y: number, w: number, h: number): void {
    c.ellipse(x, y, w, h);
    c.fillAndStroke();
    c.setFillColor(this.style?.strokeColor ?? null);
    c.ellipse(x + w * 0.25, y + h * 0.25, w * 0.5, h * 0.5);
    c.fillAndStroke();
  }
}

function isState(cell: Cell | null | undefined): cell is Cell {
  return cell?.isVertex() === true && cell.getStyle().shape === STATE_SHAPE;
}

// Agrandit un état pour son nom et ses activités, sans le déplacer ni le rétrécir. Ne fait
// rien pour une autre forme.
export function fitState(graph: Graph, cell: Cell): void {
  const geometry = cell.getGeometry();
  if (!geometry || !isState(cell)) {
    return;
  }
  const { activities, textSize } = nodeFields(cell.getStyle());
  const size = stateSize(cellText(cell), activities, textSize);
  const fitted = geometry.clone();
  fitted.width = Math.max(geometry.width, size.width);
  fitted.height = Math.max(geometry.height, size.height);
  graph.getDataModel().setGeometry(cell, fitted);
}

// Mode du schéma dessiné dans chaque graphe : il n'est porté par aucune cellule.
const MODES = new WeakMap<Graph, DiagramMode>();

export function graphMode(graph: Graph): DiagramMode {
  return MODES.get(graph) ?? 'free';
}

export function createGraph(container: HTMLElement, plugins?: GraphPluginConstructor[]): Graph {
  ShapeRegistry.add(NOTE_SHAPE, NoteShape);
  ShapeRegistry.add(TEXT_SHAPE, TextShape);
  ShapeRegistry.add(GROUP_SHAPE, GroupShape);
  ShapeRegistry.add(ENTITY_SHAPE, MeriseShape);
  ShapeRegistry.add(ASSOCIATION_SHAPE, MeriseShape);
  ShapeRegistry.add(CONSTRAINT_SHAPE, ConstraintShape);
  ShapeRegistry.add(ACTOR_SHAPE, ActorShape);
  ShapeRegistry.add(USE_CASE_SHAPE, UseCaseShape);
  ShapeRegistry.add(CLASS_SHAPE, ClassShape);
  ShapeRegistry.add(CLASS_LINK_SHAPE, ClassLinkShape);
  ShapeRegistry.add(STATE_SHAPE, StateShape);
  ShapeRegistry.add(INITIAL_SHAPE, InitialShape);
  ShapeRegistry.add(FINAL_SHAPE, FinalShape);
  PerimeterRegistry.add(ACTOR_PERIMETER, actorPerimeter);
  const graph = new Graph(container, undefined, plugins);
  // Après la création du graphe, qui inscrit les formes de la bibliothèque : celle-ci
  // remplace son cylindre.
  ShapeRegistry.add('cylinder', TubeShape);
  // Pas d'icône de repli sur les conteneurs et les groupes.
  graph.options.foldingEnabled = false;
  // Une forme ou un lien créés sans style prennent celui du format par défaut.
  // Les réglages de la bibliothèque sont complétés, pas remplacés : elle y tient le contour
  // auquel s'accrochent les liens.
  const stylesheet = graph.getStylesheet();
  Object.assign(stylesheet.getDefaultVertexStyle(), nodeStyle({ shape: 'rectangle' }));
  Object.assign(stylesheet.getDefaultEdgeStyle(), edgeStyle({}));
  // Un lien Merise affiche sa cardinalité et son rôle, qui ne sont pas dans son étiquette.
  const cellLabel = graph.getLabel.bind(graph);
  graph.getLabel = (cell) => {
    const label = cellLabel(cell);
    if (cell?.isEdge()) {
      return linkLabel(cell.getStyle(), label ?? '');
    }
    // Une interface et une énumération s'annoncent au-dessus de leur nom.
    const stereotype = isClass(cell) ? classStereotype(nodeFields(cell.getStyle()).classKind) : '';
    if (stereotype !== '') {
      return `${stereotype}\n${label ?? ''}`;
    }
    // Le nom d'une association trop long pour sa largeur maximale s'écrit sur deux lignes.
    return cell && isAssociation(cell)
      ? wrapAssociationName(label ?? '', nodeFields(cell.getStyle()).textSize).join('\n')
      : label;
  };
  // Une association renommée reprend la taille de son nom, autour de son centre ; une note
  // celle de son texte.
  const renameCell = graph.cellLabelChanged.bind(graph);
  graph.cellLabelChanged = (cell, value, autoSize) => {
    renameCell(cell, value, autoSize);
    if (isAssociation(cell)) {
      fitAssociation(graph, cell);
    }
    fitNote(graph, cell);
    fitClass(graph, cell);
    fitState(graph, cell);
  };
  // Dans un MCD, un lien relie une entité et une association ; une note ou un texte se
  // relie à tout, pour annoter.
  const canConnect = graph.isValidConnection.bind(graph);
  graph.isValidConnection = (source, target) =>
    canConnect(source, target) && (graphMode(graph) !== 'merise' || isMeriseLink(source, target));
  spreadAnchors(graph);
  // Un lien qui part d'une forme et y revient s'y accroche à l'aplomb de ses coudes : sa
  // boucle reste faite de traits droits.
  const isOrthogonal = graph.isOrthogonal.bind(graph);
  graph.isOrthogonal = (edge) =>
    edge.getVisibleTerminal(true) === edge.getVisibleTerminal(false) || isOrthogonal(edge);
  // Une forme déplacée ou redimensionnée fait recalculer ses liens : les coudes posés à
  // la main ne correspondent plus à sa place.
  graph.resetEdgesOnMove = true;
  graph.resetEdgesOnResize = true;
  // Un lien tracé depuis ou vers une contrainte Merise est en pointillé. Seul un lien
  // nouveau, encore sans style, est concerné : celui d'un schéma relu garde le sien.
  const addEdge = graph.addEdge.bind(graph);
  graph.addEdge = (edge, parent, source, target, index) => {
    if (edge.getStyle().dashed === undefined && [source, target].some(isConstraint)) {
      edge.setStyle({ ...edge.getStyle(), dashed: true });
    }
    return addEdge(edge, parent, source, target, index);
  };
  graph.addListener(InternalEvent.CELLS_MOVED, (_sender: unknown, event: EventObject) =>
    moveLoops(
      graph,
      event.getProperty('cells') as Cell[],
      event.getProperty('dx') as number,
      event.getProperty('dy') as number,
    ),
  );
  return graph;
}

// Un lien qui part d'une forme et y revient la suit quand elle se déplace : la
// bibliothèque laisserait ses coudes sur place.
function moveLoops(graph: Graph, cells: Cell[], dx: number, dy: number): void {
  const loops = new Set(
    cells.flatMap((cell) =>
      cell.edges.filter((edge) => edge.source === cell && edge.target === cell),
    ),
  );
  for (const edge of loops) {
    const geometry = edge.getGeometry()?.clone();
    if (geometry?.points?.length) {
      geometry.points = geometry.points.map((point) => new Point(point.x + dx, point.y + dy));
      graph.getDataModel().setGeometry(edge, geometry);
    }
  }
}

function absolutePosition(cell: Cell | null): DiagramPoint {
  let x = 0;
  let y = 0;
  for (let current = cell; current; current = current.getParent()) {
    const geometry = current.getGeometry();
    x += geometry?.x ?? 0;
    y += geometry?.y ?? 0;
  }
  return { x, y };
}

function insertNode(graph: Graph, node: DiagramNode, cells: Map<string, Cell>): void {
  const parent = node.parent === undefined ? undefined : cells.get(node.parent);
  // La bibliothèque place une forme par rapport à sa forme parente.
  const offset = absolutePosition(parent ?? null);
  cells.set(
    node.id,
    graph.insertVertex({
      parent: parent ?? graph.getDefaultParent(),
      id: node.id,
      value: node.text ?? '',
      position: [node.x - offset.x, node.y - offset.y],
      size: [node.width, node.height],
      style: nodeStyle(node),
    }),
  );
}

// Écart entre le haut de la boucle d'un lien qui revient à sa forme et son étiquette, écrite
// au-dessus pour ne pas la recouvrir.
const LOOP_LABEL_OFFSET = -14;

// Remonte l'étiquette d'un lien qui part d'une forme et y revient.
export function raiseLoopLabel(geometry: Geometry): void {
  geometry.offset = new Point(0, LOOP_LABEL_OFFSET);
}

// Place de la cardinalité le long du lien, comptée du milieu (0) vers un bout (1) : près
// de l'entité qu'elle concerne.
export const CARDINALITY_PLACE = 0.6;

function insertEdge(
  graph: Graph,
  edge: DiagramEdge,
  cells: Map<string, Cell>,
  mode: DiagramMode,
): void {
  const source = cells.get(edge.source);
  const cell = graph.insertEdge({
    parent: graph.getDefaultParent(),
    id: edge.id,
    value: edge.label ?? '',
    source,
    target: cells.get(edge.target),
    style: edgeStyle(edge, defaultEndArrow(mode)),
  });
  const geometry = cell.getGeometry();
  if (geometry && edge.points) {
    geometry.points = edge.points.map((point) => new Point(point.x, point.y));
  }
  if (geometry && edge.source === edge.target) {
    raiseLoopLabel(geometry);
  }
  if (geometry && edge.cardinality) {
    const fromEntity = source?.getStyle().shape === ENTITY_SHAPE;
    geometry.x = fromEntity ? -CARDINALITY_PLACE : CARDINALITY_PLACE;
  }
}

// Une forme parente est insérée avant celles qu'elle porte, quel que soit leur ordre.
function parentsFirst(nodes: DiagramNode[]): DiagramNode[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const depth = (node: DiagramNode): number => {
    const parent = node.parent === undefined ? undefined : byId.get(node.parent);
    return parent ? depth(parent) + 1 : 0;
  };
  return [...nodes].sort((a, b) => depth(a) - depth(b));
}

// Règle le mode du schéma dessiné : un lien tracé à la main y prend la pointe du mode.
export function setGraphMode(graph: Graph, mode: DiagramMode): void {
  MODES.set(graph, mode);
  Object.assign(graph.getStylesheet().getDefaultEdgeStyle(), edgeStyle({}, defaultEndArrow(mode)));
}

export function drawDiagram(graph: Graph, diagram: Diagram): void {
  const cells = new Map<string, Cell>();
  setGraphMode(graph, diagram.mode);
  graph.batchUpdate(() => {
    for (const node of parentsFirst(diagram.nodes)) {
      insertNode(graph, node, cells);
    }
    for (const edge of diagram.edges) {
      insertEdge(graph, edge, cells, diagram.mode);
    }
  });
}

function descendants(parent: Cell): Cell[] {
  return parent.getChildren().flatMap((cell) => [cell, ...descendants(cell)]);
}

// Identifiants que le schéma ne doit pas donner : ceux que portent déjà d'autres éléments
// du modèle dont il est une vue.
const RESERVED = new WeakMap<Graph, Set<string>>();

// Peut être rappelé quand le modèle change : les identifiants créés entre-temps ailleurs,
// ou libérés ici, restent hors d'atteinte.
export function reserveIds(graph: Graph, ids: Iterable<string>): void {
  const known = RESERVED.get(graph);
  if (known) {
    for (const id of ids) {
      known.add(id);
    }
    return;
  }
  const reserved = new Set(ids);
  RESERVED.set(graph, reserved);
  // La bibliothèque numérote elle-même les formes et les liens qu'on lui ajoute : elle
  // saute les numéros déjà pris ailleurs dans le modèle.
  const model = graph.getDataModel();
  const createId = model.createId.bind(model);
  model.createId = (cell) => {
    let id = createId(cell);
    while (reserved.has(id)) {
      id = createId(cell);
    }
    return id;
  };
}

export function reservedIds(graph: Graph): ReadonlySet<string> {
  return RESERVED.get(graph) ?? new Set();
}

// Donne un identifiant aux formes et aux liens créés à la main, qui n'en ont pas. Il est
// posé sur la cellule : elle le garde aux lectures suivantes.
function nameCells(cells: Cell[], reserved: ReadonlySet<string>): void {
  const taken = new Set<string | null>([...reserved, ...cells.map((cell) => cell.getId())]);
  let next = 1;
  for (const cell of cells) {
    if (!cell.getId()) {
      const prefix = cell.isEdge() ? 'edge' : 'node';
      while (taken.has(`${prefix}-${next}`)) {
        next += 1;
      }
      cell.setId(`${prefix}-${next}`);
      taken.add(`${prefix}-${next}`);
    }
  }
}

// Une forme copiée emporte les identifiants de ses attributs ou de ses membres : le doublon
// en reçoit de nouveaux, posés sur la cellule comme les identifiants des formes.
function nameListed(
  cells: Cell[],
  reserved: ReadonlySet<string>,
  key: 'attributes' | 'members',
  prefix: string,
): void {
  const listed = (cell: Cell): { id: string }[] => (cell.getStyle() as MeriseStyle)[key] ?? [];
  // Un attribut garde son identifiant, même réservé : c'est le sien dans le modèle. Seul
  // un second attribut du même identifiant, venu d'une copie, en reçoit un nouveau, pris
  // hors de tout ce qui existe déjà.
  const seen = new Set<string | null>(cells.map((cell) => cell.getId()));
  const used = new Set<string | null>([
    ...reserved,
    ...seen,
    ...cells.flatMap((cell) => listed(cell).map((item) => item.id)),
  ]);
  let next = 1;
  for (const cell of cells) {
    const items = listed(cell);
    const named = items.map((item) => {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        return item;
      }
      while (used.has(`${prefix}-${next}`)) {
        next += 1;
      }
      const id = `${prefix}-${next}`;
      used.add(id);
      seen.add(id);
      return { ...item, id };
    });
    if (named.some((item, index) => item !== items[index])) {
      cell.setStyle({ ...cell.getStyle(), [key]: named } as MeriseStyle);
    }
  }
}

function readNode(cell: Cell, position: DiagramPoint, parent: string | undefined): DiagramNode {
  const geometry = cell.getGeometry();
  return {
    id: cell.getId() ?? '',
    ...nodeFields(cell.getStyle()),
    x: Math.round(position.x),
    y: Math.round(position.y),
    width: Math.max(1, Math.round(geometry?.width ?? 1)),
    height: Math.max(1, Math.round(geometry?.height ?? 1)),
    ...(cellText(cell) === '' ? {} : { text: cellText(cell) }),
    ...(parent === undefined ? {} : { parent }),
  };
}

// Un lien dont un bout n'est pas accroché n'a pas de place dans le format : il est ignoré.
function readEdge(cell: Cell, offset: DiagramPoint, mode: DiagramMode): DiagramEdge | null {
  const source = cell.getTerminal(true)?.getId();
  const target = cell.getTerminal(false)?.getId();
  if (!source || !target) {
    return null;
  }
  const points = (cell.getGeometry()?.points ?? []).map((point) => ({
    x: Math.round(point.x + offset.x),
    y: Math.round(point.y + offset.y),
  }));
  return {
    id: cell.getId() ?? '',
    source,
    target,
    ...edgeFields(cell.getStyle(), defaultEndArrow(mode)),
    ...(cellText(cell) === '' ? {} : { label: cellText(cell) }),
    ...(points.length > 0 ? { points } : {}),
  };
}

// Parcourt les cellules dans leur ordre d'empilement, une forme avant celles qu'elle porte.
function readCells(parent: Cell, offset: DiagramPoint, diagram: Diagram, parentId?: string): void {
  for (const cell of parent.getChildren()) {
    const geometry = cell.getGeometry();
    if (cell.isEdge()) {
      const edge = readEdge(cell, offset, diagram.mode);
      if (edge) {
        diagram.edges.push(edge);
      }
    } else if (cell.isVertex() && geometry) {
      const position = { x: offset.x + geometry.x, y: offset.y + geometry.y };
      diagram.nodes.push(readNode(cell, position, parentId));
      readCells(cell, position, diagram, cell.getId() ?? undefined);
    }
  }
}

export function readDiagram(graph: Graph): Diagram {
  const diagram: Diagram = { version: 1, mode: graphMode(graph), nodes: [], edges: [] };
  const cells = descendants(graph.getDefaultParent());
  nameCells(cells, reservedIds(graph));
  nameListed(cells, reservedIds(graph), 'attributes', 'attr');
  nameListed(cells, reservedIds(graph), 'members', 'member');
  readCells(graph.getDefaultParent(), { x: 0, y: 0 }, diagram);
  return diagram;
}
