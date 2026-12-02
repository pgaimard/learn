import { editDataModel } from './data-model-operations.js';
import { DataModel, EMPTY_DATA_MODEL } from './data-model.js';
import { validateDataModel } from './validate-data-model.js';

// Un client passe des commandes ; « date » est portée par l'association.
const MODEL: DataModel = {
  ...EMPTY_DATA_MODEL,
  data: [
    { id: 'numero', name: 'numéro de client', type: 'integer' },
    { id: 'nom', name: 'nom' },
    { id: 'reference', name: 'référence', type: 'text', length: 20 },
    { id: 'date', name: 'date de commande', type: 'date' },
  ],
  entities: [
    {
      id: 'client',
      name: 'Client',
      attributes: [{ data: 'numero', identifier: true }, { data: 'nom' }],
    },
    {
      id: 'commande',
      name: 'Commande',
      attributes: [{ data: 'reference', identifier: true }],
    },
  ],
  associations: [{ id: 'passe', name: 'passe', attributes: ['date'] }],
  links: [
    { id: 'l1', entity: 'client', association: 'passe', cardinality: '0,n' },
    { id: 'l2', entity: 'commande', association: 'passe', cardinality: '1,1' },
  ],
  views: [
    {
      id: 'ventes',
      name: 'Ventes',
      nodes: [
        { id: 'client', x: 0, y: 0, width: 160, height: 90 },
        { id: 'passe', x: 240, y: 20, width: 80, height: 70 },
      ],
      links: [{ id: 'l1', routing: 'orthogonal' }],
    },
  ],
};

function errorsWith(changes: Partial<DataModel>): string[] {
  return validateDataModel({ ...MODEL, ...changes });
}

describe('validateDataModel, MCD', () => {
  it('accepte un MCD complet avec sa vue', () => {
    expect(validateDataModel(MODEL)).toEqual([]);
  });

  it('refuse un attribut qui désigne une donnée absente du dictionnaire', () => {
    expect(
      errorsWith({
        associations: [{ id: 'passe', name: 'passe', attributes: ['prix'] }],
      }),
    ).toEqual([
      'Un attribut de l’association « passe » désigne une donnée absente du dictionnaire : « prix ».',
    ]);
  });

  it('refuse une donnée portée par deux éléments', () => {
    expect(
      errorsWith({
        associations: [{ id: 'passe', name: 'passe', attributes: ['nom'] }],
      }),
    ).toEqual([
      'La donnée « nom » est portée par plusieurs entités ou associations.',
    ]);
  });

  it('refuse un identifiant déjà pris ailleurs dans le modèle', () => {
    expect(
      errorsWith({
        associations: [{ id: 'client', name: 'passe', attributes: [] }],
      }),
    ).toContain('Identifiant en double dans le modèle : « client ».');
  });

  it('refuse un lien qui ne relie pas une entité et une association', () => {
    expect(
      errorsWith({
        links: [{ id: 'l1', entity: 'client', association: 'commande' }],
      }),
    ).toContain(
      'Le lien « l1 » doit relier une entité et une association du modèle.',
    );
  });

  it('refuse une identification relative sans la cardinalité 1,1', () => {
    const links: DataModel['links'] = [
      {
        id: 'l1',
        entity: 'client',
        association: 'passe',
        cardinality: '0,n',
        relative: true,
      },
    ];

    expect(errorsWith({ links, views: [] })).toEqual([
      'Le lien « l1 » est une identification relative : sa cardinalité doit être « 1,1 ».',
    ]);
  });

  it('refuse une vue qui place un élément absent, ou deux fois le même', () => {
    const node = { x: 0, y: 0, width: 100, height: 50 };
    const view = (ids: string[]): DataModel['views'] => [
      {
        id: 'v',
        name: 'Vue',
        nodes: ids.map((id) => ({ id, ...node })),
        links: [],
      },
    ];

    expect(errorsWith({ views: view(['inconnue']) })).toEqual([
      'La vue « Vue » place un élément absent du modèle : « inconnue ».',
    ]);
    expect(errorsWith({ views: view(['client', 'client']) })).toEqual([
      'La vue « Vue » contient deux fois « client ».',
    ]);
  });
});

