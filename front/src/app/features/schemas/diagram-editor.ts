import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  ConnectionHandler,
  EdgeHandlerConfig,
  FitPlugin,
  getDefaultPlugins,
  Graph,
  HandleConfig,
  InternalEvent,
  RubberBandHandler,
  SelectionHandler,
  UndoManager,
  VertexHandlerConfig,
} from '@maxgraph/core';
import { Icon, IconName } from '../../core/ui/icon';
import { Diagram, NodeShape } from './diagram';
import { createGraph, drawDiagram, readDiagram } from './diagram-graph';
import { nodeStyle } from './diagram-style';

// Forme proposée par la palette : sa taille et son texte à la création.
interface PaletteShape {
  shape: NodeShape;
  label: string;
  icon: IconName;
  width: number;
  height: number;
  text: string;
}

const PALETTE: PaletteShape[] = [
  {
    shape: 'rectangle',
    label: 'Rectangle',
    icon: 'shape-rectangle',
    width: 120,
    height: 60,
    text: '',
  },
  {
    shape: 'rounded',
    label: 'Rectangle arrondi',
    icon: 'shape-rounded',
    width: 120,
    height: 60,
    text: '',
  },
  { shape: 'ellipse', label: 'Ellipse', icon: 'shape-ellipse', width: 120, height: 70, text: '' },
  { shape: 'diamond', label: 'Losange', icon: 'shape-diamond', width: 120, height: 80, text: '' },
  { shape: 'cylinder', label: 'Cylindre', icon: 'shape-cylinder', width: 80, height: 90, text: '' },
  { shape: 'note', label: 'Note', icon: 'shape-note', width: 140, height: 70, text: '' },
  {
    shape: 'text',
    label: 'Texte libre',
    icon: 'shape-text',
    width: 120,
    height: 30,
    text: 'Texte',
  },
  {
    shape: 'container',
    label: 'Conteneur',
    icon: 'shape-container',
    width: 260,
    height: 180,
    text: 'Zone',
  },
];

const ACCENT = 'var(--color-accent)';
const GRID = 10;
const ZOOM_STEP = 1.2;
const MIN_SCALE = 0.2;
const MAX_SCALE = 4;
// Décalage entre deux formes ajoutées à la suite, pour qu'elles ne se recouvrent pas.
const INSERT_SHIFT = 20;

