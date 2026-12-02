import type {
  LogicalLayout,
  ModelAssociation,
  ModelEntity,
  ModelLink,
  ModelView,
} from './conceptual-model.js';

// Modèle de données d'un projet, tel qu'il est stocké : un document JSON versionné. Il
// porte le dictionnaire de données et le MCD avec ses vues ; les ajustements du MPD s'y
// ajouteront.

export const DATA_MODEL_VERSION = 1;

// Types du dictionnaire : une liste fermée, traduite pour chaque base au MPD.
export const DATA_TYPES = [
  'text',
  'long-text',
  'integer',
  'decimal',
  'date',
  'time',
  'datetime',
  'boolean',
] as const;
export type DataType = (typeof DATA_TYPES)[number];

// Types qui prennent une longueur : nombre de caractères d'un texte, nombre de chiffres
// d'un décimal. Seul le décimal prend aussi un nombre de chiffres après la virgule.
export const SIZED_TYPES: readonly DataType[] = ['text', 'decimal'];

export const MAX_DATA_ITEMS = 2000;
export const MAX_DATA_NAME = 100;
export const MAX_DATA_TEXT = 1000;
export const MAX_DATA_LENGTH = 65535;
export const MAX_DATA_SCALE = 30;

// Donnée du dictionnaire. Un attribut du MCD sera cette même donnée, désignée par son
// identifiant : la renommer la renomme partout.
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
  // Absent : facultative.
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
  version: typeof DATA_MODEL_VERSION;
  data: DataItem[];
  entities: ModelEntity[];
  associations: ModelAssociation[];
  links: ModelLink[];
  views: ModelView[];
  // Absente tant que le diagramme du MLD n'a pas été arrangé à la main.
  logical?: LogicalLayout;
}

export const EMPTY_DATA_MODEL: DataModel = {
  version: DATA_MODEL_VERSION,
  data: [],
  entities: [],
  associations: [],
  links: [],
  views: [],
};

// Parties du modèle qui sont des listes d'éléments.
export const MODEL_LISTS = [
  'data',
  'entities',
  'associations',
  'links',
  'views',
] as const;

// Un modèle enregistré avant l'arrivée du MCD n'a que son dictionnaire : les listes
// absentes sont lues comme vides.
export function completeDataModel(stored: Partial<DataModel>): DataModel {
  return { ...EMPTY_DATA_MODEL, ...stored };
}
