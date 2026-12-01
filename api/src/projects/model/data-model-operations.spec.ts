import { DataModel, EMPTY_DATA_MODEL } from './data-model.js';
import { DataModelEditError, editDataModel } from './data-model-operations.js';
import { validateDataModel } from './validate-data-model.js';

const MODEL: DataModel = {
  ...EMPTY_DATA_MODEL,
  data: [
    {
      id: 'nom',
      name: 'nom du client',
      type: 'text',
      length: 80,
      required: true,
    },
    { id: 'total', name: 'total', type: 'decimal', length: 10, scale: 2 },
  ],
};

// Modèle dont seules les données sont données.
function withData(data: unknown[]): DataModel {
  return { ...EMPTY_DATA_MODEL, data: data as DataModel['data'] };
}

describe('validateDataModel', () => {
  it('accepte un modèle vide et un dictionnaire bien formé', () => {
    expect(validateDataModel(withData([]))).toEqual([]);
    expect(validateDataModel(MODEL)).toEqual([]);
  });

  it.each([
    null,
    [],
    {},
    { version: 2, data: [] },
    { version: 1, data: [], extra: 1 },
  ])('refuse un modèle mal formé : %j', (value) => {
    expect(validateDataModel(value)).toEqual([
      'Le modèle de données est mal formé.',
    ]);
  });

  it('refuse une propriété inconnue, un type hors de la liste et un nom vide', () => {
    const errors = (item: object): string[] =>
      validateDataModel(
        withData([{ id: 'a', name: 'a', type: 'text', ...item }]),
      );

    expect(errors({ onclick: 'x' })).toEqual([
      'Propriété non autorisée sur la donnée « a » : « onclick ».',
    ]);
    expect(errors({ type: 'varchar' })).toEqual([
      'Valeur non autorisée pour « type » sur la donnée « a ».',
    ]);
    expect(errors({ name: '  ' })).toEqual([
      'Valeur non autorisée pour « name » sur une donnée.',
    ]);
  });

  it('refuse deux données du même nom, sans tenir compte de la casse', () => {
    const errors = validateDataModel(
      withData([
        { id: 'a', name: 'Total', type: 'integer' },
        { id: 'b', name: 'TOTAL', type: 'integer' },
      ]),
    );

    expect(errors).toEqual([
      'Deux données du dictionnaire portent le nom « TOTAL ».',
    ]);
  });

  it('n’accepte une longueur que pour un texte ou un décimal', () => {
    const errors = validateDataModel(
      withData([
        { id: 'a', name: 'date', type: 'date', length: 10 },
        { id: 'b', name: 'âge', type: 'integer', scale: 2 },
        { id: 'c', name: 'prix', type: 'decimal', length: 4, scale: 6 },
      ]),
    );

    expect(errors).toEqual([
      'Une longueur est donnée pour la donnée « date », dont le type n’en prend pas.',
      'Des chiffres après la virgule sont donnés pour la donnée « âge », qui n’est pas un décimal.',
      'La donnée « prix » a plus de chiffres après la virgule que de chiffres en tout.',
    ]);
  });

  it('accepte une donnée à qualifier, sans type, mais pas avec une longueur', () => {
    const pending = { id: 'a', name: 'adresse' };

    expect(validateDataModel(withData([pending]))).toEqual([]);
    expect(validateDataModel(withData([{ ...pending, length: 80 }]))).toEqual([
      'Une longueur est donnée pour la donnée « adresse », dont le type n’en prend pas.',
    ]);
  });

  it('refuse une règle de calcul sur une donnée qui n’est pas calculée', () => {
    const errors = validateDataModel(
      withData([
        {
          id: 'a',
          name: 'total',
          type: 'decimal',
          formula: 'somme des lignes',
        },
      ]),
    );

    expect(errors).toEqual([
      'Une règle de calcul est donnée pour la donnée « total », qui n’est pas calculée.',
    ]);
  });
});

describe('editDataModel', () => {
  it('ajoute une donnée en lui donnant un identifiant libre', () => {
    const edited = editDataModel(MODEL, [
      { op: 'add_data', data: { name: 'ville', type: 'text' } },
      { op: 'add_data', data: { name: 'pays', type: 'text' } },
    ]);

    expect(edited.data.slice(2)).toEqual([
      { id: 'data-1', name: 'ville', type: 'text' },
      { id: 'data-2', name: 'pays', type: 'text' },
    ]);
    // Le modèle reçu n'est pas modifié.
    expect(MODEL.data).toHaveLength(2);
  });

  it('change les propriétés données et retire celles qui valent null', () => {
    const edited = editDataModel(MODEL, [
      {
        op: 'update_data',
        id: 'total',
        changes: {
          type: 'integer',
          length: null,
          scale: null,
          computed: true,
          formula: 'somme',
        },
      },
    ]);

    expect(edited.data[1]).toEqual({
      id: 'total',
      name: 'total',
      type: 'integer',
      computed: true,
      formula: 'somme',
    });
  });

  it('enregistre un nom sans ses espaces de bord', () => {
    const edited = editDataModel(MODEL, [
      { op: 'add_data', data: { name: '  ville ', type: 'text' } },
      { op: 'update_data', id: 'total', changes: { name: ' montant ' } },
    ]);

    expect(edited.data.map((item) => item.name)).toEqual([
      'nom du client',
      'montant',
      'ville',
    ]);
  });

  it('qualifie une donnée en lui donnant son type', () => {
    const pending: DataModel = withData([{ id: 'a', name: 'adresse' }]);

    const edited = editDataModel(pending, [
      { op: 'update_data', id: 'a', changes: { type: 'text', length: 120 } },
    ]);

    expect(edited.data[0]).toEqual({
      id: 'a',
      name: 'adresse',
      type: 'text',
      length: 120,
    });
  });

  it('retire une donnée', () => {
    const edited = editDataModel(MODEL, [{ op: 'remove_data', id: 'nom' }]);

    expect(edited.data.map((item) => item.id)).toEqual(['total']);
  });

  it('refuse une donnée absente ou une opération inconnue, en nommant l’opération', () => {
    expect(() =>
      editDataModel(MODEL, [
        { op: 'remove_data', id: 'nom' },
        { op: 'update_data', id: 'nom', changes: {} },
      ]),
    ).toThrow(
      new DataModelEditError(
        'Opération 2 : Il n’y a pas de donnée « nom » dans le dictionnaire.',
      ),
    );
    expect(() => editDataModel(MODEL, [{ op: 'drop_table' }])).toThrow(
      'Opération 1 : Opération inconnue : « drop_table ».',
    );
  });

  it('refuse un résultat hors du format, sans rien appliquer', () => {
    expect(() =>
      editDataModel(MODEL, [
        { op: 'add_data', data: { name: 'Total', type: 'integer' } },
      ]),
    ).toThrow('Deux données du dictionnaire portent le nom « Total ».');
    expect(() =>
      editDataModel(MODEL, [
        { op: 'update_data', id: 'nom', changes: { id: 'autre' } },
      ]),
    ).toThrow('sans l’identifiant');
  });
});
