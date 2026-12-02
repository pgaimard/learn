import {
  DATA_MODEL_VERSION,
  DATA_TYPES,
  MAX_DATA_ITEMS,
  MAX_DATA_LENGTH,
  MAX_DATA_NAME,
  MAX_DATA_SCALE,
  MAX_DATA_TEXT,
  MODEL_LISTS,
  SIZED_TYPES,
} from './data-model.js';
import { checkConceptualModel } from './validate-conceptual-model.js';

// Liste blanche du modèle de données. Tout ce qui n'y figure pas est refusé : le document
// reçu est traité comme hostile, même s'il vient de notre interface.

const MAX_ERRORS = 10;
const ELEMENT_ID = /^[A-Za-z0-9_-]{1,40}$/;

type Check = (value: unknown) => boolean;
type Element = Record<string, unknown>;

function isRecord(value: unknown): value is Element {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isBoolean: Check = (value) => typeof value === 'boolean';
const isTextUpTo =
  (length: number): Check =>
  (value) =>
    typeof value === 'string' && value.length <= length;
const isIntegerBetween =
  (min: number, max: number): Check =>
  (value) =>
    Number.isInteger(value) &&
    (value as number) >= min &&
    (value as number) <= max;

const DATA_FIELDS: Record<string, { check: Check; required?: boolean }> = {
  id: {
    check: (value) => typeof value === 'string' && ELEMENT_ID.test(value),
    required: true,
  },
  name: {
    check: (value) =>
      typeof value === 'string' &&
      value.length > 0 &&
      // Sans espace de bord : deux noms ne diffèrent pas par une espace.
      value === value.trim() &&
      value.length <= MAX_DATA_NAME,
    required: true,
  },
  type: { check: (value) => DATA_TYPES.some((type) => type === value) },
  length: { check: isIntegerBetween(1, MAX_DATA_LENGTH) },
  scale: { check: isIntegerBetween(0, MAX_DATA_SCALE) },
  required: { check: isBoolean },
  description: { check: isTextUpTo(MAX_DATA_TEXT) },
  rule: { check: isTextUpTo(MAX_DATA_TEXT) },
  computed: { check: isBoolean },
  formula: { check: isTextUpTo(MAX_DATA_TEXT) },
  note: { check: isTextUpTo(MAX_DATA_TEXT) },
};

class DataModelValidator {
  readonly errors = new Set<string>();
  private readonly ids = new Set<string>();
  private readonly names = new Set<string>();

  check(value: unknown): void {
    const lists: readonly string[] = MODEL_LISTS;
    if (
      !isRecord(value) ||
      value['version'] !== DATA_MODEL_VERSION ||
      lists.some((list) => !Array.isArray(value[list])) ||
      Object.keys(value).some(
        (key) => key !== 'version' && key !== 'logical' && !lists.includes(key),
      )
    ) {
      this.errors.add('Le modèle de données est mal formé.');
      return;
    }
    if ((value['data'] as unknown[]).length > MAX_DATA_ITEMS) {
      this.errors.add('Le dictionnaire contient trop de données.');
      return;
    }
    for (const item of value['data'] as unknown[]) {
      if (this.errors.size >= MAX_ERRORS) {
        return;
      }
      this.checkItem(item);
    }
    // Le MCD désigne les données par leur identifiant : il se vérifie après elles.
    if (this.errors.size === 0) {
      checkConceptualModel(value, {
        errors: this.errors,
        ids: this.ids,
        dataIds: new Set(this.ids),
      });
    }
  }

  private checkItem(value: unknown): void {
    if (!isRecord(value)) {
      this.errors.add('Une donnée du dictionnaire est mal formée.');
      return;
    }
    const label =
      typeof value['name'] === 'string' && value['name'].trim() !== ''
        ? `la donnée « ${value['name']} »`
        : 'une donnée';
    if (!this.checkFields(value, label)) {
      return;
    }
    const id = value['id'] as string;
    const name = (value['name'] as string).trim().toLowerCase();
    if (this.ids.has(id)) {
      this.errors.add(
        `Identifiant en double dans le dictionnaire : « ${id} ».`,
      );
    }
    if (this.names.has(name)) {
      this.errors.add(
        `Deux données du dictionnaire portent le nom « ${String(value['name'])} ».`,
      );
    }
    this.ids.add(id);
    this.names.add(name);
    this.checkSize(value, label);
    if (value['formula'] !== undefined && value['computed'] !== true) {
      this.errors.add(
        `Une règle de calcul est donnée pour ${label}, qui n’est pas calculée.`,
      );
    }
  }

  private checkFields(item: Element, label: string): boolean {
    const before = this.errors.size;
    for (const key of Object.keys(item)) {
      if (!(key in DATA_FIELDS)) {
        this.errors.add(`Propriété non autorisée sur ${label} : « ${key} ».`);
      }
    }
    for (const [name, field] of Object.entries(DATA_FIELDS)) {
      const value = item[name];
      if (value === undefined && field.required === true) {
        this.errors.add(`Propriété manquante sur ${label} : « ${name} ».`);
      } else if (value !== undefined && !field.check(value)) {
        this.errors.add(`Valeur non autorisée pour « ${name} » sur ${label}.`);
      }
    }
    return this.errors.size === before;
  }

  // Une longueur ne vaut que pour un texte ou un décimal ; des chiffres après la virgule,
  // que pour un décimal, et pas plus que sa longueur.
  private checkSize(item: Element, label: string): void {
    const type = item['type'];
    const length = item['length'] as number | undefined;
    const scale = item['scale'] as number | undefined;
    if (length !== undefined && !SIZED_TYPES.some((sized) => sized === type)) {
      this.errors.add(
        `Une longueur est donnée pour ${label}, dont le type n’en prend pas.`,
      );
    }
    if (scale !== undefined && type !== 'decimal') {
      this.errors.add(
        `Des chiffres après la virgule sont donnés pour ${label}, qui n’est pas un décimal.`,
      );
    } else if (scale !== undefined && scale > (length ?? scale)) {
      this.errors.add(
        `${label[0].toUpperCase()}${label.slice(1)} a plus de chiffres après la virgule que de chiffres en tout.`,
      );
    }
  }
}

// Renvoie les erreurs trouvées ; une liste vide signifie que le modèle est accepté.
export function validateDataModel(value: unknown): string[] {
  const validator = new DataModelValidator();
  validator.check(value);
  return [...validator.errors].slice(0, MAX_ERRORS);
}
