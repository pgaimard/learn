import { Cell, CellState, ConnectionConstraint, Graph, Point } from '@maxgraph/core';
import { ORTHOGONAL } from './diagram-style';

// Point d'attache des liens coudés sur une forme. Il est toujours calculé, jamais posé à la
// main : un lien seul sur un côté part de son milieu ; plusieurs liens se partagent le côté,
// rangés selon l'endroit où ils vont, pour ne pas se croiser.

export type Side = 'left' | 'right' | 'top' | 'bottom';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

function center(box: Box): { x: number; y: number } {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// Côté de la forme tourné vers la cible. L'écart est rapporté à la taille de la forme : une
// cible placée sous une forme large part bien du bas, pas d'un côté.
export function facingSide(shape: Box, target: Box): Side {
  const from = center(shape);
  const to = center(target);
  const dx = (to.x - from.x) / Math.max(shape.width, 1);
  const dy = (to.y - from.y) / Math.max(shape.height, 1);
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'right' : 'left';
  }
  return dy >= 0 ? 'bottom' : 'top';
}

// Place du lien de ce rang parmi ceux du même côté, en fraction de la largeur et de la
// hauteur de la forme : un lien seul est au milieu, deux sont au tiers et aux deux tiers.
export function anchorPoint(side: Side, rank: number, count: number): { x: number; y: number } {
  const along = (rank + 1) / (count + 1);
  switch (side) {
    case 'left':
      return { x: 0, y: along };
    case 'right':
      return { x: 1, y: along };
    case 'top':
      return { x: along, y: 0 };
    default:
      return { x: along, y: 1 };
  }
}

function isOrthogonal(edge: Cell): boolean {
  return edge.getStyle().edgeStyle === ORTHOGONAL;
}

// Ce vers quoi part le lien depuis cette forme : son premier coude posé à la main s'il en a,
// sinon la forme de l'autre bout.
function destination(graph: Graph, edge: Cell, shape: Cell): Box | null {
  const fromSource = edge.getTerminal(true) === shape;
  const other = edge.getTerminal(!fromSource);
  if (!other || other === shape) {
    return null;
  }
  const points = edge.getGeometry()?.points ?? [];
  const hint = fromSource ? points.at(0) : points.at(-1);
  if (hint) {
    const view = graph.getView();
    const origin = view.getTranslate();
    const scale = view.getScale();
    return { x: (hint.x + origin.x) * scale, y: (hint.y + origin.y) * scale, width: 0, height: 0 };
  }
  return graph.getView().getState(other);
}

// Position de la destination le long du côté : elle range les liens d'un même côté.
function position(side: Side, target: Box): number {
  return side === 'left' || side === 'right' ? center(target).y : center(target).x;
}

function anchor(graph: Graph, edge: Cell, shape: CellState): { x: number; y: number } | null {
  const target = destination(graph, edge, shape.cell);
  if (!target) {
    return null;
  }
  const side = facingSide(shape, target);
  // Liens coudés qui partent du même côté de la forme, rangés selon leur destination.
  const sameSide = shape.cell.edges
    .filter(isOrthogonal)
    .flatMap((sibling) => {
      const goal = destination(graph, sibling, shape.cell);
      return goal && facingSide(shape, goal) === side
        ? [{ sibling, at: position(side, goal) }]
        : [];
    })
    .sort(
      (a, b) => a.at - b.at || (a.sibling.getId() ?? '').localeCompare(b.sibling.getId() ?? ''),
    );
  const rank = sameSide.findIndex((entry) => entry.sibling === edge);
  return rank < 0 ? null : anchorPoint(side, rank, sameSide.length);
}

// Fait calculer par la bibliothèque le point d'attache des liens coudés. Rien n'est écrit
// dans le schéma : le calcul est refait à chaque affichage.
export function spreadAnchors(graph: Graph): void {
  const floating = graph.getConnectionConstraint.bind(graph);
  graph.getConnectionConstraint = (edge, terminal, source) => {
    const point = terminal && isOrthogonal(edge.cell) ? anchor(graph, edge.cell, terminal) : null;
    return point
      ? new ConnectionConstraint(new Point(point.x, point.y), true)
      : floating(edge, terminal, source);
  };
}
