import { DataItem } from './data-model';
import { logicalDiagram, logicalLayout } from './logical-diagram';
import { LogicalModel } from './logical-model';

const DATA: DataItem[] = [
  { id: 'd1', name: 'numéro', type: 'integer' },
  { id: 'd2', name: 'nom', type: 'text', length: 80 },
  { id: 'd3', name: 'référence' },
];

const MODEL: LogicalModel = {
  tables: [
    {
      id: 'client',
      name: 'Client',
      origin: 'entity',
      columns: [
        { id: 'd1', name: 'numéro', data: 'd1', primary: true, required: true },
        { id: 'd2', name: 'nom', data: 'd2', primary: false, required: false },
      ],
      foreignKeys: [],
    },
    {
      id: 'commande',
      name: 'Commande',
      origin: 'entity',
      columns: [
        { id: 'd3', name: 'référence', data: 'd3', primary: true, required: true },
        { id: 'l1:d1', name: 'numéro_client', data: 'd1', primary: false, required: true },
      ],
      foreignKeys: [
        { id: 'l1', columns: ['l1:d1'], table: 'client', references: ['d1'], unique: false },
      ],
    },
  ],
};

describe('logicalDiagram', () => {
  it('dessine chaque table avec ses colonnes typées, et chaque clé étrangère en flèche', () => {
    const diagram = logicalDiagram(MODEL, undefined, DATA);

    expect(diagram.nodes.map((node) => [node.text, node.attributes])).toEqual([
      [
        'Client',
        [
          { id: 'd1', name: 'numéro : Entier', identifier: true },
          { id: 'd2', name: 'nom : Texte (80)' },
        ],
      ],
      [
        'Commande',
        [
          { id: 'd3', name: 'référence', identifier: true },
          { id: 'l1:d1', name: '#numéro_client : Entier' },
        ],
      ],
    ]);
    expect(diagram.edges).toEqual([
      { id: 'l1', source: 'commande', target: 'client', endArrow: 'arrow' },
    ]);
  });

  it('range côte à côte les tables qui n’ont pas de place', () => {
    const [client, commande] = logicalDiagram(MODEL, undefined, DATA).nodes;

    expect([client.x, client.y]).toEqual([40, 40]);
    expect([commande.x, commande.y]).toEqual([40 + client.width + 60, 40]);
  });

  it('garde la place et la couleur enregistrées, et pose les nouvelles tables dessous', () => {
    const layout = {
      nodes: [{ id: 'client', x: 300, y: 100, width: 10, height: 10, color: 'blue' as const }],
      links: [{ id: 'l1', routing: 'orthogonal' as const, points: [{ x: 5, y: 6 }] }],
    };
    const diagram = logicalDiagram(MODEL, layout, DATA);
    const [client, commande] = diagram.nodes;

    expect(client).toMatchObject({ x: 300, y: 100, color: 'blue' });
    // La taille enregistrée ne compte pas : elle suit les colonnes.
    expect(client.width).toBeGreaterThan(10);
    expect([commande.x, commande.y]).toEqual([40, 100 + client.height + 60]);
    expect(diagram.edges[0]).toMatchObject({ routing: 'orthogonal', points: [{ x: 5, y: 6 }] });
  });
});

describe('clé étrangère réflexive', () => {
  const REFLEXIVE: LogicalModel = {
    tables: [
      {
        ...MODEL.tables[0],
        columns: [
          ...MODEL.tables[0].columns,
          { id: 'l5:d1', name: 'numéro_parrain', data: 'd1', primary: false, required: false },
        ],
        foreignKeys: [
          { id: 'l5', columns: ['l5:d1'], table: 'client', references: ['d1'], unique: false },
        ],
      },
    ],
  };

  it('fait une boucle à droite de la table, que la disposition ne garde pas', () => {
    const diagram = logicalDiagram(REFLEXIVE, undefined, DATA);
    const [client] = diagram.nodes;
    const reach = client.x + client.width + 30;

    expect(diagram.edges[0]).toMatchObject({ source: 'client', target: 'client' });
    expect(diagram.edges[0].points).toEqual([
      { x: reach, y: client.y + 20 },
      { x: reach, y: client.y + client.height - 20 },
    ]);
    expect(logicalLayout(diagram).links).toEqual([]);
  });
});

describe('logicalLayout', () => {
  it('ne garde du diagramme que les places et les tracés qui ne sont pas droits', () => {
    const diagram = logicalDiagram(
      MODEL,
      { nodes: [], links: [{ id: 'l1', points: [{ x: 5, y: 6 }] }] },
      DATA,
    );
    const layout = logicalLayout(diagram);

    expect(layout.nodes.map((node) => Object.keys(node))).toEqual([
      ['id', 'x', 'y', 'width', 'height'],
      ['id', 'x', 'y', 'width', 'height'],
    ]);
    expect(layout.links).toEqual([{ id: 'l1', points: [{ x: 5, y: 6 }] }]);
    expect(logicalLayout(logicalDiagram(MODEL, undefined, DATA)).links).toEqual([]);
  });
});
