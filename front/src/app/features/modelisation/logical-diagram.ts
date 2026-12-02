import { Diagram, DiagramEdge, DiagramNode, DiagramPoint } from '../schemas/diagram';
import { entitySize } from '../schemas/merise-geometry';
import { DataItem, describeType, isQualified, LogicalLayout } from './data-model';
import { LogicalModel, LogicalTable } from './logical-model';
import { linkTraces, nodePlaces } from './model-view';

// Diagramme relationnel du MLD, pour l'éditeur de schémas verrouillé. Une table s'y dessine
// comme une entité : son nom, puis ses colonnes, la clé primaire soulignée et une clé
// étrangère précédée de #. Une clé étrangère est une flèche vers la table désignée. Seule
// la disposition s'enregistre : la place des tables et le tracé des flèches.

const MARGIN = 40;
const GAP = 60;
// Tables rangées par ligne quand elles n'ont pas encore de place.
const PER_ROW = 3;
// Boucle d'une clé étrangère réflexive : son écart à la table, et son retrait des coins.
const LOOP_REACH = 30;
const LOOP_INSET = 20;

// Colonne telle qu'elle se lit dans une table : « #numéro client : Entier ».
function columnText(
  table: LogicalTable,
  column: LogicalTable['columns'][number],
  data: Map<string, DataItem>,
): string {
  const foreign = table.foreignKeys.some((key) => key.columns.includes(column.id));
  const item = data.get(column.data);
  const type = item && isQualified(item) ? ` : ${describeType(item)}` : '';
  return `${foreign ? '#' : ''}${column.name}${type}`;
}

function tableNode(table: LogicalTable, data: Map<string, DataItem>): Omit<DiagramNode, 'x' | 'y'> {
  const attributes = table.columns.map((column) => ({
    id: column.id,
    name: columnText(table, column, data),
    ...(column.primary ? { identifier: true } : {}),
  }));
  return {
    id: table.id,
    shape: 'entity',
    text: table.name,
    // La taille suit toujours le contenu : les colonnes changent avec le MCD.
    ...entitySize(table.name, attributes),
    ...(attributes.length > 0 ? { attributes } : {}),
  };
}

// Les tables sans place se rangent en lignes, sous celles qui en ont une.
function placeAll(
  shapes: Omit<DiagramNode, 'x' | 'y'>[],
  layout: LogicalLayout | undefined,
): DiagramNode[] {
  const places = new Map(layout?.nodes.map((node) => [node.id, node]));
  const placed = shapes.flatMap((shape) => {
    const place = places.get(shape.id);
    return place
      ? [{ ...shape, x: place.x, y: place.y, ...(place.color ? { color: place.color } : {}) }]
      : [];
  });
  const loose = shapes.filter((shape) => !places.has(shape.id));
  let top = Math.max(MARGIN - GAP, ...placed.map((node) => node.y + node.height)) + GAP;
  const nodes: DiagramNode[] = [...placed];
  for (let start = 0; start < loose.length; start += PER_ROW) {
    const row = loose.slice(start, start + PER_ROW);
    let left = MARGIN;
    for (const shape of row) {
      nodes.push({ ...shape, x: left, y: top });
      left += shape.width + GAP;
    }
    top += Math.max(...row.map((shape) => shape.height)) + GAP;
  }
  // L'ordre du MLD est gardé : c'est celui de l'empilement.
  const order = new Map(shapes.map((shape, index) => [shape.id, index]));
  return nodes.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

// Une clé étrangère vers sa propre table fait une boucle sur le côté droit de la table.
// Son tracé suit la table : il n'est jamais enregistré.
function loopPoints(node: DiagramNode): DiagramPoint[] {
  const x = node.x + node.width + LOOP_REACH;
  return [
    { x, y: node.y + LOOP_INSET },
    { x, y: node.y + node.height - LOOP_INSET },
  ];
}

export function logicalDiagram(
  model: LogicalModel,
  layout: LogicalLayout | undefined,
  items: DataItem[],
): Diagram {
  const data = new Map(items.map((item) => [item.id, item]));
  const traces = new Map(layout?.links.map((link) => [link.id, link]));
  const nodes = placeAll(
    model.tables.map((table) => tableNode(table, data)),
    layout,
  );
  const placed = new Map(nodes.map((node) => [node.id, node]));
  const edges: DiagramEdge[] = model.tables.flatMap((table) =>
    table.foreignKeys.map((key) => {
      const trace = traces.get(key.id);
      const self = key.table === table.id ? placed.get(table.id) : undefined;
      if (self) {
        return {
          id: key.id,
          source: table.id,
          target: table.id,
          endArrow: 'arrow' as const,
          points: loopPoints(self),
        };
      }
      return {
        id: key.id,
        source: table.id,
        target: key.table,
        endArrow: 'arrow' as const,
        ...(trace?.routing === 'orthogonal' ? { routing: 'orthogonal' as const } : {}),
        ...(trace?.points?.length ? { points: trace.points } : {}),
      };
    }),
  );
  return {
    version: 1,
    mode: 'merise',
    nodes,
    edges,
  };
}

// Ce que le modèle garde du diagramme : la place des tables et le tracé des flèches.
export function logicalLayout(diagram: Diagram): LogicalLayout {
  return {
    nodes: nodePlaces(diagram.nodes),
    links: linkTraces(diagram.edges.filter((edge) => edge.source !== edge.target)),
  };
}
