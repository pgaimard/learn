import {
  AbstractCanvas2D,
  Cell,
  CylinderShape,
  Graph,
  GraphPluginConstructor,
  Point,
  Rectangle,
  RectangleShape,
  Shape,
  ShapeRegistry,
} from '@maxgraph/core';
import { Diagram, DiagramEdge, DiagramNode, DiagramPoint } from './diagram';
import { spreadAnchors } from './diagram-anchors';
import {
  edgeFields,
  edgeStyle,
  GROUP_SHAPE,
  nodeFields,
  nodeStyle,
  NOTE_SHAPE,
  TEXT_SHAPE,
} from './diagram-style';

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

export function createGraph(container: HTMLElement, plugins?: GraphPluginConstructor[]): Graph {
  ShapeRegistry.add(NOTE_SHAPE, NoteShape);
  ShapeRegistry.add(TEXT_SHAPE, TextShape);
  ShapeRegistry.add(GROUP_SHAPE, GroupShape);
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
  spreadAnchors(graph);
  // Une forme déplacée ou redimensionnée fait recalculer ses liens : les coudes posés à
  // la main ne correspondent plus à sa place.
  graph.resetEdgesOnMove = true;
  graph.resetEdgesOnResize = true;
  return graph;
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

function insertEdge(graph: Graph, edge: DiagramEdge, cells: Map<string, Cell>): void {
  const cell = graph.insertEdge({
    parent: graph.getDefaultParent(),
    id: edge.id,
    value: edge.label ?? '',
    source: cells.get(edge.source),
    target: cells.get(edge.target),
    style: edgeStyle(edge),
  });
  const geometry = cell.getGeometry();
  if (geometry && edge.points) {
    geometry.points = edge.points.map((point) => new Point(point.x, point.y));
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

export function drawDiagram(graph: Graph, diagram: Diagram): void {
  const cells = new Map<string, Cell>();
  graph.batchUpdate(() => {
    for (const node of parentsFirst(diagram.nodes)) {
      insertNode(graph, node, cells);
    }
    for (const edge of diagram.edges) {
      insertEdge(graph, edge, cells);
    }
  });
}

function text(cell: Cell): string {
  const value: unknown = cell.getValue();
  return typeof value === 'string' ? value : '';
}

function descendants(parent: Cell): Cell[] {
  return parent.getChildren().flatMap((cell) => [cell, ...descendants(cell)]);
}

// Donne un identifiant aux formes et aux liens créés à la main, qui n'en ont pas. Il est
// posé sur la cellule : elle le garde aux lectures suivantes.
function nameCells(cells: Cell[]): void {
  const taken = new Set(cells.map((cell) => cell.getId()));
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

function readNode(cell: Cell, position: DiagramPoint, parent: string | undefined): DiagramNode {
  const geometry = cell.getGeometry();
  return {
    id: cell.getId() ?? '',
    ...nodeFields(cell.getStyle()),
    x: Math.round(position.x),
    y: Math.round(position.y),
    width: Math.max(1, Math.round(geometry?.width ?? 1)),
    height: Math.max(1, Math.round(geometry?.height ?? 1)),
    ...(text(cell) === '' ? {} : { text: text(cell) }),
    ...(parent === undefined ? {} : { parent }),
  };
}

// Un lien dont un bout n'est pas accroché n'a pas de place dans le format : il est ignoré.
function readEdge(cell: Cell, offset: DiagramPoint): DiagramEdge | null {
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
    ...edgeFields(cell.getStyle()),
    ...(text(cell) === '' ? {} : { label: text(cell) }),
    ...(points.length > 0 ? { points } : {}),
  };
}

// Parcourt les cellules dans leur ordre d'empilement, une forme avant celles qu'elle porte.
function readCells(parent: Cell, offset: DiagramPoint, diagram: Diagram, parentId?: string): void {
  for (const cell of parent.getChildren()) {
    const geometry = cell.getGeometry();
    if (cell.isEdge()) {
      const edge = readEdge(cell, offset);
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
  const diagram: Diagram = { version: 1, mode: 'free', nodes: [], edges: [] };
  nameCells(descendants(graph.getDefaultParent()));
  readCells(graph.getDefaultParent(), { x: 0, y: 0 }, diagram);
  return diagram;
}
