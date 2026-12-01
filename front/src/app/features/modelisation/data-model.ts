// Modèle de données d'un projet, tel que l'API le stocke et le valide
// (api/src/projects/model). Il porte le dictionnaire de données.

export type DataType =
  'text' | 'long-text' | 'integer' | 'decimal' | 'date' | 'time' | 'datetime' | 'boolean';

export const DATA_TYPE_LABELS: Record<DataType, string> = {
  text: 'Texte',
  'long-text': 'Texte long',
  integer: 'Entier',
  decimal: 'Décimal',
  date: 'Date',
  time: 'Heure',
  datetime: 'Date et heure',
  boolean: 'Booléen',
};

export const DATA_TYPES = Object.keys(DATA_TYPE_LABELS) as DataType[];

// Types qui prennent une longueur ; seul le décimal prend des chiffres après la virgule.
export function takesLength(type: DataType): boolean {
  return type === 'text' || type === 'decimal';
}

export interface DataItem {
  id: string;
  name: string;
  // Absent : la donnée est « à qualifier ». Elle a été nommée, dans le MCD par exemple,
  // mais pas encore décrite ; elle entre au dictionnaire quand elle reçoit son type.
  type?: DataType;
  // Texte : nombre de caractères. Décimal : nombre de chiffres, dont « scale » après la
  // virgule.
  length?: number;
  scale?: number;
  required?: boolean;
  description?: string;
  // Règle de gestion ou contrainte que la donnée respecte.
  rule?: string;
  // Donnée calculée, avec sa règle de calcul.
  computed?: boolean;
  formula?: string;
  note?: string;
}

export interface DataModel {
  version: 1;
  data: DataItem[];
}

// Donnée décrite, qui figure au dictionnaire.
export type QualifiedDataItem = DataItem & { type: DataType };

export function isQualified(item: DataItem): item is QualifiedDataItem {
  return item.type !== undefined;
}

// Ce qu'on saisit pour une donnée : tout sauf son identifiant. Le formulaire donne
// toujours un type.
export type DataItemInput = Omit<QualifiedDataItem, 'id'>;

// Type tel qu'il se lit dans le tableau : « Texte (80) », « Décimal (10,2) ».
export function describeType(item: Pick<QualifiedDataItem, 'type' | 'length' | 'scale'>): string {
  const label = DATA_TYPE_LABELS[item.type];
  if (item.length === undefined) {
    return label;
  }
  return item.scale === undefined
    ? `${label} (${item.length})`
    : `${label} (${item.length},${item.scale})`;
}
