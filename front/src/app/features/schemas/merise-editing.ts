import { Cell, Graph } from '@maxgraph/core';
import { Cardinality, DiagramAttribute } from './diagram';
import { CARDINALITY_PLACE, cellText, fitAssociation, reservedIds } from './diagram-graph';
import {
  ASSOCIATION_SHAPE,
  CONSTRAINT_SHAPE,
  edgeFields,
  edgeStyle,
  ENTITY_SHAPE,
  nodeFields,
  nodeStyle,
} from './diagram-style';
import { entitySize } from './merise-geometry';

// Ce que le panneau de propriétés d'un MCD montre et change : les attributs d'une entité ou
// d'une association, la cardinalité, le rôle et l'identification relative d'un lien, le
// sigle d'une contrainte. Tout passe par la cellule, comme le reste de l'éditeur.

// Sigles des contraintes entre associations, avec ce qu'ils disent.
export const CONSTRAINT_SIGLES = [
  { sigle: 'X', meaning: 'Exclusion' },
  { sigle: 'T', meaning: 'Totalité' },
  { sigle: 'XT', meaning: 'Partition (exclusion et totalité)' },
  { sigle: 'I', meaning: 'Inclusion' },
  { sigle: 'S', meaning: 'Simultanéité' },
  { sigle: '=', meaning: 'Égalité' },
] as const;

export type MeriseSelection =
  | { kind: 'entity' | 'association'; name: string; attributes: DiagramAttribute[] }
  | { kind: 'constraint'; sigle: string }
  | {
      kind: 'link';
      cardinality: Cardinality | null;
      role: string;
      relative: boolean;
      // Entité et association reliées, pour dire de quoi la cardinalité parle.
      entity: string;
      association: string;
    };

export interface LinkChange {
  // null retire la cardinalité.
  cardinality?: Cardinality | null;
  role?: string;
  relative?: boolean;
}

function shapeOf(cell: Cell | null): string {
  return cell?.isVertex() ? String(cell.getStyle().shape) : '';
}

// Les deux bouts d'un lien entre une entité et une association ; null pour tout autre lien.
function meriseEnds(edge: Cell): { entity: Cell; association: Cell } | null {
  const ends = [edge.getTerminal(true), edge.getTerminal(false)];
  const entity = ends.find((end) => shapeOf(end) === ENTITY_SHAPE);
  const association = ends.find((end) => shapeOf(end) === ASSOCIATION_SHAPE);
  return entity && association ? { entity, association } : null;
}

// Ce que le panneau montre : la seule cellule sélectionnée, si c'est une entité, une
// association ou un lien entre les deux.
export function meriseSelection(graph: Graph): MeriseSelection | null {
  const cells = graph.getSelectionCells();
  const cell = cells.length === 1 ? cells[0] : null;
  if (!cell) {
    return null;
  }
  if (cell.isEdge()) {
    const ends = meriseEnds(cell);
    const fields = edgeFields(cell.getStyle(), 'none');
    return ends
      ? {
          kind: 'link',
          cardinality: fields.cardinality ?? null,
          role: fields.role ?? '',
          relative: fields.relative === true,
          entity: cellText(ends.entity),
          association: cellText(ends.association),
        }
      : null;
  }
  const shape = shapeOf(cell);
  if (shape === CONSTRAINT_SHAPE) {
    return { kind: 'constraint', sigle: cellText(cell) };
  }
  if (shape !== ENTITY_SHAPE && shape !== ASSOCIATION_SHAPE) {
    return null;
  }
  return {
    kind: shape === ENTITY_SHAPE ? 'entity' : 'association',
    name: cellText(cell),
    attributes: nodeFields(cell.getStyle()).attributes ?? [],
  };
}

function everyCell(parent: Cell): Cell[] {
  return parent.getChildren().flatMap((cell) => [cell, ...everyCell(cell)]);
}