// Éditeur de schémas, dans une fenêtre qui occupe presque tout l'écran. Il reçoit un schéma
// et rend, à sa fermeture, le schéma tel qu'il a été laissé.
@Component({
  selector: 'app-diagram-editor',
  imports: [Icon],
  templateUrl: './diagram-editor.html',
  styleUrl: './diagram-editor.css',
  host: {
    // La bibliothèque de dessin garde le curseur hors de la fenêtre : les raccourcis
    // s'écoutent sur tout le document.
    '(document:keydown)': 'onKey($event)',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiagramEditor {
  readonly diagram = input.required<Diagram>();
  // Ce qui nomme le schéma dans l'en-tête : sa légende.
  readonly heading = input('');

  // Émis à la fermeture, par « Terminer » ou par Échap.
  readonly closed = output<Diagram>();

  protected readonly palette = PALETTE;
  protected readonly canUndo = signal(false);
  protected readonly canRedo = signal(false);
  protected readonly zoomPercent = signal(100);
  // Outil « Lien » : tant qu'il est actif, glisser depuis une forme trace un lien au lieu
  // de la déplacer.
  protected readonly isLinking = signal(false);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly canvas = viewChild.required<ElementRef<HTMLElement>>('canvas');
  private readonly history = new UndoManager();
  private graph: Graph | null = null;
  private inserted = 0;

  constructor() {
    afterNextRender(() => {
      const dialog = this.dialog().nativeElement;
      // showModal manque à l'environnement de test : la fenêtre y est simplement ouverte.
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
      this.graph = this.open(this.canvas().nativeElement);
    });
    inject(DestroyRef).onDestroy(() => this.graph?.destroy());
  }

  private open(container: HTMLElement): Graph {
    // Poignées et cadres de sélection dans la couleur d'accent de l'application.
    VertexHandlerConfig.selectionColor = ACCENT;
    EdgeHandlerConfig.selectionColor = ACCENT;
    HandleConfig.strokeColor = ACCENT;
    HandleConfig.fillColor = 'var(--color-surface)';
    InternalEvent.disableContextMenu(container);
    const graph = createGraph(container, [...getDefaultPlugins(), RubberBandHandler]);
    this.setLinking(graph, false);
    // Cadre qui suit une forme pendant son déplacement : noir par défaut, invisible en sombre.
    const mover = graph.getPlugin<SelectionHandler>('SelectionHandler');
    if (mover) {
      mover.previewColor = ACCENT;
    }
    graph.setAllowDanglingEdges(false);
    graph.setDisconnectOnMove(false);
    // Une forme déposée sur un conteneur y entre.
    graph.setDropEnabled(true);
    graph.setPanning(true);
    graph.setGridSize(GRID);
    drawDiagram(graph, this.diagram());
    this.center(graph);
    this.watch(graph, container);
    return graph;
  }

  // Tient à jour l'historique, les boutons et le zoom affichés.
  private watch(graph: Graph, container: HTMLElement): void {
    const record = (_sender: unknown, event: { getProperty: (name: string) => unknown }): void => {
      this.history.undoableEditHappened(event.getProperty('edit') as never);
      this.refresh();
    };
    graph.getDataModel().addListener(InternalEvent.UNDO, record);
    graph.getView().addListener(InternalEvent.UNDO, record);
    const zoomed = (): void => this.zoomPercent.set(Math.round(graph.getView().getScale() * 100));
    graph.getView().addListener(InternalEvent.SCALE, zoomed);
    graph.getView().addListener(InternalEvent.SCALE_AND_TRANSLATE, zoomed);
    container.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
  }

  // Hors de l'outil « Lien », aucun lien ne se trace ; avec lui, toute la surface d'une
  // forme est un point de départ.
  private setLinking(graph: Graph, active: boolean): void {
    const handler = graph.getPlugin<ConnectionHandler>('ConnectionHandler');
    if (handler) {
      handler.setEnabled(active);
      handler.marker.hotspotEnabled = false;
      handler.marker.validColor = ACCENT;
    }
    // Un lien manqué ne doit pas déplacer la forme de départ.
    graph.setCellsMovable(!active);
    this.isLinking.set(active);
  }

  // Passe à l'outil « Lien » (true) ou revient à l'outil « Sélection ».
  protected useTool(linking: boolean): void {
    if (this.graph) {
      this.setLinking(this.graph, linking);
    }
  }

  private refresh(): void {
    this.canUndo.set(this.history.canUndo());
    this.canRedo.set(this.history.canRedo());
  }

  // Montre tout le schéma, sans jamais l'agrandir au-delà de sa taille réelle.
  private center(graph: Graph): void {
    const fit = graph.getPlugin<FitPlugin>('fit');
    if (fit && graph.getDefaultParent().getChildren().length > 0) {
      fit.maxFitScale = 1;
      fit.fitCenter({ margin: 40 });
    }
  }

  // Molette : déplace la zone de dessin ; avec Ctrl ou Cmd (ou un pincement), zoome.
  private onWheel(event: WheelEvent): void {
    const graph = this.graph;
    if (!graph) {
      return;
    }
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) {
      this.zoom(event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP);
      return;
    }
    const view = graph.getView();
    const translate = view.getTranslate();
    view.setTranslate(
      translate.x - event.deltaX / view.getScale(),
      translate.y - event.deltaY / view.getScale(),
    );
  }

  protected add(entry: PaletteShape): void {
    const graph = this.graph;
    if (!graph) {
      return;
    }
    const view = graph.getView();
    const container = this.canvas().nativeElement;
    const shift = (this.inserted++ % 8) * INSERT_SHIFT;
    // Milieu de la zone visible, dans le repère du schéma.
    const x = container.clientWidth / 2 / view.getScale() - view.getTranslate().x;
    const y = container.clientHeight / 2 / view.getScale() - view.getTranslate().y;
    const cell = graph.insertVertex({
      parent: graph.getDefaultParent(),
      value: entry.text,
      position: [graph.snap(x - entry.width / 2 + shift), graph.snap(y - entry.height / 2 + shift)],
      size: [entry.width, entry.height],
      style: nodeStyle({ shape: entry.shape }),
    });
    graph.setSelectionCell(cell);
    container.focus();
  }

  protected undo(): void {
    this.history.undo();
    this.refresh();
  }

  protected redo(): void {
    this.history.redo();
    this.refresh();
  }

  protected zoom(factor: number): void {
    const graph = this.graph;
    if (graph) {
      const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, graph.getView().getScale() * factor));
      graph.zoomTo(scale, true);
    }
  }

  protected zoomIn(): void {
    this.zoom(ZOOM_STEP);
  }

  protected zoomOut(): void {
    this.zoom(1 / ZOOM_STEP);
  }

  protected fit(): void {
    if (this.graph) {
      this.center(this.graph);
    }
  }

  // Raccourcis de la fenêtre ; pendant la saisie d'un texte, les touches vont au texte.
  protected onKey(event: KeyboardEvent): void {
    const graph = this.graph;
    if (!graph || graph.isEditing()) {
      return;
    }
    const command = event.ctrlKey || event.metaKey;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      graph.removeCells();
    } else if (command && event.key.toLowerCase() === 'z') {
      if (event.shiftKey) {
        this.redo();
      } else {
        this.undo();
      }
    } else if (command && event.key.toLowerCase() === 'y') {
      this.redo();
    } else {
      return;
    }
    event.preventDefault();
  }

  // Ferme la fenêtre en gardant le texte en cours de saisie. event : fermeture par Échap.
  protected finish(event?: Event): void {
    event?.preventDefault();
    const graph = this.graph;
    if (graph && event && this.isLinking()) {
      // Échap quitte d'abord l'outil « Lien » ; la fenêtre reste ouverte.
      this.setLinking(graph, false);
    } else if (graph) {
      graph.stopEditing(false);
      this.closed.emit(readDiagram(graph));
    }
  }
}
