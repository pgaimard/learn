import { ModelLink } from './conceptual-model.js';
import { DataModel, EMPTY_DATA_MODEL } from './data-model.js';
import { deriveLogicalModel, LogicalTable } from './logical-model.js';

// Un client passe des commandes ; une commande contient des articles en quantité.
const BASE: DataModel = {
  ...EMPTY_DATA_MODEL,
  data: [
    { id: 'd1', name: 'numéro', type: 'integer' },
    { id: 'd2', name: 'nom', type: 'text', required: true },
    { id: 'd3', name: 'numéro', type: 'integer' },
    { id: 'd4', name: 'date', type: 'date', required: true },
    { id: 'd5', name: 'référence', type: 'text' },
    { id: 'd6', name: 'quantité', type: 'integer', required: true },
  ],
  entities: [
    {
      id: 'client',
      name: 'Client',
      attributes: [{ data: 'd1', identifier: true }, { data: 'd2' }],
    },
    {
      id: 'commande',
      name: 'Commande',
      attributes: [{ data: 'd3', identifier: true }, { data: 'd4' }],
    },
    {
      id: 'article',
      name: 'Article',
      attributes: [{ data: 'd5', identifier: true }],
    },
  ],
  associations: [
    { id: 'passe', name: 'passe', attributes: [] },
    { id: 'contient', name: 'contient', attributes: ['d6'] },
  ],
  links: [
    { id: 'l1', entity: 'client', association: 'passe', cardinality: '0,n' },
    { id: 'l2', entity: 'commande', association: 'passe', cardinality: '1,1' },
    {
      id: 'l3',
      entity: 'commande',
      association: 'contient',
      cardinality: '1,n',
    },
    {
      id: 'l4',
      entity: 'article',
      association: 'contient',
      cardinality: '0,n',
    },
  ],
};

function tables(changes: Partial<DataModel> = {}): Map<string, LogicalTable> {
  const model = deriveLogicalModel({ ...BASE, ...changes });
  return new Map(model.tables.map((table) => [table.id, table]));
}

// Notation courte d'une table : clé primaire entre crochets, colonne facultative suivie
// d'un point d'interrogation.
function shape(table: LogicalTable | undefined): string[] {
  return (table?.columns ?? []).map((column) => {
    const name = column.primary ? `[${column.name}]` : column.name;
    return column.required ? name : `${name}?`;
  });
}

function withLinks(passe: [ModelLink, ModelLink]): Partial<DataModel> {
  return { links: [...passe, ...BASE.links.slice(2)] };
}

