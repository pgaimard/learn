import { DataModel, EMPTY_DATA_MODEL } from './data-model.js';
import { checkModel } from './model-checks.js';

// Modèle sans défaut : un client passe des commandes.
const SOUND: DataModel = {
  ...EMPTY_DATA_MODEL,
  data: [
    { id: 'numero', name: 'numéro', type: 'integer' },
    { id: 'reference', name: 'référence', type: 'text' },
  ],
  entities: [
    {
      id: 'client',
      name: 'Client',
      attributes: [{ data: 'numero', identifier: true }],
    },
    {
      id: 'commande',
      name: 'Commande',
      attributes: [{ data: 'reference', identifier: true }],
    },
  ],
  associations: [{ id: 'passe', name: 'passe', attributes: [] }],
  links: [
    { id: 'l1', entity: 'client', association: 'passe', cardinality: '0,n' },
    { id: 'l2', entity: 'commande', association: 'passe', cardinality: '1,1' },
  ],
};

function codes(changes: Partial<DataModel>): string[] {
  return checkModel({ ...SOUND, ...changes }).map((entry) => entry.code);
}

describe('checkModel', () => {
  it('ne signale rien sur un modèle sain, ni sur un modèle vide', () => {
    expect(checkModel(SOUND)).toEqual([]);
    expect(checkModel(EMPTY_DATA_MODEL)).toEqual([]);
  });

  it('signale une entité sans identifiant, avec l’élément à ouvrir', () => {
    const alerts = checkModel({
      ...SOUND,
      entities: [
        { id: 'client', name: 'Client', attributes: [{ data: 'numero' }] },
        SOUND.entities[1],
      ],
    });

    expect(alerts).toEqual([
      {
        code: 'entity-without-identifier',
        severity: 'error',
        message: 'L’entité « Client » n’a pas d’identifiant.',
        target: { kind: 'entity', id: 'client' },
      },
    ]);
  });

  it('signale un lien sans cardinalité', () => {
    const alerts = checkModel({
      ...SOUND,
      links: [
        { id: 'l1', entity: 'client', association: 'passe' },
        SOUND.links[1],
      ],
    });

    expect(alerts.map((entry) => entry.message)).toEqual([
      'Le lien entre « Client » et « passe » n’a pas de cardinalité.',
    ]);
  });

  it('signale une association à une seule patte, mais pas une réflexive', () => {
    expect(codes({ links: [SOUND.links[0]] })).toEqual([
      'association-with-one-link',
    ]);
    expect(
      codes({
        links: [
          {
            id: 'l1',
            entity: 'client',
            association: 'passe',
            cardinality: '0,n',
            role: 'parrain',
          },
          {
            id: 'l2',
            entity: 'client',
            association: 'passe',
            cardinality: '0,1',
            role: 'filleul',
          },
        ],
      }),
    ).toEqual([]);
  });

  it('signale deux éléments du même nom, sans tenir compte de la casse', () => {
    const alerts = checkModel({
      ...SOUND,
      associations: [{ id: 'passe', name: 'client', attributes: [] }],
    });

    expect(alerts.map((entry) => [entry.code, entry.target.id])).toEqual([
      ['duplicate-name', 'client'],
      ['duplicate-name', 'passe'],
    ]);
  });

  it('avertit pour une donnée non utilisée, à qualifier, ou calculée et stockée', () => {
    const alerts = checkModel({
      ...SOUND,
      data: [
        { id: 'numero', name: 'numéro', type: 'integer', computed: true },
        { id: 'reference', name: 'référence' },
        { id: 'libre', name: 'téléphone', type: 'text' },
      ],
    });

    expect(
      alerts.map((entry) => [entry.code, entry.severity, entry.target.id]),
    ).toEqual([
      ['stored-computed-data', 'warning', 'numero'],
      ['unqualified-data', 'warning', 'reference'],
      ['unused-data', 'warning', 'libre'],
    ]);
  });

  it('range les erreurs avant les avertissements', () => {
    const alerts = checkModel({
      ...SOUND,
      data: [...SOUND.data, { id: 'libre', name: 'téléphone', type: 'text' }],
      links: [SOUND.links[0]],
    });

    expect(alerts.map((entry) => entry.severity)).toEqual(['error', 'warning']);
  });
});
