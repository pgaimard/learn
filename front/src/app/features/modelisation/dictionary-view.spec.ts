import { QualifiedDataItem } from './data-model';
import { DictionaryView, viewDictionary } from './dictionary-view';

const DATA: QualifiedDataItem[] = [
  { id: 'a', name: 'référence', type: 'text', length: 20 },
  { id: 'b', name: 'Quantité', type: 'integer', description: 'Nombre d’articles en stock' },
  { id: 'c', name: 'désignation', type: 'text', length: 80 },
  { id: 'd', name: 'prix', type: 'decimal', length: 10, scale: 2, rule: 'Jamais négatif' },
];

const ALL: DictionaryView = { search: '', type: null, sort: 'name', descending: false };

function names(view: Partial<DictionaryView>): string[] {
  return viewDictionary(DATA, { ...ALL, ...view }).map((item) => item.name);
}

describe('viewDictionary', () => {
  it('trie par nom, sans tenir compte de la casse ni des accents', () => {
    expect(names({})).toEqual(['désignation', 'prix', 'Quantité', 'référence']);
    expect(names({ descending: true })).toEqual(['référence', 'Quantité', 'prix', 'désignation']);
  });

  it('trie par type, puis par nom', () => {
    expect(names({ sort: 'type' })).toEqual(['prix', 'Quantité', 'désignation', 'référence']);
  });

  it('filtre par type', () => {
    expect(names({ type: 'text' })).toEqual(['désignation', 'référence']);
  });

  it('cherche dans le nom, la description et la règle, sans les accents', () => {
    expect(names({ search: 'REFERENCE' })).toEqual(['référence']);
    expect(names({ search: 'articles stock' })).toEqual(['Quantité']);
    expect(names({ search: 'negatif' })).toEqual(['prix']);
    expect(names({ search: 'absent' })).toEqual([]);
  });

  it('ne modifie pas la liste reçue', () => {
    names({ descending: true });

    expect(DATA[0].name).toBe('référence');
  });
});
