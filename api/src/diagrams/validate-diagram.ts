import {
  ARROW_KINDS,
  Diagram,
  DiagramDraft,
  DIAGRAM_COLORS,
  DIAGRAM_MODES,
  DIAGRAM_VERSION,
  EDGE_ROUTINGS,
  MAX_COORDINATE,
  MAX_DIAGRAM_EDGES,
  MAX_DIAGRAM_NODES,
  MAX_EDGE_LABEL,
  MAX_EDGE_POINTS,
  MAX_NODE_SIZE,
  MAX_NODE_TEXT,
  NODE_SHAPES,
  PARENT_SHAPES,
  STROKE_WIDTHS,
  TEXT_SIZES,
} from './diagram.js';

// Liste blanche d'un schéma. Tout ce qui n'y figure pas est refusé : le schéma reçu est
// traité comme hostile, même s'il vient de notre éditeur.

const MAX_ERRORS = 10;
const ELEMENT_ID = /^[A-Za-z0-9_-]{1,40}$/;

type Check = (value: unknown) => boolean;
type Element = Record<string, unknown>;

interface Field {
  check: Check;
  required?: boolean;
}

function isRecord(value: unknown): value is Element {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isId: Check = (value) =>
  typeof value === 'string' && ELEMENT_ID.test(value);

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

const isTextUpTo =
  (length: number): Check =>
  (value) =>
    typeof value === 'string' && value.length <= length;

const isCoordinate = isNumberBetween(-MAX_COORDINATE, MAX_COORDINATE);
const isSize = isNumberBetween(1, MAX_NODE_SIZE);

const isPoint: Check = (value) =>
  isRecord(value) &&
  Object.keys(value).length === 2 &&
  isCoordinate(value['x']) &&
  isCoordinate(value['y']);

const isPoints: Check = (value) =>
  Array.isArray(value) &&
  value.length <= MAX_EDGE_POINTS &&
  value.every(isPoint);

const STYLE_FIELDS: Record<string, Field> = {
  color: { check: isOneOf(DIAGRAM_COLORS) },
  strokeWidth: { check: isOneOf(STROKE_WIDTHS) },
  textSize: { check: isOneOf(TEXT_SIZES) },
};

const NODE_FIELDS: Record<string, Field> = {
  id: { check: isId, required: true },
  shape: { check: isOneOf(NODE_SHAPES), required: true },
  x: { check: isCoordinate, required: true },
  y: { check: isCoordinate, required: true },
  width: { check: isSize, required: true },
  height: { check: isSize, required: true },
  text: { check: isTextUpTo(MAX_NODE_TEXT) },
  parent: { check: isId },
  ...STYLE_FIELDS,
};

const EDGE_FIELDS: Record<string, Field> = {
  id: { check: isId, required: true },
  source: { check: isId, required: true },
  target: { check: isId, required: true },
  routing: { check: isOneOf(EDGE_ROUTINGS) },
  startArrow: { check: isOneOf(ARROW_KINDS) },
  endArrow: { check: isOneOf(ARROW_KINDS) },
  dashed: { check: isBoolean },
  label: { check: isTextUpTo(MAX_EDGE_LABEL) },
  points: { check: isPoints },
  ...STYLE_FIELDS,
};

const DIAGRAM_FIELDS: Record<string, Field> = {
  version: { check: (value) => value === DIAGRAM_VERSION, required: true },
  mode: { check: isOneOf(DIAGRAM_MODES), required: true },
  nodes: { check: Array.isArray, required: true },
  edges: { check: Array.isArray, required: true },
};

// Formes d'une ébauche : la position et la taille deviennent facultatives.
const DRAFT_NODE_FIELDS: Record<string, Field> = {
  ...NODE_FIELDS,
  x: { check: isCoordinate },
  y: { check: isCoordinate },
  width: { check: isSize },
  height: { check: isSize },
};

// Façon de nommer une forme ou un lien dans un message d'erreur.
interface Kind {
  the: string;
  one: string;
}

const NODE_KIND: Kind = { the: 'la forme', one: 'Un élément « nodes »' };
const EDGE_KIND: Kind = { the: 'le lien', one: 'Un élément « edges »' };

class DiagramValidator {
  readonly errors = new Set<string>();
  // Formes bien formées, par identifiant.
  private readonly nodes = new Map<string, Element>();
  private readonly ids = new Set<string>();

  // draft : ébauche de schéma, dont les formes peuvent ne pas être placées.
  constructor(private readonly draft = false) {}

  check(value: unknown): void {
    if (
      !isRecord(value) ||
      !this.checkFields(value, DIAGRAM_FIELDS, 'le schéma')
    ) {
      this.errors.add('Le schéma est mal formé.');
      return;
    }
    const nodes = value['nodes'] as unknown[];
    const edges = value['edges'] as unknown[];
    if (nodes.length > MAX_DIAGRAM_NODES || edges.length > MAX_DIAGRAM_EDGES) {
      this.errors.add('Le schéma contient trop de formes ou de liens.');
      return;
    }
    for (const node of nodes) {
      const fields = this.draft ? DRAFT_NODE_FIELDS : NODE_FIELDS;
      this.checkElement(node, fields, NODE_KIND, this.nodes);
    }
    for (const [id, node] of this.nodes) {
      this.checkPlacement(id, node);
    }
    for (const [id, node] of this.nodes) {
      this.checkParent(id, node);
    }
    for (const edge of edges) {
      this.checkEdge(edge);
    }
  }

  // Vérifie les propriétés d'un élément ; faux si l'une d'elles est refusée.
  private checkFields(
    element: Element,
    fields: Record<string, Field>,
    label: string,
  ): boolean {
    const before = this.errors.size;
    for (const key of Object.keys(element)) {
      if (!(key in fields)) {
        this.errors.add(`Propriété non autorisée sur ${label} : « ${key} ».`);
      }
    }
    for (const [name, field] of Object.entries(fields)) {
      const value = element[name];
      if (value === undefined && field.required !== true) {
        continue;
      }
      if (value === undefined) {
        this.errors.add(`Propriété manquante sur ${label} : « ${name} ».`);
      } else if (!field.check(value)) {
        this.errors.add(`Valeur non autorisée pour « ${name} » sur ${label}.`);
      }
    }
    return this.errors.size === before;
  }

  // Vérifie une forme ou un lien et retient son identifiant, qui doit être unique.
  private checkElement(
    value: unknown,
    fields: Record<string, Field>,
    kind: Kind,
    kept?: Map<string, Element>,
  ): Element | null {
    if (this.errors.size >= MAX_ERRORS) {
      return null;
    }
    if (!isRecord(value)) {
      this.errors.add(`${kind.one} du schéma est mal formé.`);
      return null;
    }
    const id: unknown = value['id'];
    const label = isId(id) ? `${kind.the} « ${String(id)} »` : kind.the;
    if (!this.checkFields(value, fields, label)) {
      return null;
    }
    if (typeof id !== 'string' || this.ids.has(id)) {
      this.errors.add(
        `Identifiant en double dans le schéma : « ${String(id)} ».`,
      );
      return null;
    }
    this.ids.add(id);
    kept?.set(id, value);
    return value;
  }

  // La forme parente existe, peut contenir des formes et ne se contient pas elle-même.
  private checkParent(id: string, node: Element): void {
    const seen = new Set([id]);
    let current = node;
    while (typeof current['parent'] === 'string') {
      const parent = this.nodes.get(current['parent']);
      if (
        parent === undefined ||
        !PARENT_SHAPES.includes(String(parent['shape']))
      ) {
        this.errors.add(
          `La forme « ${String(current['id'])} » a pour parent « ${current['parent']} », qui n’est ni un conteneur ni un groupe du schéma.`,
        );
        return;
      }
      if (seen.has(current['parent'])) {
        this.errors.add(`La forme « ${id} » est contenue dans elle-même.`);
        return;
      }
      seen.add(current['parent']);
      current = parent;
    }
  }

  // Une forme est placée ou ne l'est pas : une abscisse sans ordonnée ne dit rien.
  private checkPlacement(id: string, node: Element): void {
    if ((node['x'] === undefined) !== (node['y'] === undefined)) {
      this.errors.add(
        `La forme « ${id} » a une seule de ses deux coordonnées : donnez « x » et « y », ou aucune.`,
      );
    }
  }

  private checkEdge(value: unknown): void {
    const edge = this.checkElement(value, EDGE_FIELDS, EDGE_KIND);
    if (edge === null) {
      return;
    }
    for (const end of ['source', 'target']) {
      if (!this.nodes.has(edge[end] as string)) {
        this.errors.add(
          `Le lien « ${String(edge['id'])} » est relié à une forme absente du schéma : « ${String(edge[end])} ».`,
        );
      }
    }
  }
}

// Renvoie les erreurs trouvées ; une liste vide signifie que le schéma est accepté.
export function validateDiagram(value: unknown): string[] {
  const validator = new DiagramValidator();
  validator.check(value);
  return [...validator.errors].slice(0, MAX_ERRORS);
}

// Même vérification pour une ébauche : un schéma dont les formes peuvent n'avoir ni
// position ni taille, que la mise en page complète avant l'enregistrement.
export function validateDiagramDraft(value: unknown): string[] {
  const validator = new DiagramValidator(true);
  validator.check(value);
  return [...validator.errors].slice(0, MAX_ERRORS);
}

export function isDiagramDraft(value: unknown): value is DiagramDraft {
  return validateDiagramDraft(value).length === 0;
}

export function isDiagram(value: unknown): value is Diagram {
  return validateDiagram(value).length === 0;
}
