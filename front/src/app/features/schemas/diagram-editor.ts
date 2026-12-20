import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  Cell,
  ConnectionHandler,
  EdgeHandlerConfig,
  FitPlugin,
  getDefaultPlugins,
  Graph,
  HandleConfig,
  InternalEvent,
  PopupMenuHandler,
  RubberBandHandler,
  SelectionHandler,
  UndoManager,
  VertexHandlerConfig,
} from '@maxgraph/core';
import { Icon } from '../../core/ui/icon';
import { lockPageScroll } from '../../core/ui/page-scroll-lock';
import {
  classAlerts,
  classSelection,
  ClassSelection,
  freshMemberId,
  setClassKind,
  setMembers,
  typeSuggestions,
} from './class-editing';
import {
  classLinkAlerts,
  ClassLinkChange,
  classLinkSelection,
  ClassLinkSelection,
  setClassLink,
  setClassRelation,
} from './class-link-editing';
import { ClassLinkPanel } from './class-link-panel';
import { ClassPanel, MembersChange } from './class-panel';
import {
  addSelfTransition,
  setActivities,
  setTransition,
  stateAlerts,
  stateSelection,
  StateSelection,
  TransitionChange,
  transitionSelection,
  TransitionSelection,
} from './state-editing';
import { ActivitiesChange, StatePanel } from './state-panel';
import { TransitionPanel } from './transition-panel';
import {
  ClassKind,
  ClassMember,
  ClassRelation,
  Diagram,
  DiagramAttribute,
  DiagramMode,
  UseCaseRelation,
} from './diagram';
import { DiagramAction, nudge, runAction, selectionState, SelectionState } from './diagram-actions';
import { createGraph, drawDiagram, readDiagram, reserveIds, setGraphMode } from './diagram-graph';
import { exportDiagram, ExportFormat } from './diagram-export';
import { DiagramMenu } from './diagram-menu';
import { DIAGRAM_MODES, PaletteShape } from './diagram-modes';
import { nodeStyle } from './diagram-style';
import { DiagramStyleBar } from './diagram-style-bar';
import { applyStyle, selectionStyle, SelectionStyle, StyleChange } from './diagram-styling';
import {
  freshAttributeId,
  LinkChange,
  meriseSelection,
  MeriseSelection,
  setAttributes,
  setConstraint,
  setLink,
} from './merise-editing';
import { MerisePanel } from './merise-panel';
import { setRelation, useCaseAlerts, useCaseSelection, UseCaseSelection } from './use-case-editing';
import { UseCasePanel } from './use-case-panel';

