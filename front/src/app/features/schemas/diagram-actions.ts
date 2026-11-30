import { Cell, Clipboard, Geometry, Graph } from '@maxgraph/core';
import { GROUP_SHAPE, nodeStyle } from './diagram-style';

// Actions de l'éditeur de schémas sur la sélection. Chacune passe par le graphe : elle
// s'annule et se rétablit comme un geste fait à la souris.

export type DiagramAction =
  | 'cut'
  | 'copy'
  | 'paste'
  | 'duplicate'
  | 'group'
  | 'ungroup'
  | 'front'
  | 'back'
  | 'align-left'
  | 'align-center'
  | 'align-right'
  | 'align-top'
  | 'align-middle'
  | 'align-bottom'
  | 'distribute-horizontal'
  | 'distribute-vertical'
  | 'delete';

// Ce que la sélection permet : le menu grise le reste.
export interface SelectionState {
  count: number;
  // Formes sélectionnées, liens exclus : on aligne, répartit et groupe des formes.
  shapes: number;
  hasGroup: boolean;
  canPaste: boolean;
}

// Décalage d'une copie par rapport à son original.
const COPY_SHIFT = 20;

const ALIGNMENTS = {
  'align-left': 'left',
  'align-center': 'center',
  'align-right': 'right',
  'align-top': 'top',
  'align-middle': 'middle',
  'align-bottom': 'bottom',
} as const;

function isGroup(cell: Cell): boolean {
  return cell.getStyle().shape === GROUP_SHAPE;
}

function shapes(graph: Graph): Cell[] {
  return graph.getSelectionCells().filter((cell) => cell.isVertex());
}

export function selectionState(graph: Graph): SelectionState {
  const cells = graph.getSelectionCells();
  return {
    count: cells.length,
    shapes: shapes(graph).length,
    hasGroup: cells.some(isGroup),
    canPaste: !Clipboard.isEmpty(),
  };
}

export function isAvailable(action: DiagramAction, state: SelectionState): boolean {
  switch (action) {
    case 'paste':
      return state.canPaste;
    case 'ungroup':
      return state.hasGroup;
    case 'group':
      return state.shapes >= 2;
    case 'distribute-horizontal':
    case 'distribute-vertical':
      return state.shapes >= 3;
    case 'cut':
    case 'copy':
    case 'duplicate':
    case 'front':
    case 'back':
    case 'delete':
      return state.count >= 1;
    default:
      return state.shapes >= 2;
  }
}

function group(graph: Graph): void {
  const holder = new Cell('', new Geometry(), nodeStyle({ shape: 'group' }));
  holder.setVertex(true);
  // On ne tire pas de lien depuis un groupe : il ne dessine rien.
  holder.setConnectable(false);
  graph.setSelectionCell(graph.groupCells(holder, 0, shapes(graph)));
}

// Espace les formes à intervalles égaux, entre la première et la dernière.
function distribute(graph: Graph, horizontal: boolean): void {
  const start = (cell: Cell): number =>
    graph.getView().getState(cell)?.[horizontal ? 'x' : 'y'] ?? 0;
  const size = (cell: Cell): number =>
    graph.getView().getState(cell)?.[horizontal ? 'width' : 'height'] ?? 0;
  const cells = shapes(graph).sort((a, b) => start(a) - start(b));
  const last = cells[cells.length - 1];
  const span = start(last) + size(last) - start(cells[0]);
  const occupied = cells.reduce((total, cell) => total + size(cell), 0);
  const gap = (span - occupied) / (cells.length - 1);
  const scale = graph.getView().getScale();
  graph.batchUpdate(() => {
    let position = start(cells[0]);
    for (const cell of cells) {
      const shift = (position - start(cell)) / scale;
      graph.moveCells([cell], horizontal ? shift : 0, horizontal ? 0 : shift);
      position += size(cell) + gap;
    }
  });
}

export function runAction(graph: Graph, action: DiagramAction): void {
  if (!isAvailable(action, selectionState(graph))) {
    return;
  }
  switch (action) {
    case 'cut':
      // Copie puis suppression : le « couper » de la bibliothèque laisse l'original en place.
      Clipboard.copy(graph);
      graph.removeCells();
      break;
    case 'copy':
      Clipboard.copy(graph);
      break;
    case 'paste':
      graph.setSelectionCells(Clipboard.paste(graph) ?? []);
      break;
    case 'duplicate':
      graph.setSelectionCells(
        graph.moveCells(graph.getSelectionCells(), COPY_SHIFT, COPY_SHIFT, true),
      );
      break;
    case 'group':
      group(graph);
      break;
    case 'ungroup':
      graph.setSelectionCells(graph.ungroupCells(graph.getSelectionCells().filter(isGroup)));
      break;
    case 'front':
    case 'back':
      graph.orderCells(action === 'back');
      break;
    case 'distribute-horizontal':
    case 'distribute-vertical':
      distribute(graph, action === 'distribute-horizontal');
      break;
    case 'delete':
      graph.removeCells();
      break;
    default:
      graph.alignCells(ALIGNMENTS[action], shapes(graph));
  }
}

// Déplace la sélection d'un pas, aux flèches du clavier.
export function nudge(graph: Graph, dx: number, dy: number): void {
  if (!graph.isSelectionEmpty()) {
    graph.moveCells(graph.getSelectionCells(), dx, dy);
  }
}