describe('deriveLogicalModel', () => {
  it('rend un MLD vide pour un modèle vide', () => {
    expect(deriveLogicalModel(EMPTY_DATA_MODEL)).toEqual({ tables: [] });
  });

  it('fait d’une entité une table, son identifiant en clé primaire', () => {
    const client = tables().get('client');

    expect(client).toMatchObject({ name: 'Client', origin: 'entity' });
    expect(shape(client)).toEqual(['[numéro]', 'nom']);
    expect(client?.foreignKeys).toEqual([]);
  });

  it('fait d’un « un à plusieurs » une clé étrangère du côté qui ne participe qu’une fois', () => {
    const commande = tables().get('commande');

    expect(shape(commande)).toEqual(['[numéro]', 'date', 'numéro_client']);
    expect(commande?.columns[2]).toEqual({
      id: 'l1:d1',
      name: 'numéro_client',
      data: 'd1',
      primary: false,
      required: true,
    });
    expect(commande?.foreignKeys).toEqual([
      {
        id: 'l1',
        columns: ['l1:d1'],
        table: 'client',
        references: ['d1'],
        unique: false,
      },
    ]);
    expect(tables().has('passe')).toBe(false);
  });

  it('laisse la clé étrangère facultative quand la participation l’est', () => {
    const commande = tables(
      withLinks([BASE.links[0], { ...BASE.links[1], cardinality: '0,1' }]),
    ).get('commande');

    expect(shape(commande)).toEqual(['[numéro]', 'date', 'numéro_client?']);
  });

  it('fait d’un « plusieurs à plusieurs » une table à clé composée, avec ses données', () => {
    const contient = tables().get('contient');

    expect(contient).toMatchObject({ name: 'contient', origin: 'association' });
    expect(shape(contient)).toEqual(['[numéro]', '[référence]', 'quantité']);
    expect(contient?.foreignKeys.map((key) => [key.id, key.table])).toEqual([
      ['l3', 'commande'],
      ['l4', 'article'],
    ]);
  });

  it('fait d’un « un à un » une clé étrangère unique, du côté obligatoire', () => {
    const result = tables(
      withLinks([
        { ...BASE.links[0], cardinality: '0,1' },
        { ...BASE.links[1], cardinality: '1,1' },
      ]),
    );

    expect(result.get('commande')?.foreignKeys[0]).toMatchObject({
      table: 'client',
      unique: true,
    });
    expect(result.get('client')?.foreignKeys).toEqual([]);
  });

  it('place un « un à un » facultatif des deux côtés dans la première entité reliée', () => {
    const result = tables(
      withLinks([
        { ...BASE.links[0], cardinality: '0,1' },
        { ...BASE.links[1], cardinality: '0,1' },
      ]),
    );

    expect(shape(result.get('client'))).toEqual([
      '[numéro]',
      'nom',
      'numéro_commande?',
    ]);
    expect(result.get('client')?.foreignKeys[0].unique).toBe(true);
  });

  it('range les données d’une association avec sa clé étrangère', () => {
    const commande = tables({
      associations: [
        { id: 'passe', name: 'passe', attributes: ['d6'] },
        BASE.associations[1],
      ],
    }).get('commande');

    expect(shape(commande)).toEqual([
      '[numéro]',
      'date',
      'numéro_client',
      'quantité',
    ]);
  });

  it('nomme par leur rôle les clés d’une association réflexive', () => {
    const result = tables({
      associations: [{ id: 'parraine', name: 'parraine', attributes: [] }],
      links: [
        {
          id: 'l5',
          entity: 'client',
          association: 'parraine',
          cardinality: '0,n',
          role: 'parrain',
        },
        {
          id: 'l6',
          entity: 'client',
          association: 'parraine',
          cardinality: '0,1',
          role: 'filleul',
        },
      ],
    });

    expect(shape(result.get('client'))).toEqual([
      '[numéro]',
      'nom',
      'numéro_parrain?',
    ]);
    expect(result.get('client')?.foreignKeys[0]).toMatchObject({
      id: 'l5',
      table: 'client',
    });
  });

  it('fait entrer la clé étrangère dans la clé primaire d’une identification relative', () => {
    // Une ligne n'existe que dans sa commande, et une livraison que pour sa ligne.
    const result = tables({
      data: [
        ...BASE.data,
        { id: 'd7', name: 'rang', type: 'integer' },
        { id: 'd8', name: 'colis', type: 'integer' },
      ],
      entities: [
        ...BASE.entities,
        {
          id: 'livraison',
          name: 'Livraison',
          attributes: [{ data: 'd8', identifier: true }],
        },
        {
          id: 'ligne',
          name: 'Ligne',
          attributes: [{ data: 'd7', identifier: true }],
        },
      ],
      associations: [
        ...BASE.associations,
        { id: 'livre', name: 'livre', attributes: [] },
        { id: 'detaille', name: 'détaille', attributes: [] },
      ],
      links: [
        ...BASE.links,
        {
          id: 'l9',
          entity: 'livraison',
          association: 'livre',
          cardinality: '1,1',
          relative: true,
        },
        {
          id: 'l10',
          entity: 'ligne',
          association: 'livre',
          cardinality: '0,n',
        },
        {
          id: 'l7',
          entity: 'ligne',
          association: 'detaille',
          cardinality: '1,1',
          relative: true,
        },
        {
          id: 'l8',
          entity: 'commande',
          association: 'detaille',
          cardinality: '1,n',
        },
      ],
    });

    expect(shape(result.get('ligne'))).toEqual(['[rang]', '[numéro]']);
    expect(shape(result.get('livraison'))).toEqual([
      '[colis]',
      '[rang]',
      '[numéro]',
    ]);
    expect(result.get('livraison')?.foreignKeys[0]).toEqual({
      id: 'l10',
      columns: ['l10:d7', 'l10:l8:d3'],
      table: 'ligne',
      references: ['d7', 'l8:d3'],
      unique: false,
    });
  });

  it('fait une table d’une association entre plus de deux entités', () => {
    const result = tables({
      links: [
        ...BASE.links,
        {
          id: 'l5',
          entity: 'client',
          association: 'contient',
          cardinality: '0,n',
        },
      ],
    });

    expect(shape(result.get('contient'))).toEqual([
      '[numéro]',
      '[référence]',
      '[numéro_client]',
      'quantité',
    ]);
  });

  it('ne tire rien d’une association incomplète ni d’une entité sans identifiant', () => {
    const result = tables({
      entities: [
        { id: 'client', name: 'Client', attributes: [{ data: 'd1' }] },
        ...BASE.entities.slice(1),
      ],
      links: [
        BASE.links[0],
        BASE.links[1],
        { id: 'l3', entity: 'commande', association: 'contient' },
        BASE.links[3],
      ],
    });

    expect(shape(result.get('commande'))).toEqual(['[numéro]', 'date']);
    expect(result.has('contient')).toBe(false);
  });
});