// Identifiant libre pour un nouvel attribut : unique parmi les formes, les liens et les
// attributs du schéma.
export function freshAttributeId(graph: Graph): string {
  const cells = everyCell(graph.getDefaultParent());
  const taken = new Set<string>(reservedIds(graph));
  for (const cell of cells) {
    taken.add(cell.getId() ?? '');
    for (const attribute of nodeFields(cell.getStyle()).attributes ?? []) {
      taken.add(attribute.id);
    }
  }
  let next = 1;
  while (taken.has(`attr-${next}`)) {
    next += 1;
  }
  return `attr-${next}`;
}

// Une entité prend la hauteur de ses attributs et s'élargit pour eux, sans se déplacer ;
// une association s'ajuste autour de son centre.
function fit(graph: Graph, cell: Cell): void {
  if (shapeOf(cell) === ASSOCIATION_SHAPE) {
    fitAssociation(graph, cell);
    return;
  }
  const geometry = cell.getGeometry();
  if (!geometry) {
    return;
  }
  const { attributes, textSize } = nodeFields(cell.getStyle());
  const size = entitySize(cellText(cell), attributes, textSize);
  const fitted = geometry.clone();
  fitted.width = Math.max(geometry.width, size.width);
  fitted.height = size.height;
  graph.getDataModel().setGeometry(cell, fitted);
}

// Donne son sigle à la contrainte sélectionnée.
export function setConstraint(graph: Graph, sigle: string): void {
  const cell = graph.getSelectionCell();
  if (cell && shapeOf(cell) === CONSTRAINT_SHAPE) {
    graph.getDataModel().setValue(cell, sigle);
  }
}

// Remplace les attributs de la forme sélectionnée, en une seule étape de l'historique.
export function setAttributes(graph: Graph, attributes: DiagramAttribute[]): void {
  const cell = graph.getSelectionCell();
  const shape = cell ? shapeOf(cell) : '';
  if (!cell || (shape !== ENTITY_SHAPE && shape !== ASSOCIATION_SHAPE)) {
    return;
  }
  const isEntity = shapeOf(cell) === ENTITY_SHAPE;
  // Seul l'attribut d'une entité peut faire partie d'un identifiant.
  const kept = attributes.map(({ id, name, identifier }) => ({
    id,
    name,
    ...(isEntity && identifier === true ? { identifier: true } : {}),
  }));
  graph.batchUpdate(() => {
    const fields = { ...nodeFields(cell.getStyle()), attributes: kept };
    graph.getDataModel().setStyle(cell, nodeStyle(fields));
    fit(graph, cell);
  });
}

// Change la cardinalité, le rôle ou l'identification relative du lien sélectionné. Une
// identification relative impose la cardinalité 1,1 ; une autre cardinalité la retire.
export function setLink(graph: Graph, change: LinkChange): void {
  const cell = graph.getSelectionCell();
  const ends = cell?.isEdge() ? meriseEnds(cell) : null;
  if (!cell || !ends) {
    return;
  }
  const fields = { ...edgeFields(cell.getStyle(), 'none') };
  if (change.cardinality !== undefined) {
    fields.cardinality = change.cardinality ?? undefined;
    fields.relative = fields.relative === true && change.cardinality === '1,1';
  }
  if (change.role !== undefined) {
    fields.role = change.role.trim();
  }
  if (change.relative !== undefined) {
    fields.relative = change.relative;
    fields.cardinality = change.relative ? '1,1' : fields.cardinality;
  }
  graph.batchUpdate(() => {
    const model = graph.getDataModel();
    model.setStyle(cell, edgeStyle(fields, 'none'));
    const geometry = cell.getGeometry();
    if (geometry) {
      // La cardinalité s'écrit près de l'entité, de quelque côté que le lien ait été tracé.
      const placed = geometry.clone();
      const fromEntity = cell.getTerminal(true) === ends.entity;
      placed.x = fields.cardinality ? (fromEntity ? -CARDINALITY_PLACE : CARDINALITY_PLACE) : 0;
      model.setGeometry(cell, placed);
    }
  });
}
