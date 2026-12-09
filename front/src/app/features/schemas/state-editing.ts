import { Cell, Graph } from '@maxgraph/core';
import { Diagram, StateActivities } from './diagram';
import { cellText, fitState } from './diagram-graph';
import { nodeFields, nodeStyle, STATE_SHAPE } from './diagram-style';
import { STATE_ACTIVITIES } from './state-geometry';

// Diagramme d'états-transitions : les activités internes de l'état sélectionné, que le
// panneau montre et change, et les vérifications légères du diagramme. Tout passe par la
// cellule, comme le reste de l'éditeur.

export interface StateSelection {
  name: string;
  activities: StateActivities;
}

function selectedState(graph: Graph): Cell | null {
  const cells = graph.getSelectionCells();
  const cell = cells.length === 1 ? cells[0] : null;
  return cell?.isVertex() && cell.getStyle().shape === STATE_SHAPE ? cell : null;
}

// Ce que le panneau montre : le seul état sélectionné.
export function stateSelection(graph: Graph): StateSelection | null {
  const cell = selectedState(graph);
  return cell
    ? { name: cellText(cell), activities: nodeFields(cell.getStyle()).activities ?? {} }
    : null;
}

// Ne garde que les activités qui disent quelque chose.
function tidy(activities: StateActivities): StateActivities | undefined {
  const kept = STATE_ACTIVITIES.flatMap((kind) => {
    const text = activities[kind]?.trim();
    return text ? [[kind, text] as const] : [];
  });
  return kept.length > 0 ? Object.fromEntries(kept) : undefined;
}

// Change les activités de l'état sélectionné, en une seule étape de l'historique : l'état
// s'agrandit pour les montrer.
export function setActivities(graph: Graph, activities: StateActivities): void {
  const cell = selectedState(graph);
  if (!cell) {
    return;
  }
  graph.batchUpdate(() => {
    graph
      .getDataModel()
      .setStyle(cell, nodeStyle({ ...nodeFields(cell.getStyle()), activities: tidy(activities) }));
    fitState(graph, cell);
  });
}

// Vérifications légères d'un diagramme d'états-transitions : état sans nom, état initial
// absent ou en double. Elles signalent, sans rien empêcher.
export function stateAlerts(diagram: Diagram): string[] {
  const states = diagram.nodes.filter((node) => node.shape === 'state');
  const initials = diagram.nodes.filter((node) => node.shape === 'initial').length;
  return [
    ...(states.some((node) => (node.text ?? '').trim() === '') ? ['Un état n’a pas de nom.'] : []),
    ...(states.length > 0 && initials === 0 ? ['Le diagramme n’a pas d’état initial.'] : []),
    ...(initials > 1 ? ['Le diagramme a plusieurs états initiaux.'] : []),
  ];
}
