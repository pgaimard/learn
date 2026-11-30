import { Graph } from '@maxgraph/core';
import { Diagram } from './diagram';
import { anchorPoint, facingSide, sidesBetween, sideToward } from './diagram-anchors';
import { createGraph, drawDiagram } from './diagram-graph';

const SHAPE = { x: 100, y: 100, width: 120, height: 60 };

function box(x: number, y: number): typeof SHAPE {
  return { x, y, width: 120, height: 60 };
}

describe('facingSide', () => {
  it('donne le côté tourné vers la cible', () => {
    expect(facingSide(SHAPE, box(400, 100))).toBe('right');
    expect(facingSide(SHAPE, box(-300, 120))).toBe('left');
    expect(facingSide(SHAPE, box(100, 400))).toBe('bottom');
    expect(facingSide(SHAPE, box(120, -200))).toBe('top');
  });

  it('part du bas d’une forme large vers une cible placée dessous, même décalée', () => {
    const wide = { x: 0, y: 0, width: 600, height: 60 };

    expect(facingSide(wide, box(400, 200))).toBe('bottom');
  });
});

describe('sideToward', () => {
  it('passe par le côté qui fait face au coude', () => {
    expect(sideToward(SHAPE, { x: 400, y: 120 })).toBe('right');
    expect(sideToward(SHAPE, { x: 150, y: 400 })).toBe('bottom');
  });

  it('passe, en diagonale, par le côté le plus proche du coude', () => {
    // Juste à droite de la forme, bien plus bas : un court départ à droite, puis la descente.
    expect(sideToward(SHAPE, { x: 240, y: 400 })).toBe('right');
    // Juste sous la forme, bien plus à droite : un court départ vers le bas.
    expect(sideToward(SHAPE, { x: 600, y: 180 })).toBe('bottom');
  });
});

describe('sidesBetween', () => {
  it('relie face à face deux formes en regard', () => {
    expect(sidesBetween(SHAPE, box(400, 110))).toEqual({ source: 'right', target: 'left' });
    expect(sidesBetween(SHAPE, box(130, 400))).toEqual({ source: 'bottom', target: 'top' });
  });

  it('relie en équerre deux formes en diagonale, le long de l’axe le plus long d’abord', () => {
    expect(sidesBetween(SHAPE, box(500, 300))).toEqual({ source: 'right', target: 'top' });
    expect(sidesBetween(SHAPE, box(300, 600))).toEqual({ source: 'bottom', target: 'left' });
    expect(sidesBetween(SHAPE, box(-400, -100))).toEqual({ source: 'left', target: 'bottom' });
  });

  it('prend l’autre équerre quand une forme barre la première', () => {
    const onTheWay = box(300, 100);

    expect(sidesBetween(SHAPE, box(500, 300), [onTheWay])).toEqual({
      source: 'bottom',
      target: 'left',
    });
  });

  it('passe en baïonnette, entre deux côtés qui se font face, quand les deux équerres sont barrées', () => {
    const obstacles = [box(300, 100), box(100, 300)];

    expect(sidesBetween(SHAPE, box(500, 300), obstacles)).toEqual({
      source: 'right',
      target: 'left',
    });
  });
});

describe('anchorPoint', () => {
  it('centre un lien seul sur son côté', () => {
    expect(anchorPoint('right', 0, 1)).toEqual({ x: 1, y: 0.5 });
    expect(anchorPoint('top', 0, 1)).toEqual({ x: 0.5, y: 0 });
  });

  it('répartit plusieurs liens à intervalles égaux sur le côté', () => {
    expect([0, 1, 2].map((rank) => anchorPoint('left', rank, 3).y)).toEqual([0.25, 0.5, 0.75]);
    expect([0, 1].map((rank) => anchorPoint('bottom', rank, 2).x)).toEqual([1 / 3, 2 / 3]);
  });
});

