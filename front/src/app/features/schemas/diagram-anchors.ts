import { AbstractGraph, Cell, CellState, EdgeStyleRegistry, Point } from '@maxgraph/core';
import { HEADINGS, routeLink } from './diagram-route';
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

// Côté par lequel rejoindre un coude posé à la main. En diagonale, c'est le côté le plus
// proche de lui : le lien fait un court trajet pour sortir, puis longe le segment que le coude
// fixe, là où on l'a tiré.
export function sideToward(shape: Box, hint: { x: number; y: number }): Side {
  const point = { ...hint, width: 0, height: 0 };
  const gapX = gap(shape.x, shape.width, hint.x, 0);
  const gapY = gap(shape.y, shape.height, hint.y, 0);
  if (gapX === 0 || gapY === 0) {
    return facingSide(shape, point);
  }
  const outX = gapX > 0 ? hint.x - (shape.x + shape.width) : shape.x - hint.x;
  const outY = gapY > 0 ? hint.y - (shape.y + shape.height) : shape.y - hint.y;
  return outX <= outY ? horizontal(gapX) : vertical(gapY);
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
function obstacles(graph: AbstractGraph, source: Cell, target: Cell): Box[] {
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
  // Vrai quand un coude posé à la main a décidé du côté.
  hinted: boolean;
}

// Coude en coordonnées de l'écran, comme les boîtes des formes.
function onScreen(graph: AbstractGraph, hint: Point): { x: number; y: number } {
  const view = graph.getView();
  const origin = view.getTranslate();
  const scale = view.getScale();
  return { x: (hint.x + origin.x) * scale, y: (hint.y + origin.y) * scale };
}

function stateOf(graph: AbstractGraph, cell: Cell | null): CellState | null {
  return cell ? graph.getView().getState(cell) : null;
}

function contains(box: Box, spot: { x: number; y: number }): boolean {
  return (
    spot.x >= box.x &&
    spot.x <= box.x + box.width &&
    spot.y >= box.y &&
    spot.y <= box.y + box.height
  );
}

// Coudes posés à la main dont le tracé tient compte. Ceux qui tombent dans la forme de départ,
// en tête, ou dans la forme d'arrivée, en queue, sont écartés : la bibliothèque en pose là
// quand on tire un segment, et un lien ne passe pas sous ses propres formes.
function outerHints(graph: AbstractGraph, edge: Cell, points?: Point[] | null): Point[] {
  const source = stateOf(graph, edge.getTerminal(true));
  const target = stateOf(graph, edge.getTerminal(false));

  const hints = [...(points ?? edge.getGeometry()?.points ?? [])];
  while (source && hints.length > 0 && contains(source, onScreen(graph, hints[0]))) {
    hints.shift();
  }
  while (target && hints.length > 0 && contains(target, onScreen(graph, hints[hints.length - 1]))) {
    hints.pop();
  }
  return hints;
}

// Côté par lequel le lien quitte ou atteint cette forme. Un coude posé à la main l'emporte :
// le lien passe par le côté tourné vers lui. Sinon les deux bouts sont choisis ensemble.
// points : coudes à prendre à la place de ceux du schéma, pendant qu'un segment est tiré.
function departure(
  graph: AbstractGraph,
  edge: Cell,
  shape: CellState,
  points?: Point[],
): Departure | null {
  const fromSource = edge.getTerminal(true) === shape.cell;
  const other = edge.getTerminal(!fromSource);
  const otherState = other && other !== shape.cell ? graph.getView().getState(other) : null;
  if (!otherState) {
    return null;
  }
  const hints = outerHints(graph, edge, points);
  const hint = fromSource ? hints.at(0) : hints.at(-1);
  if (hint) {
    const target = onScreen(graph, hint);
    const side = sideToward(shape, target);
    return { side, toward: isHorizontal(side) ? target.y : target.x, hinted: true };
  }
  const blocked = obstacles(graph, shape.cell, otherState.cell);
  const sides = fromSource
    ? sidesBetween(shape, otherState, blocked)
    : sidesBetween(otherState, shape, blocked);
  const side = fromSource ? sides.source : sides.target;
  const otherSide = fromSource ? sides.target : sides.source;
  return { side, toward: rankAlong(side, otherSide, shape, otherState), hinted: false };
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

// Place du lien sur un côté de la forme : le côté, le point à l'écran (sur le rectangle qui
// entoure la forme) et le nombre de liens coudés qui partagent ce côté.
interface Slot {
  side: Side;
  point: { x: number; y: number };
  count: number;
  hinted: boolean;
}

function slot(graph: AbstractGraph, edge: Cell, shape: CellState, points?: Point[]): Slot | null {
  const own = departure(graph, edge, shape, points);
  if (!own) {
    return null;
  }
  // Liens coudés qui passent par le même côté de la forme, rangés selon ce qu'ils visent.
  const sameSide = shape.cell.edges
    .filter(isOrthogonal)
    .flatMap((sibling) => {
      const other = sibling === edge ? own : departure(graph, sibling, shape);
      return other?.side === own.side ? [{ sibling, toward: other.toward }] : [];
    })
    .sort(
      (a, b) =>
        a.toward - b.toward || (a.sibling.getId() ?? '').localeCompare(b.sibling.getId() ?? ''),
    );
  const rank = sameSide.findIndex((entry) => entry.sibling === edge);
  const place = anchorPoint(own.side, Math.max(rank, 0), Math.max(sameSide.length, 1));
  return {
    side: own.side,
    point: { x: shape.x + place.x * shape.width, y: shape.y + place.y * shape.height },
    count: sameSide.length,
    hinted: own.hinted,
  };
}

const OPPOSITE: Record<Side, Side> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
// Distance gardée entre un point d'attache déplacé et le coin de la forme, à l'échelle 1.
const CORNER_MARGIN = 8;

// Un lien seul sur son côté, face au côté d'où il vient, se met à la hauteur de l'autre bout
// plutôt qu'au milieu : il arrive tout droit au lieu de faire un décroché. Quand les deux
// bouts sont seuls, c'est l'arrivée qui s'aligne sur le départ.
function aligned(graph: AbstractGraph, edge: Cell, shape: CellState, own: Slot): Slot {
  const fromSource = edge.getTerminal(true) === shape.cell;
  const otherState = stateOf(graph, edge.getTerminal(!fromSource));
  const peer = otherState ? slot(graph, edge, otherState) : null;
  const yields = peer && !peer.hinted && (peer.count > 1 || !fromSource);
  if (own.count !== 1 || own.hinted || !peer || !yields || peer.side !== OPPOSITE[own.side]) {
    return own;
  }
  const margin = CORNER_MARGIN * graph.getView().getScale();
  const fits = (value: number, start: number, size: number): boolean =>
    value >= start + margin && value <= start + size - margin;
  if (isHorizontal(own.side)) {
    return fits(peer.point.y, shape.y, shape.height)
      ? { ...own, point: { x: own.point.x, y: peer.point.y } }
      : own;
  }
  return fits(peer.point.x, shape.x, shape.width)
    ? { ...own, point: { x: peer.point.x, y: own.point.y } }
    : own;
}

// Point d'attache du lien sur cette forme, à l'écran, et côté par lequel il passe.
function attachment(
  graph: AbstractGraph,
  edge: Cell,
  shape: CellState,
  points?: Point[],
): { side: Side; point: Point } | null {
  const own = slot(graph, edge, shape, points);
  if (!own) {
    return null;
  }
  const { side, point } = aligned(graph, edge, shape, own);
  // Sur une ellipse ou un losange, le point est ramené sur le contour, sans quitter la
  // droite par laquelle le lien sort.
  const heading = HEADINGS[side];
  const reach = shape.width + shape.height;
  const outside = new Point(point.x + heading.x * reach, point.y + heading.y * reach);
  const onBox = new Point(point.x, point.y);
  return { side, point: graph.getView().getPerimeterPoint(shape, outside, true) ?? onBox };
}

// Distance dont un lien s'écarte d'une forme quand il doit la contourner, à l'échelle 1.
const STUB = 20;

// Tracé des liens coudés, à la place de celui de la bibliothèque. Il fixe lui-même les deux
// points d'attache : ils ne se déplacent pas à la main, et le lien en part toujours
// perpendiculairement au côté. hints : coudes posés à la main, ou ceux d'un segment en train
// d'être tiré.
function route(
  state: CellState,
  source: CellState | null,
  target: CellState | null,
  hints: Point[] | null,
  result: Point[],
): void {
  const graph = state.view.graph;
  const points = hints ?? [];
  const start = source ? attachment(graph, state.cell, source, points) : null;
  const end = target ? attachment(graph, state.cell, target, points) : null;
  if (!start || !end) {
    return;
  }
  const corners = outerHints(graph, state.cell, points).flatMap(
    (hint) => state.view.transformControlPoint(state, hint) ?? [],
  );
  const path = routeLink(
    start.point,
    HEADINGS[start.side],
    end.point,
    HEADINGS[end.side],
    corners,
    STUB * state.view.getScale(),
  );
  // La bibliothèque passe le point de départ en tête du résultat, et relit le point d'arrivée
  // sur le lien une fois le tracé rendu : les deux sont posés ici.
  result[0] = start.point;
  result.push(...path.map((spot) => new Point(spot.x, spot.y)));
  state.absolutePoints[Math.max(state.absolutePoints.length - 1, 1)] = end.point;
}

// Inscrit le tracé coudé de l'application dans la bibliothèque. Rien de ce qu'il calcule n'est
// écrit dans le schéma : le calcul est refait à chaque affichage.
export function spreadAnchors(graph: AbstractGraph): void {
  // Les segments du tracé se déplacent à la souris, comme ceux du tracé de la bibliothèque.
  EdgeStyleRegistry.add(ORTHOGONAL, route, { handlerKind: 'segment', isOrthogonal: true });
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
