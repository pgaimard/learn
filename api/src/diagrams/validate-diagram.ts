import {
  ARROW_KINDS,
  ATTRIBUTE_SHAPES,
  CARDINALITIES,
  CLASS_KINDS,
  CLASS_RELATIONS,
  Diagram,
  DiagramDraft,
  DIAGRAM_COLORS,
  DIAGRAM_MODES,
  DIAGRAM_VERSION,
  DiagramMode,
  EDGE_RELATIONS,
  EDGE_ROUTINGS,
  MAX_COORDINATE,
  MAX_DIAGRAM_EDGES,
  MAX_ATTRIBUTE_NAME,
  MAX_DIAGRAM_NODES,
  MAX_EDGE_LABEL,
  MAX_EDGE_MULTIPLICITY,
  MAX_EDGE_POINTS,
  MAX_EDGE_ROLE,
  MAX_MEMBER_NAME,
  MAX_MEMBER_PARAMETERS,
  MAX_MEMBER_TYPE,
  MAX_NODE_ATTRIBUTES,
  MAX_NODE_MEMBERS,
  MAX_NODE_SIZE,
  MAX_NODE_TEXT,
  MAX_STATE_ACTIVITY,
  MAX_TRANSITION_TEXT,
  MEMBER_KINDS,
  MODE_SHAPES,
  NAVIGABILITIES,
  NODE_SHAPES,
  PARENT_SHAPES,
  STATE_ACTIVITIES,
  STROKE_WIDTHS,
  TEXT_SIZES,
  USE_CASE_RELATIONS,
  VISIBILITIES,
  WHOLE_RELATIONS,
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

// Paramètre d'une opération : un nom, et peut-être un type.
const isParameter: Check = (value) =>
  isRecord(value) &&
  Object.keys(value).every((key) => key === 'name' || key === 'type') &&
  isTextUpTo(MAX_MEMBER_NAME)(value['name']) &&
  (value['type'] === undefined || isTextUpTo(MAX_MEMBER_TYPE)(value['type']));

const isParameters: Check = (value) =>
  Array.isArray(value) &&
  value.length <= MAX_MEMBER_PARAMETERS &&
  value.every(isParameter);

// Activités internes d'un état : entry, do, exit, chacune un texte non vide.
const isActivities: Check = (value) =>
  isRecord(value) &&
  Object.entries(value).every(
    ([key, text]) =>
      isOneOf(STATE_ACTIVITIES)(key) &&
      isTextUpTo(MAX_STATE_ACTIVITY)(text) &&
      text !== '',
  );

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
  attributes: {
    check: (value) =>
      Array.isArray(value) && value.length <= MAX_NODE_ATTRIBUTES,
  },
  classKind: { check: isOneOf(CLASS_KINDS) },
  members: {
    check: (value) => Array.isArray(value) && value.length <= MAX_NODE_MEMBERS,
  },
  activities: { check: isActivities },
  ...STYLE_FIELDS,
};

const MEMBER_FIELDS: Record<string, Field> = {
  id: { check: isId, required: true },
  kind: { check: isOneOf(MEMBER_KINDS), required: true },
  name: { check: isTextUpTo(MAX_MEMBER_NAME), required: true },
  visibility: { check: isOneOf(VISIBILITIES) },
  type: { check: isTextUpTo(MAX_MEMBER_TYPE) },
  parameters: { check: isParameters },
};

const ATTRIBUTE_FIELDS: Record<string, Field> = {
  id: { check: isId, required: true },
  name: { check: isTextUpTo(MAX_ATTRIBUTE_NAME), required: true },
  identifier: { check: isBoolean },
};

// Propriétés d'un lien réservées au mode Merise.
const MERISE_EDGE_KEYS = ['cardinality', 'role', 'relative'];

// Bouts d'une association d'un diagramme de classes.
const ASSOCIATION_END_KEYS = [
  'sourceMultiplicity',
  'targetMultiplicity',
  'sourceRole',
  'targetRole',
  'navigability',
];