describe('points d’attache des liens coudés', () => {
  let container: HTMLElement;
  let graph: Graph;

  const diagram: Diagram = {
    version: 1,
    mode: 'free',
    nodes: [
      { id: 'a', shape: 'rectangle', x: 0, y: 150, width: 120, height: 60 },
      { id: 'haut', shape: 'rectangle', x: 320, y: 0, width: 120, height: 60 },
      { id: 'bas', shape: 'rectangle', x: 320, y: 300, width: 120, height: 60 },
      { id: 'dessous', shape: 'rectangle', x: 0, y: 400, width: 120, height: 60 },
    ],
    edges: [
      // Déclaré avant le lien vers le haut : l'ordre du schéma ne décide pas du rang.
      { id: 'vers-bas', source: 'a', target: 'bas', routing: 'orthogonal' },
      { id: 'vers-haut', source: 'a', target: 'haut', routing: 'orthogonal' },
      { id: 'vers-dessous', source: 'a', target: 'dessous', routing: 'orthogonal' },
      { id: 'droit', source: 'a', target: 'haut' },
    ],
  };

  function start(id: string): { x: number; y: number } {
    const cell = graph.getDataModel().getCell(id);
    const point = cell ? graph.getView().getState(cell)?.absolutePoints.at(0) : null;
    if (!point) {
      throw new Error(`Lien non tracé : ${id}`);
    }
    return { x: Math.round(point.x), y: Math.round(point.y) };
  }

  // Points du lien tel qu'il est tracé, de son départ à son arrivée.
  function path(id: string): number[][] {
    const cell = graph.getDataModel().getCell(id);
    const points = cell ? (graph.getView().getState(cell)?.absolutePoints ?? []) : [];
    return points.map((point) => [Math.round(point?.x ?? NaN), Math.round(point?.y ?? NaN)]);
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    graph = createGraph(container);
    drawDiagram(graph, diagram);
  });

  afterEach(() => {
    graph.destroy();
    container.remove();
  });

  it('partage le côté entre deux liens, rangés selon leur destination', () => {
    expect(start('vers-haut')).toEqual({ x: 120, y: 170 });
    expect(start('vers-bas')).toEqual({ x: 120, y: 190 });
  });

  it('laisse au milieu du côté le lien qui y est seul', () => {
    expect(start('vers-dessous')).toEqual({ x: 60, y: 210 });
  });

  it('range deux liens en équerre du même côté pour qu’ils ne se coupent pas', () => {
    graph.destroy();
    graph = createGraph(container);
    drawDiagram(graph, {
      version: 1,
      mode: 'free',
      nodes: [
        { id: 'a', shape: 'rectangle', x: 0, y: 0, width: 120, height: 60 },
        { id: 'proche', shape: 'rectangle', x: 200, y: 300, width: 120, height: 60 },
        { id: 'loin', shape: 'rectangle', x: 200, y: 600, width: 120, height: 60 },
      ],
      edges: [
        { id: 'vers-proche', source: 'a', target: 'proche', routing: 'orthogonal' },
        { id: 'vers-loin', source: 'a', target: 'loin', routing: 'orthogonal' },
      ],
    });

    // Les deux sortent par le bas puis tournent à droite : celui qui tourne le plus tôt est
    // le plus à droite.
    expect(start('vers-proche')).toEqual({ x: 80, y: 60 });
    expect(start('vers-loin')).toEqual({ x: 40, y: 60 });
  });

  it('met un lien seul sur son côté à la hauteur de l’autre bout, pour arriver tout droit', () => {
    graph.destroy();
    graph = createGraph(container);
    drawDiagram(graph, {
      version: 1,
      mode: 'free',
      nodes: [
        { id: 'a', shape: 'rectangle', x: 0, y: 100, width: 120, height: 90 },
        { id: 'haut', shape: 'rectangle', x: 300, y: 0, width: 120, height: 60 },
        { id: 'face', shape: 'rectangle', x: 300, y: 115, width: 120, height: 60 },
        { id: 'bas', shape: 'rectangle', x: 300, y: 300, width: 120, height: 60 },
      ],
      edges: [
        { id: 'vers-haut', source: 'a', target: 'haut', routing: 'orthogonal' },
        { id: 'vers-face', source: 'a', target: 'face', routing: 'orthogonal' },
        { id: 'vers-bas', source: 'a', target: 'bas', routing: 'orthogonal' },
      ],
    });
    // Trois liens se partagent le côté droit de « a » ; celui du milieu arrive droit sur
    // « face », qui déplace son point d'attache au lieu de le garder au milieu.
    expect(path('vers-face').map(([, y]) => y)).toEqual([145, 145]);
  });

  it('ignore un coude posé sous la forme de départ', () => {
    graph.destroy();
    graph = createGraph(container);
    drawDiagram(graph, {
      version: 1,
      mode: 'free',
      nodes: [
        { id: 'a', shape: 'rectangle', x: 0, y: 150, width: 120, height: 60 },
        { id: 'loin', shape: 'rectangle', x: 320, y: -120, width: 120, height: 60 },
      ],
      edges: [
        {
          id: 'lien',
          source: 'a',
          target: 'loin',
          routing: 'orthogonal',
          points: [
            { x: 50, y: 180 },
            { x: 50, y: -90 },
          ],
        },
      ],
    });
    // Il sort par le haut, au milieu, monte, puis tourne une fois vers la cible.
    expect(path('lien')).toEqual([
      [60, 150],
      [60, -90],
      [320, -90],
    ]);
  });

  it('ne compte pas un lien droit parmi les liens coudés du côté', () => {
    expect(start('droit')).not.toEqual({ x: 120, y: 180 });
    expect(start('vers-haut').y + start('vers-bas').y).toBe(360);
  });
});
