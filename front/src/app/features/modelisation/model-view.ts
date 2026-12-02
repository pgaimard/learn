import { Diagram, DiagramAttribute, DiagramEdge, DiagramNode } from '../schemas/diagram';
import { DataModel, ModelView, ViewLink, ViewNode } from './data-model';
import { DataModelOperation } from './project-model.service';

// Passage entre une vue du MCD d'un projet et le dessin que l'éditeur de schémas manipule.
// À l'ouverture, la vue devient un schéma Merise ; à chaque modification, l'écart entre ce
// schéma et le modèle devient une liste d'opérations. Les identifiants sont les mêmes des
// deux côtés : celui d'une forme est celui de son entité ou de son association, celui d'un
// attribut est celui de sa donnée, celui d'un lien est celui du lien du modèle.

// Dessin d'une vue : ses éléments, et les liens dont les deux bouts y sont.
export function viewDiagram(model: DataModel, view: ModelView): Diagram {
  const names = new Map(model.data.map((item) => [item.id, item.name]));
  const entities = new Map(model.entities.map((entity) => [entity.id, entity]));
  const associations = new Map(model.associations.map((entry) => [entry.id, entry]));
  const nodes: DiagramNode[] = [];
  for (const { id, color, ...place } of view.nodes) {
    const entity = entities.get(id);
    const association = associations.get(id);
    const attributes: DiagramAttribute[] = entity
      ? entity.attributes.map(({ data, identifier }) => ({
          id: data,
          name: names.get(data) ?? '',
          ...(identifier === true ? { identifier: true } : {}),
        }))
      : (association?.attributes ?? []).map((data) => ({ id: data, name: names.get(data) ?? '' }));
    nodes.push({
      id,
      shape: entity ? 'entity' : 'association',
      ...place,
      text: (entity ?? association)?.name ?? '',
      ...(color ? { color } : {}),
      ...(attributes.length > 0 ? { attributes } : {}),
    });
  }
  const placed = new Set(view.nodes.map((node) => node.id));
  const traces = new Map(view.links.map((link) => [link.id, link]));
  const edges: DiagramEdge[] = model.links
    .filter((link) => placed.has(link.entity) && placed.has(link.association))
    .map((link) => {
      const trace = traces.get(link.id);
      return {
        id: link.id,
        source: link.entity,
        target: link.association,
        ...(trace?.routing === 'orthogonal' ? { routing: 'orthogonal' as const } : {}),
        ...(link.cardinality ? { cardinality: link.cardinality } : {}),
        ...(link.role ? { role: link.role } : {}),
        ...(link.relative === true ? { relative: true } : {}),
        ...(trace?.points?.length ? { points: trace.points } : {}),
      };
    });
  return { version: 1, mode: 'merise', nodes, edges };
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// Entité et association reliées par un lien du dessin, quel que soit son sens ; null pour
// un lien qui ne relie pas une entité et une association.
function linkEnds(
  edge: DiagramEdge,
  shapes: Map<string, DiagramNode['shape']>,
): { entity: string; association: string } | null {
  const [entity, association] =
    shapes.get(edge.source) === 'entity' ? [edge.source, edge.target] : [edge.target, edge.source];
  return shapes.get(entity) === 'entity' && shapes.get(association) === 'association'
    ? { entity, association }
    : null;
}

// Données que le dessin nomme : celles qui n'existent pas encore s'ajoutent « à
// qualifier », celles dont le nom a changé sont renommées, partout à la fois.
function dataOperations(model: DataModel, diagram: Diagram): DataModelOperation[] {
  const names = new Map(model.data.map((item) => [item.id, item.name]));
  const operations: DataModelOperation[] = [];
  for (const attribute of diagram.nodes.flatMap((node) => node.attributes ?? [])) {
    const name = attribute.name.trim();
    const known = names.get(attribute.id);
    // Un attribut encore sans nom n'entre pas au dictionnaire.
    if (name === '' || known === name) {
      continue;
    }
    operations.push(
      known === undefined
        ? { op: 'add_data', data: { id: attribute.id, name } }
        : { op: 'update_data', id: attribute.id, changes: { name } },
    );
    names.set(attribute.id, name);
  }
  return operations;
}

function named(attributes: DiagramAttribute[] | undefined): DiagramAttribute[] {
  return (attributes ?? []).filter((attribute) => attribute.name.trim() !== '');
}

// Entités et associations du dessin : les nouvelles s'ajoutent au modèle, celles dont le
// nom ou les attributs ont changé y sont mises à jour.
function elementOperations(model: DataModel, diagram: Diagram): DataModelOperation[] {
  const entities = new Map(model.entities.map((entity) => [entity.id, entity]));
  const associations = new Map(model.associations.map((entry) => [entry.id, entry]));
  const operations: DataModelOperation[] = [];
  for (const node of diagram.nodes) {
    const name = (node.text ?? '').trim() || 'Sans nom';
    if (node.shape === 'entity') {
      const attributes = named(node.attributes).map(({ id, identifier }) => ({
        data: id,
        ...(identifier === true ? { identifier: true } : {}),
      }));
      const current = entities.get(node.id);
      if (!current) {
        operations.push({ op: 'add_entity', entity: { id: node.id, name, attributes } });
      } else if (current.name !== name || !same(current.attributes, attributes)) {
        operations.push({ op: 'update_entity', id: node.id, changes: { name, attributes } });
      }
    } else if (node.shape === 'association') {
      const attributes = named(node.attributes).map(({ id }) => id);
      const current = associations.get(node.id);
      if (!current) {
        operations.push({ op: 'add_association', association: { id: node.id, name, attributes } });
      } else if (current.name !== name || !same(current.attributes, attributes)) {
        operations.push({ op: 'update_association', id: node.id, changes: { name, attributes } });
      }
    }
  }
  return operations;
}

// Liens du dessin. Un lien effacé alors que ses deux bouts sont encore dans la vue est
// retiré du modèle ; celui qui disparaît avec une forme ôtée de la vue y reste.
function linkOperations(model: DataModel, view: ModelView, diagram: Diagram): DataModelOperation[] {
  const shapes = new Map(diagram.nodes.map((node) => [node.id, node.shape]));
  const links = new Map(model.links.map((link) => [link.id, link]));
  const drawn = new Set(diagram.edges.map((edge) => edge.id));
  const operations: DataModelOperation[] = [];
  for (const edge of diagram.edges) {
    const ends = linkEnds(edge, shapes);
    if (!ends) {
      continue;
    }
    const link = {
      id: edge.id,
      ...ends,
      ...(edge.cardinality ? { cardinality: edge.cardinality } : {}),
      ...(edge.role ? { role: edge.role } : {}),
      ...(edge.relative === true ? { relative: true } : {}),
    };
    const current = links.get(edge.id);
    if (!current) {
      operations.push({ op: 'add_link', link });
    } else if (!same(current, link)) {
      operations.push({
        op: 'update_link',
        id: edge.id,
        changes: {
          entity: link.entity,
          association: link.association,
          cardinality: edge.cardinality ?? null,
          role: edge.role ?? null,
          relative: edge.relative === true ? true : null,
        },
      });
    }
  }
  const wasPlaced = new Set(view.nodes.map((node) => node.id));
  for (const link of model.links) {
    const shown = wasPlaced.has(link.entity) && wasPlaced.has(link.association);
    const stillPlaced = shapes.has(link.entity) && shapes.has(link.association);
    if (shown && stillPlaced && !drawn.has(link.id)) {
      operations.push({ op: 'remove_link', id: link.id });
    }
  }
  return operations;
}

// Place de chaque forme d'un dessin.
export function nodePlaces(nodes: DiagramNode[]): ViewNode[] {
  return nodes.map(({ id, x, y, width, height, color }) => ({
    id,
    x,
    y,
    width,
    height,
    ...(color ? { color } : {}),
  }));
}

// Tracé des liens d'un dessin qui ne sont pas droits.
export function linkTraces(edges: DiagramEdge[]): ViewLink[] {
  return edges
    .filter((edge) => edge.routing === 'orthogonal' || edge.points)
    .map(({ id, routing, points }) => ({
      id,
      ...(routing ? { routing } : {}),
      ...(points?.length ? { points } : {}),
    }));
}

// Ce que la vue garde du dessin : la place de chaque forme, et le tracé des liens coudés.
function viewOperation(view: ModelView, diagram: Diagram): DataModelOperation[] {
  const shapes = new Map(diagram.nodes.map((node) => [node.id, node.shape]));
  const nodes = nodePlaces(
    diagram.nodes.filter((node) => node.shape === 'entity' || node.shape === 'association'),
  );
  const links = linkTraces(diagram.edges.filter((edge) => linkEnds(edge, shapes)));
  return same(view.nodes, nodes) && same(view.links, links)
    ? []
    : [{ op: 'update_view', id: view.id, changes: { nodes, links } }];
}

// Opérations qui portent le modèle à l'état du dessin d'une de ses vues. Une forme ôtée
// du dessin ne quitte que la vue : elle reste dans le modèle.
export function viewOperations(
  model: DataModel,
  view: ModelView,
  diagram: Diagram,
): DataModelOperation[] {
  return [
    ...dataOperations(model, diagram),
    ...elementOperations(model, diagram),
    ...linkOperations(model, view, diagram),
    ...viewOperation(view, diagram),
  ];
}
