import { DATA_TYPE_LABELS, DataType, QualifiedDataItem } from './data-model';

// Ce que le tableau du dictionnaire montre : les données qui passent le filtre, triées.

export type SortColumn = 'name' | 'type';

export interface DictionaryView {
  search: string;
  // null : tous les types.
  type: DataType | null;
  sort: SortColumn;
  descending: boolean;
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

// La recherche porte sur le nom, la description, la règle et la remarque.
function matches(item: QualifiedDataItem, search: string): boolean {
  const words = normalize(search).split(/\s+/).filter(Boolean);
  const text = normalize(
    [item.name, item.description, item.rule, item.formula, item.note].filter(Boolean).join(' '),
  );
  return words.every((word) => text.includes(word));
}

export function viewDictionary(
  data: QualifiedDataItem[],
  view: DictionaryView,
): QualifiedDataItem[] {
  const key = (item: QualifiedDataItem): string =>
    view.sort === 'type' ? DATA_TYPE_LABELS[item.type] : item.name;
  const compare = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' }).compare;
  const sorted = data
    .filter((item) => view.type === null || item.type === view.type)
    .filter((item) => matches(item, view.search))
    // À type égal, les données restent dans l'ordre de leur nom.
    .sort((a, b) => compare(key(a), key(b)) || compare(a.name, b.name));
  return view.descending ? sorted.reverse() : sorted;
}
