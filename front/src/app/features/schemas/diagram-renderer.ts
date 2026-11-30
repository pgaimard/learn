import { AbstractCanvas2D, Cell, Graph, Point, Shape, ShapeRegistry } from '@maxgraph/core';
import { Diagram, DiagramEdge, DiagramNode } from './diagram';
import { edgeStyle, nodeStyle, NOTE_SHAPE } from './diagram-style';

// Dessine un schéma avec la bibliothèque de dessin. Ce fichier est le seul qui la charge
// pour l'affichage : il s'importe à la demande, quand un contenu porte un schéma.

const NOTE_FOLD = 12;
// Marge gardée autour du dessin, pour que les traits du bord ne soient pas rognés.
const MARGIN = 4;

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

function insertNode(graph: Graph, node: DiagramNode, cells: Map<string, Cell>): void {
  const parent = node.parent === undefined ? undefined : cells.get(node.parent);
  // La bibliothèque place une forme par rapport à sa forme parente.
  const offset = parent ? absolutePosition(parent) : { x: 0, y: 0 };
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

function absolutePosition(cell: Cell): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (let current: Cell | null = cell; current; current = current.getParent()) {
    const geometry = current.getGeometry();
    x += geometry?.x ?? 0;
    y += geometry?.y ?? 0;
  }
  return { x, y };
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

function draw(graph: Graph, diagram: Diagram): void {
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

// Garde du dessin ce qui se voit : la bibliothèque y ajoute des tracés invisibles, qui ne
// servent qu'à la souris.
function staticDrawing(graph: Graph, source: SVGSVGElement): SVGSVGElement {
  const bounds = graph.getGraphBounds();
  const width = Math.ceil(bounds.width) + 2 * MARGIN;
  const height = Math.ceil(bounds.height) + 2 * MARGIN;
  const drawing = source.cloneNode(true) as SVGSVGElement;
  for (const hidden of drawing.querySelectorAll('[visibility="hidden"]')) {
    hidden.remove();
  }
  for (const element of drawing.querySelectorAll('[pointer-events], [style]')) {
    element.removeAttribute('pointer-events');
    element.removeAttribute('style');
  }
  drawing.removeAttribute('style');
  drawing.setAttribute(
    'viewBox',
    `${Math.floor(bounds.x) - MARGIN} ${Math.floor(bounds.y) - MARGIN} ${width} ${height}`,
  );
  drawing.setAttribute('width', String(width));
  drawing.setAttribute('height', String(height));
  return drawing;
}

// Rend le dessin d'un schéma, sans interaction. Ses couleurs sont des variables de la
// feuille de style : il suit le thème de la page où il est placé.
export function renderDiagram(diagram: Diagram): SVGSVGElement {
  ShapeRegistry.add(NOTE_SHAPE, NoteShape);
  // La bibliothèque mesure les textes : elle a besoin d'un conteneur dans la page.
  const stage = document.createElement('div');
  stage.style.cssText = 'position:absolute;left:-10000px;top:0;width:10px;height:10px;';
  document.body.append(stage);
  const graph = new Graph(stage);
  // Pas d'icône de repli sur les conteneurs et les groupes.
  graph.options.foldingEnabled = false;
  try {
    draw(graph, diagram);
    const source = stage.querySelector('svg');
    if (!source) {
      throw new Error('La bibliothèque de dessin n’a rien rendu.');
    }
    return staticDrawing(graph, source);
  } finally {
    graph.destroy();
    stage.remove();
  }
}
