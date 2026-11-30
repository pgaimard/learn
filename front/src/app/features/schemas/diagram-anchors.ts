import { Cell, CellState, ConnectionConstraint, Graph, Point } from '@maxgraph/core';
import { GROUP_SHAPE, ORTHOGONAL } from './diagram-style';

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

// Où est la cible par rapport à la forme sur un axe : avant (-1), après (1), ou en regard (0)
// quand leurs étendues se recouvrent.
function gap(start: number, size: number, targetStart: number, targetSize: number): -1 | 0 | 1 {
  if (targetStart >= start + size) {
    return 1;
  }
  return targetStart + targetSize <= start ? -1 : 0;
}

function horizontal(direction: number): Side {
  return direction > 0 ? 'right' : 'left';
}

function vertical(direction: number): Side {
  return direction > 0 ? 'bottom' : 'top';
}

// Côté de la forme tourné vers la cible : celui qui lui fait face si elle est en regard,
// sinon celui de l'axe où elle est la plus éloignée.
export function facingSide(shape: Box, target: Box): Side {
  const gapX = gap(shape.x, shape.width, target.x, target.width);
  const gapY = gap(shape.y, shape.height, target.y, target.height);
  const dx = center(target).x - center(shape).x;
  const dy = center(target).y - center(shape).y;
  if (gapX !== 0 && gapY === 0) {
    return horizontal(gapX);
  }
  if (gapY !== 0 && gapX === 0) {
    return vertical(gapY);
  }
  return Math.abs(dx) >= Math.abs(dy) ? horizontal(dx) : vertical(dy);
}

// Vrai si le segment horizontal ou vertical qui joint les deux points traverse la boîte.
function crosses(box: Box, from: { x: number; y: number }, to: { x: number; y: number }): boolean {
  const left = Math.min(from.x, to.x);
  const right = Math.max(from.x, to.x);
  const top = Math.min(from.y, to.y);
  const bottom = Math.max(from.y, to.y);
  return left < box.x + box.width && right > box.x && top < box.y + box.height && bottom > box.y;
}

// Vrai si l'équerre qui passe par ce coin, de la source à la cible, ne traverse aucune forme.
function isClear(
  source: Box,
  target: Box,
  corner: { x: number; y: number },
  obstacles: Box[],
): boolean {
  return !obstacles.some(
    (box) => crosses(box, center(source), corner) || crosses(box, corner, center(target)),
  );
}

// Côtés par lesquels un lien coudé quitte sa source et atteint sa cible, pour faire le moins
// de coudes possible sans traverser d'autre forme : face à face quand les formes sont en
// regard ; en équerre (un seul coude) quand elles sont en diagonale et que la voie est
// libre ; sinon en baïonnette (deux coudes), entre deux côtés qui se font face.
export function sidesBetween(
  source: Box,
  target: Box,
  obstacles: Box[] = [],
): { source: Side; target: Side } {
  const gapX = gap(source.x, source.width, target.x, target.width);
  const gapY = gap(source.y, source.height, target.y, target.height);
  if (gapX === 0 || gapY === 0) {
    return { source: facingSide(source, target), target: facingSide(target, source) };
  }
  const from = center(source);
  const to = center(target);
  const wide = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y);
  // Les deux équerres possibles : partir à l'horizontale puis arriver à la verticale, ou
  // l'inverse. Celle qui suit l'axe le plus long est essayée d'abord.
  const across = {
    sides: { source: horizontal(gapX), target: vertical(-gapY) },
    corner: { x: to.x, y: from.y },
  };
  const down = {
    sides: { source: vertical(gapY), target: horizontal(-gapX) },
    corner: { x: from.x, y: to.y },
  };
  for (const route of wide ? [across, down] : [down, across]) {
    if (isClear(source, target, route.corner, obstacles)) {
      return route.sides;
    }
  }
  return wide
    ? { source: horizontal(gapX), target: horizontal(-gapX) }
    : { source: vertical(gapY), target: vertical(-gapY) };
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

function isGroup(cell: Cell): boolean {
  return cell.getStyle().shape === GROUP_SHAPE;
}

function isOrthogonal(edge: Cell): boolean {
  return edge.getStyle().edgeStyle === ORTHOGONAL;
}

function isAncestor(ancestor: Cell, cell: Cell): boolean {
  for (let parent = cell.getParent(); parent; parent = parent.getParent()) {
    if (parent === ancestor) {
      return true;
    }
  }
  return false;
}

function descendants(parent: Cell): Cell[] {
  return parent.getChildren().flatMap((cell) => [cell, ...descendants(cell)]);
}