describe('editDataModel, MCD', () => {
  it('ajoute une entité avec un attribut nouveau, à qualifier', () => {
    const edited = editDataModel(MODEL, [
      { op: 'add_data', data: { id: 'designation', name: 'désignation' } },
      {
        op: 'add_entity',
        entity: { name: ' Article ', attributes: [{ data: 'designation' }] },
      },
    ]);

    expect(edited.entities.at(-1)).toEqual({
      id: 'entity-1',
      name: 'Article',
      attributes: [{ data: 'designation' }],
    });
    expect(edited.data.at(-1)).toEqual({
      id: 'designation',
      name: 'désignation',
    });
  });

  it('ajoute une association, un lien et une vue avec leurs listes vides', () => {
    const edited = editDataModel(MODEL, [
      { op: 'add_association', association: { id: 'regle', name: 'règle' } },
      {
        op: 'add_link',
        link: { entity: 'commande', association: 'regle', cardinality: '0,1' },
      },
      { op: 'add_view', view: { name: 'Paiements' } },
    ]);

    expect(edited.associations.at(-1)).toEqual({
      id: 'regle',
      name: 'règle',
      attributes: [],
    });
    expect(edited.links.at(-1)).toMatchObject({
      id: 'link-1',
      association: 'regle',
    });
    expect(edited.views.at(-1)).toEqual({
      id: 'view-1',
      name: 'Paiements',
      nodes: [],
      links: [],
    });
  });

  it('change un lien, et retire une propriété donnée à null', () => {
    const edited = editDataModel(MODEL, [
      {
        op: 'update_link',
        id: 'l1',
        changes: { cardinality: null, role: 'acheteur' },
      },
    ]);

    expect(edited.links[0]).toEqual({
      id: 'l1',
      entity: 'client',
      association: 'passe',
      role: 'acheteur',
    });
  });

  it('retire une entité avec ses liens, et l’ôte des vues', () => {
    const edited = editDataModel(MODEL, [
      { op: 'remove_entity', id: 'client' },
    ]);

    expect(edited.entities.map((entity) => entity.id)).toEqual(['commande']);
    expect(edited.links.map((link) => link.id)).toEqual(['l2']);
    expect(edited.views[0].nodes.map((node) => node.id)).toEqual(['passe']);
    expect(edited.views[0].links).toEqual([]);
    // Ses données restent au dictionnaire.
    expect(edited.data).toHaveLength(4);
  });

  it('retire une vue sans toucher au modèle', () => {
    const edited = editDataModel(MODEL, [{ op: 'remove_view', id: 'ventes' }]);

    expect(edited.views).toEqual([]);
    expect(edited.entities).toHaveLength(2);
  });

  it('détache d’une entité la donnée retirée du dictionnaire', () => {
    const edited = editDataModel(MODEL, [
      { op: 'remove_data', id: 'nom' },
      { op: 'remove_data', id: 'date' },
    ]);

    expect(edited.entities[0].attributes).toEqual([
      { data: 'numero', identifier: true },
    ]);
    expect(edited.associations[0].attributes).toEqual([]);
  });

  it('refuse d’affecter une donnée déjà portée', () => {
    expect(() =>
      editDataModel(MODEL, [
        {
          op: 'update_entity',
          id: 'commande',
          changes: { attributes: [{ data: 'nom' }] },
        },
      ]),
    ).toThrow(
      'La donnée « nom » est portée par plusieurs entités ou associations.',
    );
  });

  it('refuse un élément absent, en nommant l’opération', () => {
    expect(() =>
      editDataModel(MODEL, [{ op: 'remove_view', id: 'nulle-part' }]),
    ).toThrow(
      'Opération 1 : Il n’y a pas de vue « nulle-part » dans le modèle.',
    );
  });
});

describe('disposition du MLD', () => {
  const LAYOUT = {
    nodes: [{ id: 'client', x: 40, y: 40, width: 160, height: 90 }],
    links: [{ id: 'l1', points: [{ x: 10, y: 20 }] }],
  };

  it('enregistre la disposition d’un bloc', () => {
    const edited = editDataModel(MODEL, [
      { op: 'set_logical_layout', layout: LAYOUT },
    ]);

    expect(edited.logical).toEqual(LAYOUT);
    expect(MODEL.logical).toBeUndefined();
  });

  it('refuse une place pour un élément absent du modèle, ou une disposition mal formée', () => {
    expect(
      errorsWith({
        logical: {
          nodes: [{ id: 'absent', x: 0, y: 0, width: 10, height: 10 }],
          links: [],
        },
      }),
    ).toEqual([
      'La disposition du MLD place un élément absent du modèle : « absent ».',
    ]);
    expect(() =>
      editDataModel(MODEL, [{ op: 'set_logical_layout', layout: [] }]),
    ).toThrow('Opération 1 : « layout » doit décrire la disposition du MLD.');
    expect(() =>
      editDataModel(MODEL, [
        { op: 'set_logical_layout', layout: { nodes: [] } },
      ]),
    ).toThrow('Propriété manquante sur la disposition du MLD : « links ».');
  });

  it('oublie la place d’une table dont l’entité est retirée', () => {
    const edited = editDataModel({ ...MODEL, logical: LAYOUT }, [
      { op: 'remove_entity', id: 'client' },
    ]);

    expect(edited.logical).toEqual({ nodes: [], links: [] });
  });
});
