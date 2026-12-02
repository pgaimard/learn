import { Diagram } from '../schemas/diagram';
import { DataModel, ModelView } from './data-model';
import { viewDiagram, viewOperations } from './model-view';

// Un client passe des commandes ; « date » est portée par l'association. La vue ne place
// que le client et l'association : la commande est ailleurs.
const VIEW: ModelView = {
  id: 'ventes',
  name: 'Ventes',
  nodes: [
    { id: 'client', x: 0, y: 0, width: 160, height: 90 },
    { id: 'passe', x: 240, y: 20, width: 80, height: 70, color: 'teal' },
  ],
  links: [{ id: 'l1', routing: 'orthogonal' }],
};
const MODEL: DataModel = {
  version: 1,
  data: [
    { id: 'numero', name: 'numéro', type: 'integer' },
    { id: 'nom', name: 'nom' },
    { id: 'reference', name: 'référence', type: 'text' },
    { id: 'date', name: 'date', type: 'date' },
  ],
  entities: [
    {
      id: 'client',
      name: 'Client',
      attributes: [{ data: 'numero', identifier: true }, { data: 'nom' }],
    },
    { id: 'commande', name: 'Commande', attributes: [{ data: 'reference', identifier: true }] },
  ],
  associations: [{ id: 'passe', name: 'passe', attributes: ['date'] }],
  links: [
    { id: 'l1', entity: 'client', association: 'passe', cardinality: '0,n' },
    { id: 'l2', entity: 'commande', association: 'passe', cardinality: '1,1' },
  ],
  views: [VIEW],
};

function edited(change: (diagram: Diagram) => void): Diagram {
  const diagram = structuredClone(viewDiagram(MODEL, VIEW));
  change(diagram);
  return diagram;
}

describe('viewDiagram', () => {
  it('dessine les éléments de la vue avec le nom de leurs données', () => {
    const diagram = viewDiagram(MODEL, VIEW);

    expect(diagram.mode).toBe('merise');
    expect(diagram.nodes).toEqual([
      {
        id: 'client',
        shape: 'entity',
        x: 0,
        y: 0,
        width: 160,
        height: 90,
        text: 'Client',
        attributes: [
          { id: 'numero', name: 'numéro', identifier: true },
          { id: 'nom', name: 'nom' },
        ],
      },
      {
        id: 'passe',
        shape: 'association',
        x: 240,
        y: 20,
        width: 80,
        height: 70,
        text: 'passe',
        color: 'teal',
        attributes: [{ id: 'date', name: 'date' }],
      },
    ]);
  });

  it('ne trace que les liens dont les deux bouts sont dans la vue', () => {
    expect(viewDiagram(MODEL, VIEW).edges).toEqual([
      { id: 'l1', source: 'client', target: 'passe', routing: 'orthogonal', cardinality: '0,n' },
    ]);
  });
});

