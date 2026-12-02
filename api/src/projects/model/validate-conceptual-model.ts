import {
  CARDINALITIES,
  DIAGRAM_COLORS,
  EDGE_ROUTINGS,
  MAX_COORDINATE,
  MAX_EDGE_POINTS,
  MAX_EDGE_ROLE,
  MAX_NODE_SIZE,
} from '../../diagrams/diagram.js';
import {
  MAX_ELEMENT_ATTRIBUTES,
  MAX_ELEMENT_NAME,
  MAX_MODEL_ELEMENTS,
  MAX_MODEL_LINKS,
  MAX_MODEL_VIEWS,
} from './conceptual-model.js';

// Liste blanche du MCD d'un projet et de ses vues. Elle suit celle du dictionnaire : les
// identifiants sont uniques dans tout le modèle, et un attribut désigne une donnée.

const ELEMENT_ID = /^[A-Za-z0-9_-]{1,40}$/;

type Element = Record<string, unknown>;
type Check = (value: unknown) => boolean;

export interface ModelChecks {
  errors: Set<string>;
  // Identifiants déjà pris dans le modèle, données comprises.
  ids: Set<string>;
  // Données du dictionnaire.
  dataIds: Set<string>;
}

function isRecord(value: unknown): value is Element {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isId: Check = (value) =>
  typeof value === 'string' && ELEMENT_ID.test(value);
const isName: Check = (value) =>
  typeof value === 'string' &&
  value.length > 0 &&
  value === value.trim() &&
  value.length <= MAX_ELEMENT_NAME;
const isBoolean: Check = (value) => typeof value === 'boolean';
const isOneOf =
  (values: readonly unknown[]): Check =>
  (value) =>
    values.includes(value);
const isNumberBetween =
  (min: number, max: number): Check =>
  (value) =>
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max;
const isCoordinate = isNumberBetween(-MAX_COORDINATE, MAX_COORDINATE);
const isSize = isNumberBetween(1, MAX_NODE_SIZE);
const isPoints: Check = (value) =>
  Array.isArray(value) &&
  value.length <= MAX_EDGE_POINTS &&
  value.every(
    (point) =>
      isRecord(point) &&
      Object.keys(point).length === 2 &&
      isCoordinate(point['x']) &&
      isCoordinate(point['y']),
  );
const isListUpTo =
  (length: number): Check =>
  (value) =>
    Array.isArray(value) && value.length <= length;

type Fields = Record<string, { check: Check; required?: boolean }>;

const ELEMENT_FIELDS: Fields = {
  id: { check: isId, required: true },
  name: { check: isName, required: true },
  attributes: { check: isListUpTo(MAX_ELEMENT_ATTRIBUTES), required: true },
};
const ENTITY_ATTRIBUTE_FIELDS: Fields = {
  data: { check: isId, required: true },
  identifier: { check: isBoolean },
};
const LINK_FIELDS: Fields = {
  id: { check: isId, required: true },
  entity: { check: isId, required: true },
  association: { check: isId, required: true },
  cardinality: { check: isOneOf(CARDINALITIES) },
  role: {
    check: (value) =>
      typeof value === 'string' && value.length <= MAX_EDGE_ROLE,
  },
  relative: { check: isBoolean },
};
const VIEW_FIELDS: Fields = {
  id: { check: isId, required: true },
  name: { check: isName, required: true },
  nodes: { check: isListUpTo(2 * MAX_MODEL_ELEMENTS), required: true },
  links: { check: isListUpTo(MAX_MODEL_LINKS), required: true },
};
const LOGICAL_FIELDS: Fields = {
  nodes: { check: isListUpTo(2 * MAX_MODEL_ELEMENTS), required: true },
  links: { check: isListUpTo(MAX_MODEL_LINKS), required: true },
};
const VIEW_NODE_FIELDS: Fields = {
  id: { check: isId, required: true },
  x: { check: isCoordinate, required: true },
  y: { check: isCoordinate, required: true },
  width: { check: isSize, required: true },
  height: { check: isSize, required: true },
  color: { check: isOneOf(DIAGRAM_COLORS) },
};
const VIEW_LINK_FIELDS: Fields = {
  id: { check: isId, required: true },
  routing: { check: isOneOf(EDGE_ROUTINGS) },
  points: { check: isPoints },
};

class ConceptualValidator {
  private readonly entities = new Set<string>();
  private readonly associations = new Set<string>();
  private readonly links = new Set<string>();
  // Données déjà portées par une entité ou une association.
  private readonly carried = new Set<string>();

  constructor(private readonly checks: ModelChecks) {}

  check(model: Element): void {
    const lists = {
      entities: model['entities'] as unknown[],
      associations: model['associations'] as unknown[],
      links: model['links'] as unknown[],
      views: model['views'] as unknown[],
    };
    if (
      lists.entities.length > MAX_MODEL_ELEMENTS ||
      lists.associations.length > MAX_MODEL_ELEMENTS ||
      lists.links.length > MAX_MODEL_LINKS ||
      lists.views.length > MAX_MODEL_VIEWS
    ) {
      this.checks.errors.add('Le MCD contient trop d’éléments.');
      return;
    }
    for (const entity of lists.entities) {
      this.checkElement(entity, 'l’entité', this.entities);
    }
    for (const association of lists.associations) {
      this.checkElement(association, 'l’association', this.associations);
    }
    for (const link of lists.links) {
      this.checkLink(link);
    }
    for (const view of lists.views) {
      this.checkView(view);
    }
    if (model['logical'] !== undefined) {
      this.checkLogical(model['logical']);
    }
  }

  private fields(
    value: unknown,
    fields: Fields,
    label: string,
  ): Element | null {
    const { errors } = this.checks;
    if (!isRecord(value)) {
      errors.add(`Le modèle contient ${label} mal formé(e).`);
      return null;
    }
    const before = errors.size;
    for (const key of Object.keys(value)) {
      if (!(key in fields)) {
        errors.add(`Propriété non autorisée sur ${label} : « ${key} ».`);
      }
    }
    for (const [name, field] of Object.entries(fields)) {
      const given = value[name];
      if (given === undefined && field.required === true) {
        errors.add(`Propriété manquante sur ${label} : « ${name} ».`);
      } else if (given !== undefined && !field.check(given)) {
        errors.add(`Valeur non autorisée pour « ${name} » sur ${label}.`);
      }
    }
    return errors.size === before ? value : null;
  }

  // Retient un identifiant, qui doit être libre dans tout le modèle.
  private claim(id: string): void {
    if (this.checks.ids.has(id)) {
      this.checks.errors.add(
        `Identifiant en double dans le modèle : « ${id} ».`,
      );
    }
    this.checks.ids.add(id);
  }

  private named(kind: string, value: unknown): string {
    return isRecord(value) && typeof value['name'] === 'string'
      ? `${kind} « ${value['name']} »`
      : kind;
  }

  private checkElement(value: unknown, kind: string, kept: Set<string>): void {
    const label = this.named(kind, value);
    const element = this.fields(value, ELEMENT_FIELDS, label);
    if (!element) {
      return;
    }
    this.claim(element['id'] as string);
    kept.add(element['id'] as string);
    for (const attribute of element['attributes'] as unknown[]) {
      const data =
        kept === this.entities
          ? this.fields(
              attribute,
              ENTITY_ATTRIBUTE_FIELDS,
              `un attribut de ${label}`,
            )?.['data']
          : attribute;
      if (data !== undefined) {
        this.carry(data, label);
      }
    }
  }

  // Un attribut est une donnée du dictionnaire, portée par un seul élément.
  private carry(data: unknown, label: string): void {
    if (typeof data !== 'string' || !this.checks.dataIds.has(data)) {
      this.checks.errors.add(
        `Un attribut de ${label} désigne une donnée absente du dictionnaire : « ${String(data)} ».`,
      );
    } else if (this.carried.has(data)) {
      this.checks.errors.add(
        `La donnée « ${data} » est portée par plusieurs entités ou associations.`,
      );
    }
    if (typeof data === 'string') {
      this.carried.add(data);
    }
  }

  private checkLink(value: unknown): void {
    const link = this.fields(value, LINK_FIELDS, 'un lien');
    if (!link) {
      return;
    }
    const id = link['id'] as string;
    this.claim(id);
    this.links.add(id);
    if (
      !this.entities.has(link['entity'] as string) ||
      !this.associations.has(link['association'] as string)
    ) {
      this.checks.errors.add(
        `Le lien « ${id} » doit relier une entité et une association du modèle.`,
      );
    }
    if (link['relative'] === true && link['cardinality'] !== '1,1') {
      this.checks.errors.add(
        `Le lien « ${id} » est une identification relative : sa cardinalité doit être « 1,1 ».`,
      );
    }
  }

  private checkView(value: unknown): void {
    const label = this.named('la vue', value);
    const view = this.fields(value, VIEW_FIELDS, label);
    if (!view) {
      return;
    }
    this.claim(view['id'] as string);
    this.checkLayout(view, label);
  }

  // Disposition du diagramme du MLD : mêmes règles que pour une vue.
  private checkLogical(value: unknown): void {
    const label = 'la disposition du MLD';
    const layout = this.fields(value, LOGICAL_FIELDS, label);
    if (layout) {
      this.checkLayout(layout, label);
    }
  }

  private checkLayout(view: Element, label: string): void {
    this.checkPlaced(
      view['nodes'] as unknown[],
      VIEW_NODE_FIELDS,
      label,
      (id) =>
        this.entities.has(id) || this.associations.has(id)
          ? null
          : `${capitalized(label)} place un élément absent du modèle : « ${id} ».`,
    );
    this.checkPlaced(
      view['links'] as unknown[],
      VIEW_LINK_FIELDS,
      label,
      (id) =>
        this.links.has(id)
          ? null
          : `${capitalized(label)} trace un lien absent du modèle : « ${id} ».`,
    );
  }

  // Chaque élément figure au plus une fois dans une vue, et existe dans le modèle.
  private checkPlaced(
    items: unknown[],
    fields: Fields,
    label: string,
    missing: (id: string) => string | null,
  ): void {
    const seen = new Set<string>();
    for (const value of items) {
      const item = this.fields(value, fields, `un élément de ${label}`);
      if (!item) {
        continue;
      }
      const id = item['id'] as string;
      const error = seen.has(id)
        ? `${capitalized(label)} contient deux fois « ${id} ».`
        : missing(id);
      if (error) {
        this.checks.errors.add(error);
      }
      seen.add(id);
    }
  }
}

function capitalized(text: string): string {
  return `${text[0].toUpperCase()}${text.slice(1)}`;
}

// Vérifie les entités, les associations, les liens et les vues d'un modèle dont les
// quatre listes sont présentes.
export function checkConceptualModel(
  model: Element,
  checks: ModelChecks,
): void {
  new ConceptualValidator(checks).check(model);
}
