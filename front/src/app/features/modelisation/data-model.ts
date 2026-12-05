import { Cardinality, DiagramColor, DiagramPoint } from '../schemas/diagram';

// Modèle de données d'un projet, tel que l'API le stocke et le valide
// (api/src/projects/model). Il porte le dictionnaire de données, le MCD et ses vues.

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

// Attribut d'une entité : une donnée, qui peut faire partie de son identifiant.
export interface EntityAttribute {
  data: string;
  identifier?: boolean;
}

export interface ModelEntity {
  id: string;
  name: string;
  attributes: EntityAttribute[];
}

// Une association porte des données, jamais d'identifiant.
export interface ModelAssociation {
  id: string;
  name: string;
  attributes: string[];
}

// Patte d'une association vers une entité, avec la cardinalité de l'entité.
export interface ModelLink {
  id: string;
  entity: string;
  association: string;
  cardinality?: Cardinality;
  role?: string;
  relative?: boolean;
}

// Place d'une entité ou d'une association dans une vue.
export interface ViewNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: DiagramColor;
}

// Tracé d'un lien dans une vue, quand il n'est pas droit.
export interface ViewLink {
  id: string;
  routing?: 'straight' | 'orthogonal';
  points?: DiagramPoint[];
}

// Vue nommée du MCD : elle ne montre que ce qu'on y pose. Ce qui est dessiné appartient
// à la vue ; ce qui est dit (noms, attributs, cardinalités) appartient au modèle.
export interface ModelView {
  id: string;
  name: string;
  nodes: ViewNode[];
  links: ViewLink[];
}

// Disposition du diagramme du MLD : la place des tables, désignées par leur entité ou leur
// association d'origine, et le tracé des clés étrangères, désignées par leur lien.
export interface LogicalLayout {
  nodes: ViewNode[];
  links: ViewLink[];
}

export interface DataModel {
  version: 1;
  data: DataItem[];
  entities: ModelEntity[];
  associations: ModelAssociation[];
  links: ModelLink[];
  views: ModelView[];
  // Absente tant que le diagramme du MLD n'a pas été arrangé à la main.
  logical?: LogicalLayout;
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

// Élément du MCD qui porte chaque donnée : « Client (entité) ».
export function ownersOf(model: DataModel): Map<string, string> {
  const owners = new Map<string, string>();
  for (const entity of model.entities) {
    for (const attribute of entity.attributes) {
      owners.set(attribute.data, `${entity.name} (entité)`);
    }
  }
  for (const association of model.associations) {
    for (const data of association.attributes) {
      owners.set(data, `${association.name} (association)`);
    }
  }
  return owners;
}