// Formes qu'un lien entre ces deux-là ne doit pas traverser : toutes les autres, sauf les
// groupes, qui ne dessinent rien, et celles qui contiennent l'une des deux ou y sont contenues.
function obstacles(graph: Graph, source: Cell, target: Cell): Box[] {
  const view = graph.getView();
  const ends = [source, target];
  return descendants(graph.getDefaultParent()).flatMap((cell) => {
    const related = ends.some(
      (end) => cell === end || isAncestor(cell, end) || isAncestor(end, cell),
    );
    const state = cell.isVertex() && !related && !isGroup(cell) ? view.getState(cell) : null;
    return state ? [state] : [];
  });
}

interface Departure {
  // Côté de la forme par lequel passe le lien.
  side: Side;
  // Position de ce qu'il vise le long de ce côté : elle range les liens d'un même côté.
  toward: number;
}

function hintBox(graph: Graph, hint: Point): Box {
  const view = graph.getView();
  const origin = view.getTranslate();
  const scale = view.getScale();
  return { x: (hint.x + origin.x) * scale, y: (hint.y + origin.y) * scale, width: 0, height: 0 };
}

// Côté par lequel le lien quitte ou atteint cette forme. Un coude posé à la main l'emporte :
// le lien passe par le côté tourné vers lui. Sinon les deux bouts sont choisis ensemble.
function departure(graph: Graph, edge: Cell, shape: CellState): Departure | null {
  const fromSource = edge.getTerminal(true) === shape.cell;
  const other = edge.getTerminal(!fromSource);
  const otherState = other && other !== shape.cell ? graph.getView().getState(other) : null;
  if (!otherState) {
    return null;
  }
  const points = edge.getGeometry()?.points ?? [];
  const hint = fromSource ? points.at(0) : points.at(-1);
  if (hint) {
    const target = hintBox(graph, hint);
    const side = facingSide(shape, target);
    return { side, toward: along(side, target) };
  }
  const blocked = obstacles(graph, shape.cell, otherState.cell);
  const sides = fromSource
    ? sidesBetween(shape, otherState, blocked)
    : sidesBetween(otherState, shape, blocked);
  const side = fromSource ? sides.source : sides.target;
  const otherSide = fromSource ? sides.target : sides.source;
  return { side, toward: rankAlong(side, otherSide, shape, otherState) };
}

function isHorizontal(side: Side): boolean {
  return side === 'left' || side === 'right';
}

// Plus loin que toute position d'un schéma : range les liens en équerre aux bouts du côté.
const BEYOND = 1e7;

// Position qui range le lien parmi ceux du même côté. Un lien en équerre tourne après être
// sorti : il se place au bout du côté vers lequel il tourne, et celui qui tourne le plus tôt
// est le plus au bout, pour ne pas couper les autres.
function rankAlong(side: Side, otherSide: Side, shape: Box, other: Box): number {
  if (isHorizontal(side) === isHorizontal(otherSide)) {
    return along(side, other);
  }
  const dx = center(other).x - center(shape).x;
  const dy = center(other).y - center(shape).y;
  const [turn, depth] = isHorizontal(side) ? [dy, dx] : [dx, dy];
  return Math.sign(turn) * (BEYOND - Math.abs(depth));
}

function along(side: Side, target: Box): number {
  return side === 'left' || side === 'right' ? center(target).y : center(target).x;
}

function anchor(graph: Graph, edge: Cell, shape: CellState): { x: number; y: number } | null {
  const own = departure(graph, edge, shape);
  if (!own) {
    return null;
  }
  // Liens coudés qui passent par le même côté de la forme, rangés selon ce qu'ils visent.
  const sameSide = shape.cell.edges
    .filter(isOrthogonal)
    .flatMap((sibling) => {
      const other = departure(graph, sibling, shape);
      return other?.side === own.side ? [{ sibling, toward: other.toward }] : [];
    })
    .sort(
      (a, b) =>
        a.toward - b.toward || (a.sibling.getId() ?? '').localeCompare(b.sibling.getId() ?? ''),
    );
  const rank = sameSide.findIndex((entry) => entry.sibling === edge);
  return rank < 0 ? null : anchorPoint(own.side, rank, sameSide.length);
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
  // Le point d'attache d'un lien dépend de ses voisins : à chaque changement du schéma, tous
  // les liens coudés sont recalculés, pas seulement ceux de la forme touchée.
  const redraw = graph.graphModelChanged.bind(graph);
  graph.graphModelChanged = (changes) => {
    const view = graph.getView();
    for (const cell of descendants(graph.getDefaultParent())) {
      if (cell.isEdge() && isOrthogonal(cell)) {
        view.invalidate(cell, false, false);
      }
    }
    redraw(changes);
  };
}
