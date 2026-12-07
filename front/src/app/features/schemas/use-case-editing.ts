import { Graph } from '@maxgraph/core';
import { Diagram, DiagramNode, EdgeRelation, UseCaseRelation } from './diagram';
import { cellText, graphMode } from './diagram-graph';
import { edgeFields, edgeStyle } from './diagram-style';

// Diagramme de cas d'utilisation : la nature du lien sélectionné, que le panneau montre et
// change, et les vérifications légères du diagramme. Tout passe par la cellule, comme le
// reste de l'éditeur.

// Natures proposées pour un lien ; null est l'association entre un acteur et un cas.
export const USE_CASE_LINKS: { relation: UseCaseRelation | null; label: string; hint: string }[] = [
  { relation: null, label: 'Association', hint: 'Un acteur participe à un cas : trait simple.' },
  {
    relation: 'include',
    label: 'Inclusion',
    hint: 'Le cas de départ comprend toujours le cas d’arrivée.',
  },
  {
    relation: 'extend',
    label: 'Extension',
    hint: 'Le cas de départ complète parfois le cas d’arrivée.',
  },
  {
    relation: 'generalization',
    label: 'Généralisation',
    hint: 'L’élément de départ est un cas particulier de l’élément d’arrivée.',
  },
];

export interface UseCaseSelection {
  relation: EdgeRelation | null;
  source: string;
  target: string;
}

// Ce que le panneau montre : le seul lien sélectionné d'un diagramme de cas d'utilisation.
export function useCaseSelection(graph: Graph): UseCaseSelection | null {
  const cells = graph.getSelectionCells();
  const cell = cells.length === 1 ? cells[0] : null;
  if (graphMode(graph) !== 'use-case' || !cell?.isEdge()) {
    return null;
  }
  return {
    relation: edgeFields(cell.getStyle(), 'none').relation ?? null,
    source: cellText(cell.getTerminal(true)),
    target: cellText(cell.getTerminal(false)),
  };
}

// Donne sa nature au lien sélectionné : son trait et ses pointes en découlent.
export function setRelation(graph: Graph, relation: UseCaseRelation | null): void {
  const cell = graph.getSelectionCell();
  if (!cell?.isEdge()) {
    return;
  }
  const fields = { ...edgeFields(cell.getStyle(), 'none'), relation: relation ?? undefined };
  graph.getDataModel().setStyle(cell, edgeStyle(fields, 'none'));
}

const NAMED: Partial<Record<DiagramNode['shape'], string>> = {
  actor: 'Un acteur',
  'use-case': 'Un cas d’utilisation',
  system: 'La frontière du système',
};

function quoted(node: DiagramNode): string {
  return `« ${(node.text ?? '').trim() || 'sans nom'} »`;
}

// Ce qui cloche dans un lien, ou null. Un lien vers une note ou un texte annote : il est
// libre.
function linkAlert(
  relation: EdgeRelation | undefined,
  source: DiagramNode,
  target: DiagramNode,
): string | null {
  const shapes = [source.shape, target.shape];
  if (shapes.some((shape) => shape === 'note' || shape === 'text')) {
    return null;
  }
  const between = `${quoted(source)} et ${quoted(target)}`;
  if (shapes.includes('system')) {
    return `Le lien entre ${between} s’accroche à la frontière du système : reliez les cas qu’elle contient.`;
  }
  const cases = shapes.filter((shape) => shape === 'use-case').length;
  if (relation === 'include' || relation === 'extend') {
    return cases === 2
      ? null
      : `Le lien entre ${between} est une inclusion ou une extension : il relie deux cas d’utilisation.`;
  }
  if (relation === 'generalization') {
    return cases === 1
      ? `Le lien entre ${between} est une généralisation : il relie deux acteurs ou deux cas.`
      : null;
  }
  if (cases === 1) {
    return null;
  }
  return cases === 2
    ? `Le lien entre les cas ${between} n’a pas de nature : inclusion, extension ou généralisation.`
    : `Le lien entre les acteurs ${between} n’a pas de nature : entre deux acteurs, c’est une généralisation.`;
}

// Vérifications légères d'un diagramme de cas d'utilisation : éléments sans nom, liens
// qui ne relient pas ce que leur nature demande. Elles signalent, sans rien empêcher.
export function useCaseAlerts(diagram: Diagram): string[] {
  const nodes = new Map(diagram.nodes.map((node) => [node.id, node]));
  const unnamed = diagram.nodes
    .filter((node) => NAMED[node.shape] !== undefined && (node.text ?? '').trim() === '')
    .map((node) => `${NAMED[node.shape]} n’a pas de nom.`);
  const links = diagram.edges.flatMap((edge) => {
    const source = nodes.get(edge.source);
    const target = nodes.get(edge.target);
    const alert = source && target ? linkAlert(edge.relation, source, target) : null;
    return alert === null ? [] : [alert];
  });
  return [...new Set([...unnamed, ...links])];
}
