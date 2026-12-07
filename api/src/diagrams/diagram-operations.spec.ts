import { Diagram } from './diagram.js';
import { DiagramEditError, editDiagram } from './diagram-operations.js';
import { validateDiagram } from './validate-diagram.js';

const DIAGRAM: Diagram = {
  version: 1,
  mode: 'free',
  nodes: [
    {
      id: 'zone',
      shape: 'container',
      x: 0,
      y: 0,
      width: 400,
      height: 200,
      text: 'Zone',
    },
    {
      id: 'a',
      shape: 'rectangle',
      x: 20,
      y: 60,
      width: 120,
      height: 60,
      parent: 'zone',
    },
    {
      id: 'b',
      shape: 'rectangle',
      x: 240,
      y: 60,
      width: 120,
      height: 60,
      parent: 'zone',
    },
    { id: 'c', shape: 'ellipse', x: 500, y: 60, width: 120, height: 60 },
  ],
  edges: [
    { id: 'ab', source: 'a', target: 'b' },
    { id: 'bc', source: 'b', target: 'c', label: 'envoie' },
  ],
};

describe('editDiagram', () => {
  it('ne modifie pas le schéma reçu', () => {
    const before = JSON.stringify(DIAGRAM);

    editDiagram(DIAGRAM, [{ op: 'remove_node', id: 'c' }]);

    expect(JSON.stringify(DIAGRAM)).toBe(before);
  });

  it('ajoute une forme sans position sous le dessin, sans déplacer les autres', () => {
    const result = editDiagram(DIAGRAM, [
      { op: 'add_node', node: { id: 'd', shape: 'note', text: 'À vérifier' } },
    ]);
    const added = result.nodes.find((node) => node.id === 'd');

    expect(result.nodes.slice(0, 4)).toEqual(DIAGRAM.nodes);
    expect(added?.y).toBeGreaterThanOrEqual(200);
    expect(validateDiagram(result)).toEqual([]);
  });

  it('donne un identifiant libre à une forme ou à un lien ajouté sans en donner', () => {
    const result = editDiagram(DIAGRAM, [
      { op: 'add_node', node: { shape: 'rectangle', x: 0, y: 300 } },
      { op: 'add_node', node: { shape: 'rectangle', x: 200, y: 300 } },
      { op: 'add_edge', edge: { source: 'node-1', target: 'node-2' } },
    ]);

    expect(result.nodes.slice(4).map((node) => node.id)).toEqual([
      'node-1',
      'node-2',
    ]);
    expect(result.edges.at(-1)).toEqual({
      id: 'edge-1',
      source: 'node-1',
      target: 'node-2',
    });
  });

  it('ne change que les champs donnés d’une forme ou d’un lien', () => {
    const result = editDiagram(DIAGRAM, [
      {
        op: 'update_node',
        id: 'c',
        changes: { text: 'Client', color: 'blue' },
      },
      {
        op: 'update_edge',
        id: 'bc',
        changes: { endArrow: 'triangle', dashed: true },
      },
    ]);

    expect(result.nodes[3]).toEqual({
      ...DIAGRAM.nodes[3],
      text: 'Client',
      color: 'blue',
    });
    expect(result.edges[1]).toEqual({
      ...DIAGRAM.edges[1],
      endArrow: 'triangle',
      dashed: true,
    });
  });

  it('détache une forme de son conteneur avec « parent » à null', () => {
    const result = editDiagram(DIAGRAM, [
      { op: 'update_node', id: 'b', changes: { parent: null } },
    ]);

    expect(result.nodes[2].parent).toBeUndefined();
  });

  it('retire avec une forme celles qu’elle porte et tous leurs liens', () => {
    const result = editDiagram(DIAGRAM, [{ op: 'remove_node', id: 'zone' }]);

    expect(result.nodes.map((node) => node.id)).toEqual(['c']);
    expect(result.edges).toEqual([]);
  });

  it('retire un lien sans toucher aux formes', () => {
    const result = editDiagram(DIAGRAM, [{ op: 'remove_edge', id: 'ab' }]);

    expect(result.nodes).toEqual(DIAGRAM.nodes);
    expect(result.edges.map((edge) => edge.id)).toEqual(['bc']);
  });

  it('refuse une forme ou un lien absent, en nommant l’opération', () => {
    expect(() =>
      editDiagram(DIAGRAM, [
        { op: 'remove_edge', id: 'ab' },
        { op: 'update_node', id: 'z', changes: { text: 'x' } },
      ]),
    ).toThrow(
      new DiagramEditError(
        'Opération 2 : Il n’y a pas de forme « z » dans le schéma.',
      ),
    );
  });

  it('refuse un résultat qui sort du format : lien vers une forme absente, identifiant pris', () => {
    expect(() =>
      editDiagram(DIAGRAM, [
        { op: 'add_edge', edge: { source: 'a', target: 'nulle-part' } },
      ]),
    ).toThrow('est relié à une forme absente du schéma');
    expect(() =>
      editDiagram(DIAGRAM, [
        { op: 'add_node', node: { id: 'a', shape: 'rectangle' } },
      ]),
    ).toThrow('Identifiant en double');
  });

  it('construit un schéma Merise par retouches : attributs et cardinalités', () => {
    const empty: Diagram = { version: 1, mode: 'merise', nodes: [], edges: [] };

    const result = editDiagram(empty, [
      {
        op: 'add_node',
        node: { id: 'client', shape: 'entity', text: 'Client' },
      },
      {
        op: 'add_node',
        node: { id: 'passe', shape: 'association', text: 'passe' },
      },
      {
        op: 'update_node',
        id: 'client',
        changes: {
          attributes: [
            { id: 'numero', name: 'numéro', identifier: true },
            { id: 'nom', name: 'nom' },
            { id: 'ville', name: 'ville' },
          ],
        },
      },
      {
        op: 'add_edge',
        edge: {
          id: 'l1',
          source: 'client',
          target: 'passe',
          cardinality: '0,n',
        },
      },
    ]);

    expect(result.nodes[0].attributes).toHaveLength(3);
    // Un bandeau de 30, trois lignes de 20 et 16 de marge, arrondis à la grille.
    expect(result.nodes[0].height).toBe(110);
    expect(result.edges[0]).toMatchObject({ cardinality: '0,n' });
  });

  it('refuse une cardinalité sur un lien du schéma libre', () => {
    expect(() =>
      editDiagram(DIAGRAM, [
        { op: 'update_edge', id: 'ab', changes: { cardinality: '1,n' } },
      ]),
    ).toThrow('il doit relier une entité et une association');
  });

  it('construit un diagramme de classes par retouches, puis retire nature et relation par null', () => {
    const empty: Diagram = { version: 1, mode: 'class', nodes: [], edges: [] };
    const built = editDiagram(empty, [
      {
        op: 'add_node',
        node: {
          id: 'commande',
          shape: 'class',
          text: 'Commande',
          classKind: 'abstract',
          members: [
            {
              id: 'm1',
              kind: 'attribute',
              name: 'date',
              visibility: 'private',
              type: 'Date',
            },
            { id: 'm2', kind: 'operation', name: 'total', type: 'Real' },
          ],
        },
      },
      { op: 'add_node', node: { id: 'ligne', shape: 'class', text: 'Ligne' } },
      {
        op: 'add_edge',
        edge: {
          id: 'e1',
          source: 'commande',
          target: 'ligne',
          relation: 'composition',
          sourceMultiplicity: '1',
          targetMultiplicity: '1..*',
          targetRole: 'lignes',
        },
      },
    ]);

    expect(validateDiagram(built)).toEqual([]);
    // Un bandeau de 30 et deux compartiments d'une ligne : 30 + 32 + 32, sur la grille.
    expect(built.nodes[0].height).toBe(100);

    const changed = editDiagram(built, [
      { op: 'update_node', id: 'commande', changes: { classKind: null } },
      {
        op: 'update_edge',
        id: 'e1',
        changes: { relation: null, targetRole: null },
      },
    ]);

    expect(changed.nodes[0]).not.toHaveProperty('classKind');
    expect(changed.edges[0]).toEqual({
      id: 'e1',
      source: 'commande',
      target: 'ligne',
      sourceMultiplicity: '1',
      targetMultiplicity: '1..*',
    });
  });

  it('refuse une multiplicité sur un héritage', () => {
    const diagram: Diagram = {
      version: 1,
      mode: 'class',
      nodes: [
        { id: 'a', shape: 'class', x: 0, y: 0, width: 140, height: 60 },
        { id: 'b', shape: 'class', x: 300, y: 0, width: 140, height: 60 },
      ],
      edges: [],
    };

    expect(() =>
      editDiagram(diagram, [
        {
          op: 'add_edge',
          edge: {
            source: 'a',
            target: 'b',
            relation: 'generalization',
            sourceMultiplicity: '1',
          },
        },
      ]),
    ).toThrow(DiagramEditError);
  });
});