// Parties de l'étiquette d'une transition d'un diagramme d'états-transitions.
const TRANSITION_KEYS = ['event', 'guard', 'action'];

// Natures de lien de chaque mode qui en a.
const MODE_RELATIONS: Partial<Record<DiagramMode, readonly string[]>> = {
  'use-case': USE_CASE_RELATIONS,
  class: CLASS_RELATIONS,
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
  cardinality: { check: isOneOf(CARDINALITIES) },
  role: { check: isTextUpTo(MAX_EDGE_ROLE) },
  relative: { check: isBoolean },
  relation: { check: isOneOf(EDGE_RELATIONS) },
  sourceMultiplicity: { check: isTextUpTo(MAX_EDGE_MULTIPLICITY) },
  targetMultiplicity: { check: isTextUpTo(MAX_EDGE_MULTIPLICITY) },
  sourceRole: { check: isTextUpTo(MAX_EDGE_ROLE) },
  targetRole: { check: isTextUpTo(MAX_EDGE_ROLE) },
  navigability: { check: isOneOf(NAVIGABILITIES) },
  event: { check: isTextUpTo(MAX_TRANSITION_TEXT) },
  guard: { check: isTextUpTo(MAX_TRANSITION_TEXT) },
  action: { check: isTextUpTo(MAX_TRANSITION_TEXT) },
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
const ATTRIBUTE_KIND: Kind = {
  the: 'l’attribut',
  one: 'Un élément « attributes »',
};
const MEMBER_KIND: Kind = {
  the: 'le membre',
  one: 'Un élément « members »',
};

class DiagramValidator {
  readonly errors = new Set<string>();
  // Formes bien formées, par identifiant.
  private readonly nodes = new Map<string, Element>();
  private readonly ids = new Set<string>();
  private mode: DiagramMode = 'free';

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
    this.mode = value['mode'] as DiagramMode;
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
      this.checkShape(id, node);
      this.checkAttributes(id, node);
      this.checkMembers(id, node);
      this.checkActivities(id, node);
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

  // La forme appartient au mode du schéma.
  private checkShape(id: string, node: Element): void {
    const shape = String(node['shape']);
    if (!MODE_SHAPES[this.mode].some((allowed) => allowed === shape)) {
      this.errors.add(
        `La forme « ${id} » est de type « ${shape} », qui n’existe pas dans un schéma de mode « ${this.mode} ».`,
      );
    }
  }

  // Seules une entité et une association portent des attributs ; seul l'attribut d'une
  // entité peut faire partie d'un identifiant.
  private checkAttributes(id: string, node: Element): void {
    const attributes = node['attributes'] as unknown[] | undefined;
    if (attributes === undefined) {
      return;
    }
    if (!ATTRIBUTE_SHAPES.includes(String(node['shape']))) {
      this.errors.add(
        `La forme « ${id} » ne peut pas porter d’attributs : ce n’est ni une entité ni une association.`,
      );
      return;
    }
    for (const value of attributes) {
      const attribute = this.checkElement(
        value,
        ATTRIBUTE_FIELDS,
        ATTRIBUTE_KIND,
      );
      if (attribute?.['identifier'] === true && node['shape'] !== 'entity') {
        this.errors.add(
          `L’attribut « ${String(attribute['id'])} » ne peut pas être un identifiant : « ${id} » n’est pas une entité.`,
        );
      }
    }
  }

  // Seule une classe a une nature et des membres ; seule une opération a des paramètres.
  private checkMembers(id: string, node: Element): void {
    const members = node['members'] as unknown[] | undefined;
    if (members === undefined && node['classKind'] === undefined) {
      return;
    }
    if (node['shape'] !== 'class') {
      this.errors.add(
        `La forme « ${id} » ne peut porter ni nature de classe ni membres : ce n’est pas une classe.`,
      );
      return;
    }
    for (const value of members ?? []) {
      const member = this.checkElement(value, MEMBER_FIELDS, MEMBER_KIND);
      if (
        member?.['parameters'] !== undefined &&
        member['kind'] !== 'operation'
      ) {
        this.errors.add(
          `Le membre « ${String(member['id'])} » ne peut pas avoir de paramètres : ce n’est pas une opération.`,
        );
      }
    }
  }

  // Seul un état a des activités internes.
  private checkActivities(id: string, node: Element): void {
    if (node['activities'] !== undefined && node['shape'] !== 'state') {
      this.errors.add(
        `La forme « ${id} » ne peut pas porter d’activités : ce n’est pas un état.`,
      );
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
        return;
      }
    }
    this.checkMeriseEdge(edge);
    this.checkRelation(edge);
    this.checkAssociationEnds(edge);
    this.checkTransition(edge);
  }

  // Événement, garde et action : seulement dans un diagramme d'états-transitions.
  private checkTransition(edge: Element): void {
    if (
      this.mode !== 'state' &&
      TRANSITION_KEYS.some((key) => edge[key] !== undefined)
    ) {
      this.errors.add(
        `Le lien « ${String(edge['id'])} » porte un événement, une garde ou une action : cela n’existe que dans un diagramme d’états-transitions.`,
      );
    }
  }

  // La nature d'un lien est l'une de celles du mode du schéma.
  private checkRelation(edge: Element): void {
    // Une chaîne : la liste blanche des propriétés l'a déjà vérifié.
    const relation = edge['relation'] as string | undefined;
    if (relation === undefined) {
      return;
    }
    const allowed = MODE_RELATIONS[this.mode];
    if (allowed === undefined) {
      this.errors.add(
        `Le lien « ${String(edge['id'])} » a une nature (« relation ») : cela n’existe que dans un diagramme de cas d’utilisation ou de classes.`,
      );
    } else if (!allowed.includes(relation)) {
      this.errors.add(
        `Le lien « ${String(edge['id'])} » est de nature « ${relation} », qui n’existe pas dans un schéma de mode « ${this.mode} » : ${allowed.join(', ')}.`,
      );
    }
  }

  // Multiplicité, rôle et navigabilité : seulement dans un diagramme de classes, sur une
  // association, une agrégation ou une composition. Le losange d'une agrégation ou d'une
  // composition occupe le départ : elle ne se parcourt que vers l'arrivée.
  private checkAssociationEnds(edge: Element): void {
    if (ASSOCIATION_END_KEYS.every((key) => edge[key] === undefined)) {
      return;
    }
    const id = String(edge['id']);
    const relation = edge['relation'];
    const whole = WHOLE_RELATIONS.includes(String(relation));
    if (this.mode !== 'class' || (relation !== undefined && !whole)) {
      this.errors.add(
        `Le lien « ${id} » porte une multiplicité, un rôle ou une navigabilité : ce doit être une association, une agrégation ou une composition d’un diagramme de classes.`,
      );
    } else if (
      whole &&
      ['backward', 'both'].includes(String(edge['navigability']))
    ) {
      this.errors.add(
        `Le lien « ${id} » est une agrégation ou une composition : sa navigabilité ne peut être que « forward », vers l’arrivée.`,
      );
    }
  }

  // Cardinalité, rôle et identification relative : seulement dans un schéma Merise, sur un
  // lien entre une entité et une association.
  private checkMeriseEdge(edge: Element): void {
    if (MERISE_EDGE_KEYS.every((key) => edge[key] === undefined)) {
      return;
    }
    const id = String(edge['id']);
    const shapes = ['source', 'target']
      .map((end) => String(this.nodes.get(edge[end] as string)?.['shape']))
      .sort();
    if (
      this.mode !== 'merise' ||
      shapes[0] !== 'association' ||
      shapes[1] !== 'entity'
    ) {
      this.errors.add(
        `Le lien « ${id} » porte une cardinalité, un rôle ou une identification relative : il doit relier une entité et une association d’un schéma Merise.`,
      );
    } else if (edge['relative'] === true && edge['cardinality'] !== '1,1') {
      this.errors.add(
        `Le lien « ${id} » est une identification relative : sa cardinalité doit être « 1,1 ».`,
      );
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
