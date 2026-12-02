import { DataModel } from './data-model.js';

// Retouches du MCD d'un projet et de ses vues. Comme pour le dictionnaire, seule la forme
// des opérations est vérifiée ici : les valeurs le sont par la liste blanche, sur le
// résultat.

type Element = Record<string, unknown>;
type ListName = 'entities' | 'associations' | 'links' | 'views';

interface Kind {
  list: ListName;
  // Nom de l'élément dans l'opération (« entity ») et dans les messages.
  key: string;
  label: string;
  prefix: string;
}

const KINDS: Record<string, Kind> = {
  entity: {
    list: 'entities',
    key: 'entity',
    label: 'd’entité',
    prefix: 'entity',
  },
  association: {
    list: 'associations',
    key: 'association',
    label: 'd’association',
    prefix: 'association',
  },
  link: { list: 'links', key: 'link', label: 'de lien', prefix: 'link' },
  view: { list: 'views', key: 'view', label: 'de vue', prefix: 'view' },
};

export class ConceptualEditError extends Error {}

function isRecord(value: unknown): value is Element {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function everyId(model: DataModel): Set<string> {
  return new Set(
    [
      model.data,
      model.entities,
      model.associations,
      model.links,
      model.views,
    ].flatMap((list) => list.map((item) => item.id)),
  );
}

function freshId(model: DataModel, prefix: string): string {
  const taken = everyId(model);
  let number = 1;
  while (taken.has(`${prefix}-${number}`)) {
    number += 1;
  }
  return `${prefix}-${number}`;
}

function indexOf(model: DataModel, kind: Kind, id: unknown): number {
  const index = model[kind.list].findIndex((item) => item.id === id);
  if (index < 0) {
    throw new ConceptualEditError(
      `Il n’y a pas ${kind.label} « ${String(id)} » dans le modèle.`,
    );
  }
  return index;
}

// Un nom s'enregistre sans ses espaces de bord.
function trimmed(fields: Element): Element {
  const name = fields['name'];
  return typeof name === 'string' ? { ...fields, name: name.trim() } : fields;
}

// Listes qu'un élément ajouté sans elles reçoit vides.
const DEFAULTS: Partial<Record<ListName, Element>> = {
  entities: { attributes: [] },
  associations: { attributes: [] },
  views: { nodes: [], links: [] },
};

function add(model: DataModel, kind: Kind, value: unknown): void {
  if (!isRecord(value)) {
    throw new ConceptualEditError(
      `« ${kind.key} » doit décrire l’élément à ajouter.`,
    );
  }
  const element = {
    ...DEFAULTS[kind.list],
    ...trimmed(value),
    id: value['id'] ?? freshId(model, kind.prefix),
  };
  (model[kind.list] as unknown[]).push(element);
}

function update(
  model: DataModel,
  kind: Kind,
  id: unknown,
  changes: unknown,
): void {
  if (!isRecord(changes) || 'id' in changes) {
    throw new ConceptualEditError(
      '« changes » doit lister les propriétés à changer, sans l’identifiant.',
    );
  }
  const index = indexOf(model, kind, id);
  const result: Element = { ...model[kind.list][index] };
  for (const [name, value] of Object.entries(trimmed(changes))) {
    if (value === null) {
      delete result[name];
    } else {
      result[name] = value;
    }
  }
  (model[kind.list] as unknown[])[index] = result;
}

// Retire des vues et du diagramme du MLD les places et les tracés qui désignent ces éléments.
function unplace(model: DataModel, ids: Set<string>): void {
  model.views = model.views.map((view) => ({
    ...view,
    nodes: view.nodes.filter((node) => !ids.has(node.id)),
    links: view.links.filter((link) => !ids.has(link.id)),
  }));
  if (model.logical) {
    model.logical = {
      nodes: model.logical.nodes.filter((node) => !ids.has(node.id)),
      links: model.logical.links.filter((link) => !ids.has(link.id)),
    };
  }
}

// Une entité ou une association retirée emporte ses liens ; tout ce qui disparaît du
// modèle disparaît aussi des vues.
function remove(model: DataModel, kind: Kind, id: unknown): void {
  const index = indexOf(model, kind, id);
  const removed = new Set([model[kind.list][index].id]);
  model[kind.list].splice(index, 1);
  if (kind.list === 'entities' || kind.list === 'associations') {
    const end = kind.list === 'entities' ? 'entity' : 'association';
    for (const link of model.links) {
      if (link[end] === id) {
        removed.add(link.id);
      }
    }
    model.links = model.links.filter((link) => !removed.has(link.id));
  }
  unplace(model, removed);
}

// Une donnée retirée du dictionnaire quitte l'entité ou l'association qui la portait.
export function detachData(model: DataModel, dataId: string): void {
  model.entities = model.entities.map((entity) => ({
    ...entity,
    attributes: entity.attributes.filter(
      (attribute) => attribute.data !== dataId,
    ),
  }));
  model.associations = model.associations.map((association) => ({
    ...association,
    attributes: association.attributes.filter((data) => data !== dataId),
  }));
}

// Applique une opération du MCD ; faux si l'opération n'en est pas une.
export function applyConceptual(model: DataModel, operation: Element): boolean {
  const match = /^(add|update|remove)_(entity|association|link|view)$/.exec(
    String(operation['op']),
  );
  if (!match) {
    return false;
  }
  const kind = KINDS[match[2]];
  if (match[1] === 'add') {
    add(model, kind, operation[kind.key]);
  } else if (match[1] === 'update') {
    update(model, kind, operation['id'], operation['changes']);
  } else {
    remove(model, kind, operation['id']);
  }
  return true;
}
