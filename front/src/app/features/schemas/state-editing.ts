import { Cell, Graph, Point } from '@maxgraph/core';
import { Diagram, DiagramEdge, DiagramNode, StateActivities } from './diagram';
import { cellText, fitState, graphMode, raiseLoopLabel } from './diagram-graph';
import {
  defaultEndArrow,
  edgeFields,
  edgeStyle,
  nodeFields,
  nodeStyle,
  STATE_SHAPE,
} from './diagram-style';
import { STATE_ACTIVITIES } from './state-geometry';

// Diagramme d'états-transitions : les activités internes de l'état sélectionné et les
// parties de la transition sélectionnée, que les panneaux montrent et changent, et les
// vérifications légères du diagramme. Tout passe par la cellule, comme le reste de
// l'éditeur.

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

// Boucle d'une transition réflexive, posée sur le dessus de son état, près du coin droit :
// sa hauteur, puis l'écart de chacun de ses deux montants au bord droit.
const LOOP_HEIGHT = 30;
const LOOP_SIDES = [60, 20];

// Ajoute à l'état sélectionné une transition qui en part et y revient : une boucle sur son
// dessus, sélectionnée pour qu'on dise aussitôt ce qui la déclenche.
export function addSelfTransition(graph: Graph): void {
  const cell = selectedState(graph);
  const geometry = cell?.getGeometry();
  if (!cell || !geometry) {
    return;
  }
  const right = geometry.x + geometry.width;
  graph.batchUpdate(() => {
    const edge = graph.insertEdge({
      parent: cell.getParent() ?? graph.getDefaultParent(),
      value: '',
      source: cell,
      target: cell,
      style: edgeStyle({}, defaultEndArrow('state')),
    });
    const loop = edge.getGeometry()?.clone();
    if (loop) {
      raiseLoopLabel(loop);
      loop.points = LOOP_SIDES.map((side) => new Point(right - side, geometry.y - LOOP_HEIGHT));
      graph.getDataModel().setGeometry(edge, loop);
    }
    graph.setSelectionCell(edge);
  });
}

type TransitionTexts = Required<Pick<DiagramEdge, 'event' | 'guard' | 'action'>>;

// Changement d'une ou de plusieurs parties de l'étiquette d'une transition.
export type TransitionChange = Partial<TransitionTexts>;

export interface TransitionSelection extends TransitionTexts {
  source: string;
  target: string;
}

const PSEUDO_STATES: Partial<Record<DiagramNode['shape'], string>> = {
  initial: 'l’état initial',
  final: 'l’état final',
  choice: 'un point de choix',
};

// Nom d'un bout de transition : celui de l'état, ou ce qu'est le pseudo-état.
function endName(cell: Cell | null): string {
  const name = cellText(cell).trim();
  const shape = cell ? nodeFields(cell.getStyle()).shape : undefined;
  return name !== '' ? `« ${name} »` : ((shape && PSEUDO_STATES[shape]) ?? 'une forme sans nom');
}

function selectedTransition(graph: Graph): Cell | null {
  const cells = graph.getSelectionCells();
  const cell = cells.length === 1 ? cells[0] : null;
  return graphMode(graph) === 'state' && cell?.isEdge() ? cell : null;
}

// Ce que le panneau montre : la seule transition sélectionnée.
export function transitionSelection(graph: Graph): TransitionSelection | null {
  const cell = selectedTransition(graph);
  if (!cell) {
    return null;
  }
  const fields = edgeFields(cell.getStyle(), defaultEndArrow('state'));
  return {
    source: endName(cell.getTerminal(true)),
    target: endName(cell.getTerminal(false)),
    event: fields.event ?? '',
    guard: fields.guard ?? '',
    action: fields.action ?? '',
  };
}

// Change l'événement, la garde ou l'action de la transition sélectionnée.
export function setTransition(graph: Graph, change: TransitionChange): void {
  const cell = selectedTransition(graph);
  if (!cell) {
    return;
  }
  const trimmed = Object.fromEntries(
    Object.entries(change).map(([key, text]) => [key, text.trim()]),
  );
  const end = defaultEndArrow('state');
  graph
    .getDataModel()
    .setStyle(cell, edgeStyle({ ...edgeFields(cell.getStyle(), end), ...trimmed }, end));
}

// Ce qui cloche dans les transitions : l'une arrive sur l'état initial ou part de l'état
// final, ou sort d'un point de choix sans dire à quelle condition.
function transitionAlerts(diagram: Diagram): string[] {
  const shapes = new Map(diagram.nodes.map((node) => [node.id, node.shape]));
  const some = (test: (edge: DiagramEdge) => boolean): boolean => diagram.edges.some(test);
  return [
    ...(some((edge) => shapes.get(edge.target) === 'initial')
      ? ['Une transition arrive sur l’état initial : il n’a que des départs.']
      : []),
    ...(some((edge) => shapes.get(edge.source) === 'final')
      ? ['Une transition part de l’état final : il n’a que des arrivées.']
      : []),
    ...(some((edge) => shapes.get(edge.source) === 'choice' && !edge.guard)
      ? ['Une transition sort d’un point de choix sans garde.']
      : []),
  ];
}

// Vérifications légères d'un diagramme d'états-transitions : état sans nom, état initial
// absent ou en double, transitions mal posées. Elles signalent, sans rien empêcher.
export function stateAlerts(diagram: Diagram): string[] {
  const states = diagram.nodes.filter((node) => node.shape === 'state');
  const initials = diagram.nodes.filter((node) => node.shape === 'initial').length;
  return [
    ...(states.some((node) => (node.text ?? '').trim() === '') ? ['Un état n’a pas de nom.'] : []),
    ...(states.length > 0 && initials === 0 ? ['Le diagramme n’a pas d’état initial.'] : []),
    ...(initials > 1 ? ['Le diagramme a plusieurs états initiaux.'] : []),
    ...transitionAlerts(diagram),
  ];
}
