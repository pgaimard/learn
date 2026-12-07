import {
  Diagram,
  DiagramDraft,
  DiagramEdge,
  DiagramNodeDraft,
} from './diagram.js';
import { layoutDiagram } from './layout-diagram.js';
import { validateDiagramDraft } from './validate-diagram.js';

// Retouches d'un schéma par l'IA, sans le réécrire en entier : ajouter, changer ou retirer
// une forme ou un lien. Tout le lot s'applique, ou rien.

// null retire une propriété facultative : il détache une forme de son conteneur, rend
// une classe abstraite concrète, ou fait d'une composition une simple association.
type Changes<T> = { [K in keyof Omit<T, 'id'>]?: T[K] | null };
type NodeChanges = Changes<DiagramNodeDraft>;
type EdgeChanges = Changes<DiagramEdge>;

export type DiagramOperation =
  | { op: 'add_node'; node: Omit<DiagramNodeDraft, 'id'> & { id?: string } }
  | { op: 'update_node'; id: string; changes: NodeChanges }
  | { op: 'remove_node'; id: string }
  | { op: 'add_edge'; edge: Omit<DiagramEdge, 'id'> & { id?: string } }
  | { op: 'update_edge'; id: string; changes: EdgeChanges }
  | { op: 'remove_edge'; id: string };

export class DiagramEditError extends Error {}

// Identifiant libre pour une forme ou un lien ajouté sans en donner.
function freshId(draft: DiagramDraft, prefix: string): string {
  const taken = new Set(
    [...draft.nodes, ...draft.edges].map((item) => item.id),
  );
  let number = 1;
  while (taken.has(`${prefix}-${number}`)) {
    number += 1;
  }
  return `${prefix}-${number}`;
}

function indexOf(items: { id: string }[], id: string, kind: string): number {
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) {
    throw new DiagramEditError(
      `Il n’y a pas de ${kind} « ${id} » dans le schéma.`,
    );
  }
  return index;
}

function changed<T extends object>(item: T, changes: Changes<T>): T {
  const kept = Object.entries({ ...item, ...changes }).filter(
    ([, value]) => value !== null,
  );
  return Object.fromEntries(kept) as T;
}

// Une forme retirée emporte celles qu'elle porte, et les liens de toutes ces formes.
function removeNode(draft: DiagramDraft, id: string): void {
  indexOf(draft.nodes, id, 'forme');
  const removed = new Set([id]);
  let grown = true;
  while (grown) {
    grown = false;
    for (const node of draft.nodes) {
      if (node.parent && removed.has(node.parent) && !removed.has(node.id)) {
        removed.add(node.id);
        grown = true;
      }
    }
  }
  draft.nodes = draft.nodes.filter((node) => !removed.has(node.id));
  draft.edges = draft.edges.filter(
    (edge) => !removed.has(edge.source) && !removed.has(edge.target),
  );
}

function apply(draft: DiagramDraft, operation: DiagramOperation): void {
  switch (operation.op) {
    case 'add_node':
      draft.nodes.push({
        ...operation.node,
        id: operation.node.id ?? freshId(draft, 'node'),
      });
      break;
    case 'update_node': {
      const index = indexOf(draft.nodes, operation.id, 'forme');
      draft.nodes[index] = changed(draft.nodes[index], operation.changes);
      break;
    }
    case 'remove_node':
      removeNode(draft, operation.id);
      break;
    case 'add_edge':
      draft.edges.push({
        ...operation.edge,
        id: operation.edge.id ?? freshId(draft, 'edge'),
      });
      break;
    case 'update_edge': {
      const index = indexOf(draft.edges, operation.id, 'lien');
      draft.edges[index] = changed(draft.edges[index], operation.changes);
      break;
    }
    case 'remove_edge':
      draft.edges.splice(indexOf(draft.edges, operation.id, 'lien'), 1);
      break;
  }
}

// Applique les opérations dans l'ordre et rend le schéma complet. Une forme ajoutée sans
// position est posée sous le dessin, sans déplacer les autres.
export function editDiagram(
  diagram: Diagram,
  operations: DiagramOperation[],
): Diagram {
  const draft: DiagramDraft = {
    ...diagram,
    nodes: [...diagram.nodes],
    edges: [...diagram.edges],
  };
  for (const [index, operation] of operations.entries()) {
    try {
      apply(draft, operation);
    } catch (error) {
      if (error instanceof DiagramEditError) {
        throw new DiagramEditError(`Opération ${index + 1} : ${error.message}`);
      }
      throw error;
    }
  }
  const errors = validateDiagramDraft(draft);
  if (errors.length > 0) {
    throw new DiagramEditError(errors.join(' '));
  }
  return layoutDiagram(draft);
}
