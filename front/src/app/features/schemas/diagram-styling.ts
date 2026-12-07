import { Cell, Graph } from '@maxgraph/core';
import { ArrowKind, DiagramColor, DiagramEdge, TextSize } from './diagram';
import { fitNote, graphMode } from './diagram-graph';
import {
  defaultEndArrow,
  edgeFields,
  edgeStyle,
  GROUP_SHAPE,
  nodeFields,
  nodeStyle,
} from './diagram-style';

// Style de la sélection dans l'éditeur de schémas : ce que la barre de styles montre, et ce
// qu'elle change. Tout passe par le format des schémas, traduit par diagram-style.

// Ce qui se règle : la couleur, le trait et le texte pour tout ; le reste pour les liens.
export interface StyleChange {
  color?: DiagramColor;
  strokeWidth?: 1 | 2 | 3;
  textSize?: TextSize;
  routing?: 'straight' | 'orthogonal';
  startArrow?: ArrowKind;
  endArrow?: ArrowKind;
  dashed?: boolean;
}

// Style du premier élément sélectionné, valeurs par défaut comprises ; link est absent
// quand la sélection ne contient aucun lien.
export interface SelectionStyle {
  color: DiagramColor;
  strokeWidth: 1 | 2 | 3;
  textSize: TextSize;
  link?: Required<Pick<DiagramEdge, 'routing' | 'startArrow' | 'endArrow' | 'dashed'>>;
}

function isGroup(cell: Cell): boolean {
  return cell.isVertex() && cell.getStyle().shape === GROUP_SHAPE;
}

// Formes et liens que vise un réglage : un groupe vaut pour tout ce qu'il porte.
function targets(cells: Cell[]): Cell[] {
  return cells.flatMap((cell) => (isGroup(cell) ? targets(cell.getChildren()) : [cell]));
}

// Pointe d'arrivée d'un lien qui n'en donne pas, selon le mode du schéma dessiné.
function defaultEnd(graph: Graph): ArrowKind {
  return defaultEndArrow(graphMode(graph));
}

function linkStyle(graph: Graph, edge: Cell): NonNullable<SelectionStyle['link']> {
  const fields = edgeFields(edge.getStyle(), defaultEnd(graph));
  return {
    routing: fields.routing ?? 'straight',
    startArrow: fields.startArrow ?? 'none',
    endArrow: fields.endArrow ?? defaultEnd(graph),
    dashed: fields.dashed ?? false,
  };
}

export function selectionStyle(graph: Graph): SelectionStyle | null {
  const cells = targets(graph.getSelectionCells());
  const first = cells.at(0);
  if (!first) {
    return null;
  }
  const fields = first.isEdge()
    ? edgeFields(first.getStyle(), defaultEnd(graph))
    : nodeFields(first.getStyle());
  const edge = cells.find((cell) => cell.isEdge());
  return {
    color: fields.color ?? 'neutral',
    strokeWidth: fields.strokeWidth ?? 1,
    textSize: fields.textSize ?? 'medium',
    ...(edge ? { link: linkStyle(graph, edge) } : {}),
  };
}

function restyleNode(graph: Graph, cell: Cell, change: StyleChange): void {
  const { color, strokeWidth, textSize } = change;
  const fields = {
    ...nodeFields(cell.getStyle()),
    ...(color ? { color } : {}),
    ...(strokeWidth ? { strokeWidth } : {}),
    ...(textSize ? { textSize } : {}),
  };
  graph.getDataModel().setStyle(cell, nodeStyle(fields));
  if (textSize) {
    // Une note suit la taille de son texte.
    fitNote(graph, cell);
  }
}

function restyleEdge(graph: Graph, cell: Cell, change: StyleChange): void {
  const model = graph.getDataModel();
  const end = defaultEnd(graph);
  model.setStyle(cell, edgeStyle({ ...edgeFields(cell.getStyle(), end), ...change }, end));
  const geometry = cell.getGeometry();
  // Un lien redevenu droit perd ses coudes : ses points de passage n'ont plus de sens.
  if (change.routing === 'straight' && geometry?.points?.length) {
    const straight = geometry.clone();
    straight.points = [];
    model.setGeometry(cell, straight);
  }
}

// Applique le réglage à la sélection, en une seule étape de l'historique.
export function applyStyle(graph: Graph, change: StyleChange): void {
  graph.batchUpdate(() => {
    for (const cell of targets(graph.getSelectionCells())) {
      if (cell.isEdge()) {
        restyleEdge(graph, cell, change);
      } else {
        restyleNode(graph, cell, change);
      }
    }
  });
}