// Raccourcis avec Ctrl ou Cmd, puis touches seules.
const COMMAND_KEYS: Partial<Record<string, DiagramAction>> = {
  x: 'cut',
  c: 'copy',
  v: 'paste',
  d: 'duplicate',
  g: 'group',
  'shift+g': 'ungroup',
};
const PLAIN_KEYS: Partial<Record<string, DiagramAction>> = {
  delete: 'delete',
  backspace: 'delete',
};
// Sens du déplacement de la sélection pour chaque flèche.
const ARROW_STEPS: Partial<Record<string, [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

// Ce qu'un clic sur la cellule sélectionne : la forme elle-même, ou le groupe le plus large
// qui la porte, comme le fait le clic gauche.
function selectable(graph: Graph, cell: Cell): Cell {
  let target = cell;
  for (let parent = cell.getParent(); parent?.isVertex(); parent = parent.getParent()) {
    if (!graph.isSwimlane(parent)) {
      target = parent;
    }
  }
  return target;
}

// La touche est frappée dans un champ de saisie.
function isTyping(event: KeyboardEvent): boolean {
  return event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
}

interface OpenMenu {
  top: number;
  left: number;
  selection: SelectionState;
}

// Place réservée au menu des actions, pour qu'il ne sorte pas de la zone de travail.
const MENU_WIDTH = 264;
const MENU_HEIGHT = 340;
const MENU_MARGIN = 6;

const ACCENT = 'var(--color-accent)';
const GRID = 10;
// Écart minimal entre deux points du fond, en pixels à l'écran.
const MIN_DOT_SPACING = 8;
const ZOOM_STEP = 1.2;
const MIN_SCALE = 0.2;
const MAX_SCALE = 4;
// Décalage entre deux formes ajoutées à la suite, pour qu'elles ne se recouvrent pas.
const INSERT_SHIFT = 20;

// Vérifications légères propres à un mode, montrées sous la zone de dessin.
const ALERTS: Partial<Record<DiagramMode, (diagram: Diagram) => string[]>> = {
  'use-case': useCaseAlerts,
  class: (diagram) => [...classAlerts(diagram), ...classLinkAlerts(diagram)],
  state: stateAlerts,
};

// Éditeur de schémas, dans une fenêtre qui occupe presque tout l'écran. Il reçoit un schéma,
// signale chacune de ses modifications et rend, à sa fermeture, le schéma tel qu'il a été
// laissé.
@Component({
  selector: 'app-diagram-editor',
  imports: [
    ClassLinkPanel,
    ClassPanel,
    DiagramMenu,
    DiagramStyleBar,
    Icon,
    MerisePanel,
    StatePanel,
    TransitionPanel,
    UseCasePanel,
  ],
  templateUrl: './diagram-editor.html',
  styleUrl: './diagram-editor.css',
  host: {
    // La bibliothèque de dessin garde le curseur hors de la fenêtre : les raccourcis
    // s'écoutent sur tout le document.
    '(document:keydown)': 'onKey($event)',
    '(document:keyup)': 'onKeyUp($event)',
    '(window:blur)': 'isPanning.set(false)',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiagramEditor {
  readonly diagram = input.required<Diagram>();
  // Ce qui nomme le schéma dans l'en-tête : sa légende.
  readonly heading = input('');

  // État de l'enregistrement, affiché dans l'en-tête quand la page enregistre au fil de l'eau.
  readonly status = input('');

  // Émis à chaque modification du dessin, annulation et rétablissement compris.
  readonly changed = output<Diagram>();
  // Émis à la fermeture, par « Terminer » ou par Échap.
  readonly closed = output<Diagram>();

  // Faux pour un schéma dont le mode est imposé : le choix n'est pas proposé.
  readonly modeChoice = input(true);
  // Vrai pour un dessin calculé, comme le diagramme du MLD : on y déplace les formes et on
  // y retrace les liens, sans rien créer, écrire ni supprimer.
  readonly locked = input(false);
  // Faux pour une vue d'un modèle, qui ne porte ni note ni texte libre.
  readonly annotations = input(true);
  // Identifiants déjà pris ailleurs dans le modèle dont le schéma est une vue : ceux des
  // formes, des liens et des attributs créés ici les évitent.
  readonly reservedIds = input<string[]>([]);
  // Vue d'un modèle : attributs portés par des éléments absents de cette vue, avec leur
  // porteur. null pour un simple dessin, où deux attributs peuvent avoir le même nom.
  readonly attributeOwners = input<{ name: string; owner: string }[] | null>(null);
  // Données existantes proposées au panneau quand on nomme un attribut.
  readonly attributeSuggestions = input<Pick<DiagramAttribute, 'id' | 'name'>[]>([]);

  // Mode du schéma : celui qu'il avait à l'ouverture, puis celui qu'on lui choisit tant
  // qu'il est vide.
  protected readonly modeName = linkedSignal<DiagramMode>(() => this.diagram().mode);
  // Ce que le mode du schéma apporte : son nom et sa palette.
  protected readonly mode = computed(() => DIAGRAM_MODES[this.modeName()]);
  protected readonly palette = computed(() =>
    this.mode().palette.filter(
      (entry) => this.annotations() || (entry.shape !== 'note' && entry.shape !== 'text'),
    ),
  );
  protected readonly modes = (Object.keys(DIAGRAM_MODES) as DiagramMode[]).flatMap((name) => {
    const { choice } = DIAGRAM_MODES[name];
    return choice === undefined ? [] : [{ name, choice }];
  });
  // Un schéma vide peut encore changer de mode ; ensuite ses formes le fixent.
  protected readonly isEmpty = signal(true);
  protected readonly canUndo = signal(false);
  protected readonly canRedo = signal(false);
  protected readonly zoomPercent = signal(100);
  // Outil « Lien » : tant qu'il est actif, glisser depuis une forme trace un lien au lieu
  // de la déplacer.
  protected readonly isLinking = signal(false);

  protected readonly isExporting = signal(false);
  protected readonly exportError = signal(false);
  // Style de la sélection, montré par la barre de styles ; null sans sélection.
  protected readonly style = signal<SelectionStyle | null>(null);
  // MCD : entité, association ou lien sélectionné, montré par le panneau de propriétés.
  protected readonly merise = signal<MeriseSelection | null>(null);
  // Cas d'utilisation : lien sélectionné, dont le panneau montre la nature, et points à
  // vérifier du diagramme.
  protected readonly useCase = signal<UseCaseSelection | null>(null);
  // Diagramme de classes : classe sélectionnée, dont le panneau montre les membres.
  protected readonly classShape = signal<ClassSelection | null>(null);
  // Diagramme de classes : lien sélectionné, dont le panneau montre la nature et les bouts.
  protected readonly classLink = signal<ClassLinkSelection | null>(null);
  // Types proposés au panneau des classes : ceux d'UML et les classes du diagramme.
  protected readonly classTypes = signal<string[]>([]);
  // Diagramme d'états-transitions : état sélectionné, dont le panneau montre les activités.
  protected readonly stateShape = signal<StateSelection | null>(null);
  protected readonly transition = signal<TransitionSelection | null>(null);
  protected readonly alerts = signal<string[]>([]);
  // Noms d'attribut que la forme sélectionnée ne peut pas prendre : ceux des autres formes
  // du dessin et ceux des éléments du modèle hors de la vue.
  protected readonly takenAttributes = signal<{ name: string; owner: string }[]>([]);
  private readonly panel = viewChild(MerisePanel);
  private readonly classPanel = viewChild(ClassPanel);
  // Barre d'espace tenue : glisser déplace la zone de dessin au lieu d'agir sur les formes.
  protected readonly isPanning = signal(false);
  // Menu des actions, ouvert par un clic droit ou par le bouton de l'en-tête : sa place
  // dans la zone de travail et ce que la sélection permet.
  protected readonly menu = signal<OpenMenu | null>(null);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly work = viewChild.required<ElementRef<HTMLElement>>('work');
  private readonly canvas = viewChild.required<ElementRef<HTMLElement>>('canvas');
  private readonly history = new UndoManager();
  private graph: Graph | null = null;
  private unlockPage: (() => void) | null = null;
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
      // La bibliothèque situe mal la souris dans une fenêtre posée sur une page défilée :
      // un lien en cours de tracé partait ailleurs. La page est figée le temps du dessin.
      this.unlockPage = lockPageScroll();
      this.graph = this.open(this.canvas().nativeElement);
      this.refresh();
    });
    inject(DestroyRef).onDestroy(() => {
      this.graph?.destroy();
      this.unlockPage?.();
    });
    // Le modèle change pendant qu'on dessine : ses nouveaux identifiants restent réservés.
    effect(() => {
      const ids = this.reservedIds();
      if (this.graph) {
        reserveIds(this.graph, ids);
      }
    });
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
      // Traits d'alignement sur les formes voisines pendant un déplacement.
      mover.guidesEnabled = true;
    }
    // Le clic droit ouvre le menu de l'application, qui règle lui-même la sélection : celui
    // de la bibliothèque ne doit pas la refaire au relâchement du bouton.
    const popup = graph.getPlugin<PopupMenuHandler>('PopupMenuHandler');
    if (popup) {
      popup.selectOnPopup = false;
      popup.clearSelectionOnBackground = false;
    }
    // Maj + clic ajoute une forme à la sélection ou l'en retire, comme Ctrl ou Cmd + clic.
    const isToggle = graph.isToggleEvent.bind(graph);
    graph.isToggleEvent = (event: MouseEvent) => event.shiftKey || isToggle(event);
    // Option (Alt) tenue pendant un glisser, avec ou sans Cmd : la sélection est dupliquée
    // et c'est la copie qui se déplace. La touche ne coupe plus l'aimantation à la grille.
    graph.isCloneEvent = (event: MouseEvent) => event.altKey && !this.locked();
    graph.isGridEnabledEvent = () => true;
    // Sans cela, Option lancerait une sélection au lasso même au-dessus d'une forme.
    const lasso = graph.getPlugin<RubberBandHandler>('RubberBandHandler');
    if (lasso) {
      lasso.isForceRubberbandEvent = () => false;
    }
    graph.setAllowDanglingEdges(false);
    graph.setDisconnectOnMove(false);
    // Une forme déposée sur un conteneur y entre.
    graph.setDropEnabled(true);
    if (this.locked()) {
      this.lock(graph);
    }
    graph.setGridSize(GRID);
    reserveIds(graph, this.reservedIds());
    drawDiagram(graph, this.diagram());
    this.center(graph);
    this.watch(graph, container);
    return graph;
  }

  // Dessin verrouillé : ce qui est dessiné ne change pas, seule sa disposition bouge.
  private lock(graph: Graph): void {
    graph.setCellsEditable(false);
    graph.setCellsDeletable(false);
    graph.setCellsResizable(false);
    graph.setCellsCloneable(false);
    graph.setCellsDisconnectable(false);
    graph.setDropEnabled(false);
  }

  // Tient à jour l'historique, les boutons et le zoom affichés.
  private watch(graph: Graph, container: HTMLElement): void {
    const record = (_sender: unknown, event: { getProperty: (name: string) => unknown }): void => {
      this.history.undoableEditHappened(event.getProperty('edit') as never);
      this.refresh();
    };
    graph.getDataModel().addListener(InternalEvent.UNDO, record);
    graph.getView().addListener(InternalEvent.UNDO, record);
    graph
      .getDataModel()
      .addListener(InternalEvent.CHANGE, () => this.changed.emit(readDiagram(graph)));
    graph.getSelectionModel().addListener(InternalEvent.CHANGE, () => this.refresh());
    const zoomed = (): void => this.zoomPercent.set(Math.round(graph.getView().getScale() * 100));
    graph.getView().addListener(InternalEvent.SCALE, zoomed);
    graph.getView().addListener(InternalEvent.SCALE_AND_TRANSLATE, zoomed);
    // Le fond pointé suit la zone de dessin : les formes restent posées sur ses points.
    const moved = (): void => this.placeGrid(graph, container);
    for (const event of [
      InternalEvent.TRANSLATE,
      InternalEvent.SCALE,
      InternalEvent.SCALE_AND_TRANSLATE,
    ]) {
      graph.getView().addListener(event, moved);
    }
    moved();
    container.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
    container.addEventListener('contextmenu', (event) => this.openMenuAt(graph, event));
    // En phase de capture : le geste est pris avant que la bibliothèque ne le voie.
    container.addEventListener('mousedown', (event) => this.startPan(graph, event), true);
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

  // Cale le fond pointé sur le schéma : un point par pas de grille, à la même échelle et au
  // même décalage que le dessin. En vue réduite, un point sur deux, puis sur quatre, pour
  // que le fond reste lisible.
  private placeGrid(graph: Graph, container: HTMLElement): void {
    const view = graph.getView();
    let tile = GRID * view.getScale();
    // Une échelle nulle (zone sans taille) ne donne aucun fond à caler.
    if (!(tile > 0)) {
      return;
    }
    while (tile < MIN_DOT_SPACING) {
      tile *= 2;
    }
    const origin = view.getTranslate();
    // Le point est au centre de sa tuile : la tuile est reculée d'une demi-largeur.
    const x = origin.x * view.getScale() - tile / 2;
    const y = origin.y * view.getScale() - tile / 2;
    container.style.backgroundSize = `${tile}px ${tile}px`;
    container.style.backgroundPosition = `${x}px ${y}px`;
  }

  private refresh(): void {
    this.canUndo.set(this.history.canUndo());
    this.canRedo.set(this.history.canRedo());
    this.style.set(this.graph ? selectionStyle(this.graph) : null);
    this.merise.set(this.graph ? meriseSelection(this.graph) : null);
    this.useCase.set(this.graph ? useCaseSelection(this.graph) : null);
    this.classShape.set(this.graph ? classSelection(this.graph) : null);
    this.stateShape.set(this.graph ? stateSelection(this.graph) : null);
    this.transition.set(this.graph ? transitionSelection(this.graph) : null);
    this.classLink.set(this.graph ? classLinkSelection(this.graph) : null);
    const check = ALERTS[this.modeName()];
    const drawn = this.graph && this.modeName() !== 'free' ? readDiagram(this.graph) : null;
    this.alerts.set(drawn && check ? check(drawn) : []);
    this.classTypes.set(drawn?.mode === 'class' ? typeSuggestions(drawn) : []);
    this.takenAttributes.set(this.graph ? this.attributesTaken(this.graph) : []);
    this.isEmpty.set((this.graph?.getDefaultParent().getChildren().length ?? 0) === 0);
  }

  protected chooseMode(mode: DiagramMode): void {
    if (this.graph && this.isEmpty()) {
      setGraphMode(this.graph, mode);
      this.modeName.set(mode);
    }
  }

  private attributesTaken(graph: Graph): { name: string; owner: string }[] {
    const elsewhere = this.attributeOwners();
    const selected = graph.getSelectionCell()?.getId();
    if (elsewhere === null) {
      return [];
    }
    const drawn = readDiagram(graph)
      .nodes.filter((node) => node.id !== selected)
      .flatMap((node) =>
        (node.attributes ?? []).map((attribute) => ({
          name: attribute.name,
          owner: node.text ?? '',
        })),
      );
    return [...drawn, ...elsewhere].filter((entry) => entry.name !== '');
  }

  protected changeAttributes(attributes: DiagramAttribute[]): void {
    if (this.graph) {
      setAttributes(this.graph, attributes);
      this.refresh();
    }
  }

  // Ajoute un attribut sans nom à la forme sélectionnée, prêt à être nommé.
  protected addAttribute(): void {
    const graph = this.graph;
    const selection = this.merise();
    if (!graph || !selection || selection.kind === 'link' || selection.kind === 'constraint') {
      return;
    }
    setAttributes(graph, [...selection.attributes, { id: freshAttributeId(graph), name: '' }]);
    this.refresh();
    // Le champ du nouvel attribut n'existe qu'au rendu suivant.
    setTimeout(() => this.panel()?.focusLastAttribute());
  }

  protected changeConstraint(sigle: string): void {
    if (this.graph) {
      setConstraint(this.graph, sigle);
      this.refresh();
    }
  }

  protected changeRelation(relation: UseCaseRelation | null): void {
    if (this.graph) {
      setRelation(this.graph, relation);
      this.refresh();
    }
  }

  protected changeClassRelation(relation: ClassRelation | null): void {
    if (this.graph) {
      setClassRelation(this.graph, relation);
      this.refresh();
    }
  }

  protected changeClassLink(change: ClassLinkChange): void {
    if (this.graph) {
      setClassLink(this.graph, change);
      this.refresh();
    }
  }

  // Le changement part des activités lues dans le dessin, pas de celles que le panneau
  // montrait.
  protected changeActivities(change: ActivitiesChange): void {
    const selection = this.graph ? stateSelection(this.graph) : null;
    if (this.graph && selection) {
      setActivities(this.graph, change(selection.activities));
      this.refresh();
    }
  }

  protected addSelfTransition(): void {
    if (this.graph) {
      addSelfTransition(this.graph);
      this.refresh();
    }
  }

  protected changeTransition(change: TransitionChange): void {
    if (this.graph) {
      setTransition(this.graph, change);
      this.refresh();
    }
  }

  protected changeClassKind(kind: ClassKind | null): void {
    if (this.graph) {
      setClassKind(this.graph, kind);
      this.refresh();
    }
  }

  // Le changement part des membres lus dans le dessin, pas de ceux que le panneau montrait.
  protected changeMembers(change: MembersChange): void {
    const selection = this.graph ? classSelection(this.graph) : null;
    if (this.graph && selection) {
      setMembers(this.graph, change(selection.members));
      this.refresh();
    }
  }

  // Ajoute un membre sans nom à la classe sélectionnée, prêt à être nommé : un attribut
  // est privé et une opération publique, sauf la valeur d'une énumération.
  protected addMember(kind: ClassMember['kind']): void {
    const graph = this.graph;
    const selection = graph ? classSelection(graph) : null;
    if (!graph || !selection) {
      return;
    }
    const isValue = selection.kind === 'enumeration' && kind === 'attribute';
    const visibility = kind === 'attribute' ? ('private' as const) : ('public' as const);
    const member = { id: freshMemberId(graph), kind, name: '', ...(isValue ? {} : { visibility }) };
    setMembers(graph, [...selection.members, member]);
    this.refresh();
    // Le champ du nouveau membre n'existe qu'au rendu suivant.
    setTimeout(() => this.classPanel()?.focusLast(kind));
  }

  protected changeLink(change: LinkChange): void {
    if (this.graph) {
      setLink(this.graph, change);
      this.refresh();
    }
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
    if (entry.shape === 'system') {
      // La frontière se glisse derrière ce qui est déjà dessiné, au lieu de le recouvrir.
      graph.orderCells(true, [cell]);
    }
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

  // Barre d'espace tenue : le glisser déplace la zone, sans sélectionner ni bouger de forme.
  private startPan(graph: Graph, event: MouseEvent): void {
    if (!this.isPanning() || event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    const view = graph.getView();
    const origin = view.getTranslate().clone();
    const move = (moved: MouseEvent): void =>
      view.setTranslate(
        origin.x + (moved.clientX - event.clientX) / view.getScale(),
        origin.y + (moved.clientY - event.clientY) / view.getScale(),
      );
    const stop = (): void => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', stop);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', stop);
  }

  // Clic droit : la forme ou le lien visé devient la sélection, sauf s'il en fait déjà
  // partie ; dans le vide, la sélection est levée.
  private openMenuAt(graph: Graph, event: MouseEvent): void {
    event.preventDefault();
    if (this.locked()) {
      return;
    }
    const canvas = this.canvas().nativeElement.getBoundingClientRect();
    const cell = graph.getCellAt(event.clientX - canvas.left, event.clientY - canvas.top);
    if (!cell) {
      graph.clearSelection();
    } else if (!graph.isCellSelected(cell) && !graph.isCellSelected(selectable(graph, cell))) {
      graph.setSelectionCell(selectable(graph, cell));
    }
    const work = this.work().nativeElement.getBoundingClientRect();
    this.showMenu(graph, event.clientX - work.left, event.clientY - work.top);
  }

  // Ouvre le menu sous le bouton de l'en-tête, pour la sélection en cours.
  protected openMenu(): void {
    if (this.graph) {
      this.showMenu(this.graph, Number.MAX_SAFE_INTEGER, MENU_MARGIN);
    }
  }

  // Le menu reste dans la zone de travail, même ouvert près d'un bord.
  private showMenu(graph: Graph, left: number, top: number): void {
    const work = this.work().nativeElement;
    this.menu.set({
      left: Math.max(MENU_MARGIN, Math.min(left, work.clientWidth - MENU_WIDTH - MENU_MARGIN)),
      top: Math.max(MENU_MARGIN, Math.min(top, work.clientHeight - MENU_HEIGHT - MENU_MARGIN)),
      selection: selectionState(graph),
    });
  }

  protected run(action: DiagramAction): void {
    this.menu.set(null);
    if (this.graph) {
      runAction(this.graph, action);
      this.canvas().nativeElement.focus();
    }
  }

  // Télécharge le schéma tel qu'il est dessiné, sans fermer la fenêtre.
  protected async exportAs(format: ExportFormat): Promise<void> {
    const graph = this.graph;
    if (!graph) {
      return;
    }
    graph.stopEditing(false);
    this.isExporting.set(true);
    this.exportError.set(false);
    try {
      await exportDiagram(readDiagram(graph), this.heading(), format);
    } catch {
      this.exportError.set(true);
    } finally {
      this.isExporting.set(false);
    }
  }

  protected restyle(change: StyleChange): void {
    if (this.graph) {
      applyStyle(this.graph, change);
      this.refresh();
    }
  }

  protected fit(): void {
    if (this.graph) {
      this.center(this.graph);
    }
  }

  // Raccourcis de la fenêtre ; pendant la saisie d'un texte, les touches vont au texte.
  protected onKey(event: KeyboardEvent): void {
    const graph = this.graph;
    // Menu ouvert : ses touches lui reviennent. Champ de saisie du panneau : les siennes
    // aussi, sans quoi Suppr effacerait la forme sélectionnée.
    if (!graph || graph.isEditing() || this.menu() || isTyping(event)) {
      return;
    }
    if (event.key === ' ') {
      // Sans cela, la barre d'espace actionnerait le dernier bouton cliqué.
      event.preventDefault();
      this.isPanning.set(true);
      return;
    }
    const command = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const keyAction = command
      ? COMMAND_KEYS[event.shiftKey ? `shift+${key}` : key]
      : PLAIN_KEYS[key];
    // Verrouillé, aucun raccourci ne coupe, ne colle ni ne supprime.
    const action = this.locked() ? undefined : keyAction;
    const step = ARROW_STEPS[event.key];
    if (action) {
      runAction(graph, action);
    } else if (command && key === 'z') {
      if (event.shiftKey) {
        this.redo();
      } else {
        this.undo();
      }
    } else if (command && key === 'y') {
      this.redo();
    } else if (command && key === 'a') {
      graph.selectAll();
    } else if (step && !command) {
      // Maj : au pixel près, hors de la grille.
      const distance = event.shiftKey ? 1 : GRID;
      nudge(graph, step[0] * distance, step[1] * distance);
    } else {
      return;
    }
    event.preventDefault();
  }

  protected onKeyUp(event: KeyboardEvent): void {
    if (event.key === ' ' && this.isPanning()) {
      event.preventDefault();
      this.isPanning.set(false);
    }
  }

  // Ferme la fenêtre en gardant le texte en cours de saisie. event : fermeture par Échap.
  protected finish(event?: Event): void {
    event?.preventDefault();
    const graph = this.graph;
    if (event && this.menu()) {
      // Échap ferme d'abord le menu.
      this.menu.set(null);
    } else if (graph && event && this.isLinking()) {
      // Échap quitte d'abord l'outil « Lien » ; la fenêtre reste ouverte.
      this.setLinking(graph, false);
    } else if (graph) {
      graph.stopEditing(false);
      this.closed.emit(readDiagram(graph));
    }
  }
}