describe('viewOperations', () => {
  it('ne produit rien pour un dessin inchangé', () => {
    expect(viewOperations(MODEL, VIEW, viewDiagram(MODEL, VIEW))).toEqual([]);
  });

  it('ne change que la vue quand une forme est déplacée', () => {
    const diagram = edited((draft) => (draft.nodes[0].x = 40));

    expect(viewOperations(MODEL, VIEW, diagram)).toEqual([
      {
        op: 'update_view',
        id: 'ventes',
        changes: {
          nodes: [{ ...VIEW.nodes[0], x: 40 }, VIEW.nodes[1]],
          links: VIEW.links,
        },
      },
    ]);
  });

  it('renomme une entité et une donnée dans le modèle', () => {
    const diagram = edited((draft) => {
      draft.nodes[0].text = 'Acheteur';
      (draft.nodes[0].attributes ?? [])[1].name = 'raison sociale';
    });

    expect(viewOperations(MODEL, VIEW, diagram)).toEqual([
      { op: 'update_data', id: 'nom', changes: { name: 'raison sociale' } },
      {
        op: 'update_entity',
        id: 'client',
        changes: {
          name: 'Acheteur',
          attributes: [{ data: 'numero', identifier: true }, { data: 'nom' }],
        },
      },
    ]);
  });

  it('ajoute au dictionnaire, à qualifier, un attribut nommé dans le dessin', () => {
    const diagram = edited((draft) => {
      draft.nodes[0].attributes?.push({ id: 'attr-1', name: ' ville ' });
      // Un attribut encore sans nom attend : il n'entre nulle part.
      draft.nodes[0].attributes?.push({ id: 'attr-2', name: '' });
    });

    expect(viewOperations(MODEL, VIEW, diagram)).toEqual([
      { op: 'add_data', data: { id: 'attr-1', name: 'ville' } },
      {
        op: 'update_entity',
        id: 'client',
        changes: {
          name: 'Client',
          attributes: [{ data: 'numero', identifier: true }, { data: 'nom' }, { data: 'attr-1' }],
        },
      },
    ]);
  });

  it('ajoute au modèle une entité, une association et le lien tracés dans la vue', () => {
    const diagram = edited((draft) => {
      draft.nodes.push(
        { id: 'node-1', shape: 'entity', x: 0, y: 200, width: 160, height: 70, text: 'Article' },
        { id: 'node-2', shape: 'association', x: 240, y: 210, width: 90, height: 40, text: 'vend' },
      );
      // Tracé de l'association vers l'entité : le sens du trait ne compte pas.
      draft.edges.push({ id: 'edge-1', source: 'node-2', target: 'node-1', cardinality: '1,n' });
    });

    const operations = viewOperations(MODEL, VIEW, diagram);

    expect(operations.slice(0, 3)).toEqual([
      { op: 'add_entity', entity: { id: 'node-1', name: 'Article', attributes: [] } },
      { op: 'add_association', association: { id: 'node-2', name: 'vend', attributes: [] } },
      {
        op: 'add_link',
        link: { id: 'edge-1', entity: 'node-1', association: 'node-2', cardinality: '1,n' },
      },
    ]);
    expect(operations[3]).toMatchObject({ op: 'update_view' });
  });

  it('change la cardinalité d’un lien, et retire ce qui est effacé', () => {
    const diagram = edited((draft) => {
      draft.edges[0].cardinality = '1,1';
      draft.edges[0].relative = true;
    });

    expect(viewOperations(MODEL, VIEW, diagram)).toEqual([
      {
        op: 'update_link',
        id: 'l1',
        changes: {
          entity: 'client',
          association: 'passe',
          cardinality: '1,1',
          role: null,
          relative: true,
        },
      },
    ]);
  });

  it('retire du modèle un lien effacé entre deux formes restées dans la vue', () => {
    const diagram = edited((draft) => (draft.edges = []));

    expect(viewOperations(MODEL, VIEW, diagram)).toEqual([
      { op: 'remove_link', id: 'l1' },
      { op: 'update_view', id: 'ventes', changes: { nodes: VIEW.nodes, links: [] } },
    ]);
  });

  it('n’ôte que de la vue une forme effacée : elle et ses liens restent au modèle', () => {
    const diagram = edited((draft) => {
      draft.nodes = [draft.nodes[1]];
      draft.edges = [];
    });

    expect(viewOperations(MODEL, VIEW, diagram)).toEqual([
      { op: 'update_view', id: 'ventes', changes: { nodes: [VIEW.nodes[1]], links: [] } },
    ]);
  });

  it('ignore un lien qui ne relie pas une entité et une association', () => {
    const diagram = edited((draft) => {
      draft.nodes.push({ id: 'node-1', shape: 'entity', x: 0, y: 200, width: 160, height: 70 });
      draft.edges.push({ id: 'edge-1', source: 'client', target: 'node-1' });
    });

    const operations = viewOperations(MODEL, VIEW, diagram);

    expect(operations.map((operation) => operation.op)).toEqual(['add_entity', 'update_view']);
  });
});
