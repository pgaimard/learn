import { LogicalModel, relationsOf } from './logical-model';

const MODEL: LogicalModel = {
  tables: [
    {
      id: 'client',
      name: 'Client',
      origin: 'entity',
      columns: [{ id: 'd1', name: 'numéro', data: 'd1', primary: true, required: true }],
      foreignKeys: [],
    },
    {
      id: 'commande',
      name: 'Commande',
      origin: 'entity',
      columns: [
        { id: 'd3', name: 'numéro', data: 'd3', primary: true, required: true },
        { id: 'l1:d1', name: 'numéro_client', data: 'd1', primary: false, required: true },
      ],
      foreignKeys: [
        { id: 'l1', columns: ['l1:d1'], table: 'client', references: ['d1'], unique: true },
      ],
    },
  ],
};

describe('relationsOf', () => {
  it('marque les colonnes de clé primaire et de clé étrangère', () => {
    expect(relationsOf(MODEL)[1].columns).toEqual([
      { id: 'd3', name: 'numéro', primary: true, foreign: false },
      { id: 'l1:d1', name: 'numéro_client', primary: false, foreign: true },
    ]);
  });

  it('dit ce que désigne chaque clé étrangère', () => {
    expect(relationsOf(MODEL)[1].references).toEqual([
      { id: 'l1', columns: '#numéro_client', target: 'Client(numéro)', unique: true },
    ]);
    expect(relationsOf(MODEL)[0].references).toEqual([]);
  });
});
