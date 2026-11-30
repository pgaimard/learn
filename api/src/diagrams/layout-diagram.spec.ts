import { DiagramDraft, DiagramNode } from './diagram.js';
import { layoutDiagram } from './layout-diagram.js';
import { validateDiagram } from './validate-diagram.js';

function draft(
  nodes: DiagramDraft['nodes'],
  edges: DiagramDraft['edges'] = [],
): DiagramDraft {
  return { version: 1, mode: 'free', nodes, edges };
}

function overlap(a: DiagramNode, b: DiagramNode): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

function byId(nodes: DiagramNode[], id: string): DiagramNode {
  const found = nodes.find((node) => node.id === id);
  if (!found) {
    throw new Error(`Forme absente : ${id}`);
  }
  return found;
}

describe('layoutDiagram', () => {
  it('place les formes d’une ébauche et rend un schéma que la liste blanche accepte', async () => {
    const result = await layoutDiagram(
      draft(
        [
          { id: 'a', shape: 'rectangle', text: 'Client' },
          { id: 'b', shape: 'diamond', text: 'Autorisé ?' },
          { id: 'c', shape: 'cylinder', text: 'Base' },
        ],
        [
          { id: 'ab', source: 'a', target: 'b' },
          { id: 'bc', source: 'b', target: 'c', routing: 'orthogonal' },
        ],
      ),
    );

    expect(validateDiagram(result)).toEqual([]);
    expect(result.edges).toHaveLength(2);
  });

  it('range les formes de gauche à droite en suivant les liens, sans chevauchement', async () => {
    const { nodes } = await layoutDiagram(
      draft(
        [
          { id: 'fin', shape: 'rectangle', text: 'Fin' },
          { id: 'debut', shape: 'rectangle', text: 'Début' },
          { id: 'milieu', shape: 'rectangle', text: 'Milieu' },
          { id: 'autre', shape: 'rectangle', text: 'Autre branche' },
        ],
        [
          { id: '1', source: 'debut', target: 'milieu' },
          { id: '2', source: 'milieu', target: 'fin' },
          { id: '3', source: 'debut', target: 'autre' },
        ],
      ),
    );

    expect(byId(nodes, 'debut').x).toBeLessThan(byId(nodes, 'milieu').x);
    expect(byId(nodes, 'milieu').x).toBeLessThan(byId(nodes, 'fin').x);
    for (const [index, node] of nodes.entries()) {
      for (const other of nodes.slice(index + 1)) {
        expect(overlap(node, other)).toBe(false);
      }
    }
  });

  it('pose les formes sur la grille', async () => {
    const { nodes } = await layoutDiagram(
      draft(
        [
          {
            id: 'a',
            shape: 'rectangle',
            text: 'Un texte de longueur quelconque',
          },
          { id: 'b', shape: 'ellipse', text: 'B' },
        ],
        [{ id: 'ab', source: 'a', target: 'b' }],
      ),
    );

    for (const node of nodes) {
      expect(
        [node.x, node.y, node.width, node.height].map((value) => value % 10),
      ).toEqual([0, 0, 0, 0]);
    }
  });

  it('agrandit une forme pour son texte, et garde la taille donnée', async () => {
    const { nodes } = await layoutDiagram(
      draft([
        { id: 'court', shape: 'rectangle', text: 'A' },
        {
          id: 'long',
          shape: 'rectangle',
          text: 'Serveur d’authentification de la passerelle',
        },
        { id: 'lignes', shape: 'note', text: 'un\ndeux\ntrois\nquatre\ncinq' },
        {
          id: 'fixe',
          shape: 'rectangle',
          text: 'Taille imposée',
          width: 300,
          height: 90,
        },
      ]),
    );

    expect(byId(nodes, 'court')).toMatchObject({ width: 120, height: 60 });
    expect(byId(nodes, 'long').width).toBeGreaterThan(300);
    expect(byId(nodes, 'lignes').height).toBeGreaterThan(100);
    expect(byId(nodes, 'fixe')).toMatchObject({ width: 300, height: 90 });
  });

  it('range les formes d’un conteneur à l’intérieur, sous son titre', async () => {
    const { nodes } = await layoutDiagram(
      draft(
        [
          { id: 'zone', shape: 'container', text: 'Réseau local' },
          { id: 'a', shape: 'rectangle', text: 'Poste', parent: 'zone' },
          { id: 'b', shape: 'rectangle', text: 'Filtre', parent: 'zone' },
          { id: 'dehors', shape: 'rectangle', text: 'Serveur' },
        ],
        [
          { id: 'ab', source: 'a', target: 'b' },
          { id: 'bd', source: 'b', target: 'dehors' },
        ],
      ),
    );
    const zone = byId(nodes, 'zone');

    for (const id of ['a', 'b']) {
      const child = byId(nodes, id);
      expect(child.x).toBeGreaterThanOrEqual(zone.x);
      expect(child.y).toBeGreaterThanOrEqual(zone.y + 26);
      expect(child.x + child.width).toBeLessThanOrEqual(zone.x + zone.width);
      expect(child.y + child.height).toBeLessThanOrEqual(zone.y + zone.height);
    }
    expect(overlap(zone, byId(nodes, 'dehors'))).toBe(false);
  });

  it('ne déplace rien quand toutes les formes sont placées, et complète les tailles', async () => {
    const result = await layoutDiagram(
      draft(
        [
          { id: 'a', shape: 'rectangle', x: 15, y: 25, text: 'A' },
          { id: 'b', shape: 'rectangle', x: 400, y: 25, width: 80, height: 40 },
        ],
        [
          {
            id: 'ab',
            source: 'a',
            target: 'b',
            routing: 'orthogonal',
            points: [{ x: 200, y: 100 }],
          },
        ],
      ),
    );

    expect(byId(result.nodes, 'a')).toMatchObject({
      x: 15,
      y: 25,
      width: 120,
      height: 60,
    });
    expect(byId(result.nodes, 'b')).toMatchObject({
      x: 400,
      y: 25,
      width: 80,
      height: 40,
    });
    expect(result.edges[0].points).toEqual([{ x: 200, y: 100 }]);
  });

  it('replace toutes les formes dès qu’une seule n’est pas placée, et oublie les coudes', async () => {
    const result = await layoutDiagram(
      draft(
        [
          { id: 'a', shape: 'rectangle', x: 5000, y: 5000, text: 'A' },
          { id: 'b', shape: 'rectangle', text: 'B' },
        ],
        [
          {
            id: 'ab',
            source: 'a',
            target: 'b',
            points: [{ x: 5100, y: 5100 }],
          },
        ],
      ),
    );

    expect(byId(result.nodes, 'a').x).toBeLessThan(1000);
    expect(result.edges[0].points).toBeUndefined();
  });

  it('rend un schéma vide tel quel', async () => {
    expect(await layoutDiagram(draft([]))).toEqual(draft([]));
  });
});
