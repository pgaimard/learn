// Tracé d'un lien coudé entre ses deux points d'attache. Il part et arrive toujours
// perpendiculairement au côté de la forme, fait le moins de coudes possible et passe par les
// coudes posés à la main, dans l'ordre.

export interface Spot {
  x: number;
  y: number;
}

// Sens dans lequel le lien s'éloigne d'un côté : vers la gauche, la droite, le haut ou le bas.
export type Heading = Readonly<Spot>;

export const HEADINGS = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
} as const;

// Distance parcourue le long du sens donné pour aller d'un point à l'autre.
function ahead(from: Spot, heading: Heading, to: Spot): number {
  return (to.x - from.x) * heading.x + (to.y - from.y) * heading.y;
}

function isHorizontal(heading: Heading): boolean {
  return heading.x !== 0;
}

function step(from: Spot, heading: Heading, distance: number): Spot {
  return { x: from.x + heading.x * distance, y: from.y + heading.y * distance };
}

// Coin d'une équerre qui quitte « from » dans le sens donné puis tourne vers « to ».
function corner(from: Spot, heading: Heading, to: Spot): Spot {
  return isHorizontal(heading) ? { x: to.x, y: from.y } : { x: from.x, y: to.y };
}

// Points par lesquels passer pour quitter « from » dans le sens donné et rejoindre « to ».
// Si « to » n'est pas devant, le lien s'écarte d'abord de la forme, puis le contourne.
function leave(from: Spot, heading: Heading, to: Spot, stub: number): Spot[] {
  if (ahead(from, heading, to) > 0) {
    const turn = corner(from, heading, to);
    return turn.x === to.x && turn.y === to.y ? [] : [turn];
  }
  const out = step(from, heading, stub);
  return [out, isHorizontal(heading) ? { x: out.x, y: to.y } : { x: to.x, y: out.y }];
}

// Tracé sans coude posé à la main, entre deux côtés.
function direct(start: Spot, leaving: Heading, end: Spot, arriving: Heading, stub: number): Spot[] {
  const facing = leaving.x === -arriving.x && leaving.y === -arriving.y;
  const square = leaving.x * arriving.x + leaving.y * arriving.y === 0;
  if (square) {
    // En équerre : un seul coude, là où les deux directions se croisent.
    const turn = corner(start, leaving, end);
    if (ahead(start, leaving, turn) > 0 && ahead(end, arriving, turn) > 0) {
      return [turn];
    }
  }
  if (facing && ahead(start, leaving, end) > 0) {
    // Face à face : tout droit si les deux points sont alignés, sinon en baïonnette, le
    // décroché à mi-chemin.
    const middle = step(start, leaving, ahead(start, leaving, end) / 2);
    const back = corner(end, arriving, middle);
    return middle.x === back.x && middle.y === back.y ? [] : [middle, back];
  }
  // Côtés qui ne se regardent pas : le lien s'écarte des deux formes avant de les joindre.
  const out = step(start, leaving, stub);
  const into = step(end, arriving, stub);
  // Il poursuit dans son sens de départ jusqu'à la hauteur de l'arrivée, puis tourne.
  const turn = isHorizontal(leaving) ? { x: into.x, y: out.y } : { x: out.x, y: into.y };
  return [out, turn, into];
}

// Tracé qui passe par les coudes posés à la main. Entre deux coudes qui ne sont pas alignés,
// le lien tourne une fois, en changeant de direction par rapport au segment précédent.
function through(
  start: Spot,
  leaving: Heading,
  end: Spot,
  arriving: Heading,
  hints: Spot[],
  stub: number,
): Spot[] {
  const path = [...leave(start, leaving, hints[0], stub), hints[0]];
  for (const next of hints.slice(1)) {
    const last = path[path.length - 1];
    const before = path.at(-2) ?? start;
    if (last.x !== next.x && last.y !== next.y) {
      path.push(before.y === last.y ? { x: last.x, y: next.y } : { x: next.x, y: last.y });
    }
    path.push(next);
  }
  return [...path, ...leave(end, arriving, hints[hints.length - 1], stub).reverse()];
}

// Retire les points en double et ceux qui sont au milieu d'un segment droit.
function simplify(start: Spot, path: Spot[], end: Spot): Spot[] {
  const all = [start, ...path, end];
  return all.filter((spot, index) => {
    const before = all[index - 1];
    const after = all[index + 1];
    if (!before || !after) {
      return false;
    }
    const repeated = spot.x === before.x && spot.y === before.y;
    // Au milieu d'un segment droit : aligné avec ses voisins, et entre eux. Un point où le
    // lien rebrousse chemin est gardé.
    const between =
      (spot.x - before.x) * (after.x - spot.x) >= 0 &&
      (spot.y - before.y) * (after.y - spot.y) >= 0;
    const aligned =
      between &&
      ((before.x === spot.x && spot.x === after.x) || (before.y === spot.y && spot.y === after.y));
    return !repeated && !aligned;
  });
}

// Coudes du lien, de son point de départ à son point d'arrivée, ces deux points exclus.
export function routeLink(
  start: Spot,
  leaving: Heading,
  end: Spot,
  arriving: Heading,
  hints: Spot[] = [],
  stub = 20,
): Spot[] {
  const path =
    hints.length > 0
      ? through(start, leaving, end, arriving, hints, stub)
      : direct(start, leaving, end, arriving, stub);
  return simplify(start, path, end);
}
