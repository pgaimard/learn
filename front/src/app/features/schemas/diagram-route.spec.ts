import { HEADINGS, routeLink, Spot } from './diagram-route';

const { left, right, top, bottom } = HEADINGS;

// Sens de chaque segment du lien : « h » horizontal, « v » vertical.
function segments(start: Spot, corners: Spot[], end: Spot): string {
  const all = [start, ...corners, end];
  return all
    .slice(1)
    .map((spot, index) => (spot.y === all[index].y ? 'h' : 'v'))
    .join('');
}

describe('routeLink', () => {
  it('va tout droit entre deux côtés qui se font face et sont alignés', () => {
    expect(routeLink({ x: 100, y: 50 }, right, { x: 300, y: 50 }, left)).toEqual([]);
  });

  it('fait une baïonnette, le décroché à mi-chemin, quand ils ne sont pas alignés', () => {
    expect(routeLink({ x: 100, y: 50 }, right, { x: 300, y: 90 }, left)).toEqual([
      { x: 200, y: 50 },
      { x: 200, y: 90 },
    ]);
  });

  it('fait un seul coude entre deux côtés en équerre', () => {
    expect(routeLink({ x: 60, y: 100 }, bottom, { x: 300, y: 250 }, left)).toEqual([
      { x: 60, y: 250 },
    ]);
    expect(routeLink({ x: 100, y: 50 }, right, { x: 300, y: 200 }, top)).toEqual([
      { x: 300, y: 50 },
    ]);
  });

  it('dépasse la forme d’arrivée pour la rejoindre par un côté qui ne regarde pas le départ', () => {
    const start = { x: 100, y: 50 };
    const end = { x: 300, y: 90 };

    // Les deux formes sont quittées par la droite : le lien va au-delà de l'arrivée, puis revient.
    const corners = routeLink(start, right, end, right);

    expect(corners).toEqual([
      { x: 320, y: 50 },
      { x: 320, y: 90 },
    ]);
  });

  it('part perpendiculairement au côté vers un coude posé à la main', () => {
    const start = { x: 120, y: 30 };
    const end = { x: 300, y: 250 };

    // Coudes d'un segment vertical tiré à droite de la forme.
    const corners = routeLink(start, right, end, left, [
      { x: 190, y: 100 },
      { x: 190, y: 250 },
    ]);

    expect(corners).toEqual([
      { x: 190, y: 30 },
      { x: 190, y: 250 },
    ]);
    expect(segments(start, corners, end)).toBe('hvh');
  });

  it('arrive perpendiculairement au côté depuis le dernier coude', () => {
    const start = { x: 100, y: 50 };
    const end = { x: 300, y: 200 };

    const corners = routeLink(start, right, end, top, [{ x: 200, y: 120 }]);

    expect(segments(start, corners, end).at(-1)).toBe('v');
    expect(segments(start, corners, end).at(0)).toBe('h');
  });

  it('contourne la forme quand le coude est derrière le côté de départ', () => {
    const start = { x: 100, y: 50 };

    const corners = routeLink(start, right, { x: 300, y: 300 }, top, [{ x: 40, y: 150 }]);

    // Il sort d'abord à l'horizontale, à l'écart de la forme, avant de revenir vers le coude.
    expect(corners[0]).toEqual({ x: 120, y: 50 });
    expect(corners[1]).toEqual({ x: 120, y: 150 });
  });

  it('ne garde ni point en double ni point au milieu d’un segment droit', () => {
    const corners = routeLink({ x: 0, y: 0 }, right, { x: 300, y: 100 }, left, [
      { x: 100, y: 0 },
      { x: 150, y: 0 },
      { x: 150, y: 100 },
      { x: 200, y: 100 },
    ]);

    expect(corners).toEqual([
      { x: 150, y: 0 },
      { x: 150, y: 100 },
    ]);
  });

  it('ne laisse pas dépasser un trait quand un coude fait revenir le lien sur ses pas', () => {
    // Le coude est à gauche de la droite par laquelle le lien monte, la cible à droite.
    const corners = routeLink({ x: 60, y: 150 }, top, { x: 320, y: -90 }, left, [
      { x: 50, y: -90 },
    ]);

    expect(corners).toEqual([{ x: 60, y: -90 }]);
  });

  it('ne produit que des segments horizontaux ou verticaux', () => {
    const start = { x: 0, y: 0 };
    const end = { x: 400, y: 300 };

    const corners = routeLink(start, bottom, end, right, [
      { x: 80, y: 120 },
      { x: 260, y: 40 },
    ]);
    const all = [start, ...corners, end];

    for (const [index, spot] of all.slice(1).entries()) {
      expect(spot.x === all[index].x || spot.y === all[index].y).toBe(true);
    }
  });
});
