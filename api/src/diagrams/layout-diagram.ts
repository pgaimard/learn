import type { ElkNode } from 'elkjs/lib/elk-api.js';
import elkWorker from 'elkjs/lib/elk-worker.min.js';
import { classSize } from './class-size.js';
import {
  ATTRIBUTE_SHAPES,
  Diagram,
  DiagramDraft,
  DiagramEdge,
  DiagramNode,
  DiagramNodeDraft,
  PARENT_SHAPES,
} from './diagram.js';

// Mise en page automatique d'un schéma dont les formes ne sont pas placées. Les tailles
// manquantes sont estimées d'après le texte. Si aucune forme n'est placée, elles sont rangées
// en couches, de gauche à droite, en suivant les liens ; si certaines le sont, elles restent
// où elles sont et les autres sont posées dessous.

interface Answer {
  data?: ElkNode;
  error?: unknown;
}

// Moteur de la bibliothèque de mise en page. Son interface publique rend une promesse, mais
// le calcul lui-même est immédiat : il est appelé ici sans attente, pour que la conversion
// d'un Markdown reste une fonction ordinaire. Ce module CommonJS n'a pas de types.
interface Engine {
  onmessage: (event: { data: Answer }) => void;
  dispatcher: { saveDispatch: (event: { data: unknown }) => void };
}

const engine = new (elkWorker as { Worker: new () => Engine }).Worker();
let answer: Answer = {};
engine.onmessage = (event) => {
  answer = event.data;
};
engine.dispatcher.saveDispatch({
  data: { id: 0, cmd: 'register', algorithms: ['layered'] },
});

function runLayout(graph: ElkNode): ElkNode {
  answer = {};
  engine.dispatcher.saveDispatch({ data: { id: 1, cmd: 'layout', graph } });
  if (!answer.data) {
    throw new Error('La mise en page du schéma a échoué.', {
      cause: answer.error,
    });
  }
  return answer.data;
}

const GRID = 10;
const FONT_SIZES = { small: 11, medium: 13, large: 16 };
// Largeur moyenne d'un caractère et hauteur d'une ligne, en proportion du corps du texte.
const CHARACTER_WIDTH = 0.58;
const LINE_HEIGHT = 1.4;
const MINIMUM_SIZE = { width: 120, height: 60 };
// Un cylindre trop plat ne se lit plus comme un cylindre.
const MINIMUM_CYLINDER_SIZE = { width: 100, height: 80 };
const EMPTY_PARENT_SIZE = { width: 200, height: 120 };
const CONSTRAINT_SIZE = 40;
const CONSTRAINT_PADDING = 16;
// Place gardée autour du texte ; une ellipse ou un losange en demande davantage.
const TEXT_PADDING = { width: 32, height: 24 };
const ROUND_SHAPES = ['ellipse', 'diamond', 'use-case'];
// Un acteur a une taille fixe, celle que l'éditeur lui donne, quelle que soit celle qui
// est demandée ; son nom s'écrit dessous.
const ACTOR_SIZE = { width: 32, height: 64 };
const ROUND_SHAPE_RATIO = 1.4;
// Hauteur du bandeau de titre d'un conteneur, comme dans l'éditeur.
const CONTAINER_TITLE = 26;
const PARENT_PADDING = 20;

// Écarts entre les formes, à tous les niveaux du schéma.
const SPACING = {
  // De la place entre les formes pour les coudes des liens et leurs étiquettes.
  'elk.spacing.nodeNode': '50',
  'elk.layered.spacing.nodeNodeBetweenLayers': '90',
};

const LAYOUT_OPTIONS = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  // Les liens qui entrent dans un conteneur ou en sortent comptent dans le rangement.
  'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
  ...SPACING,
};

function snap(value: number): number {
  return Math.round(value / GRID) * GRID;
}

function snapUp(value: number): number {
  return Math.ceil(value / GRID) * GRID;
}

// Entité ou association : un bandeau pour le nom, puis une ligne par attribut. Ces mesures
// sont celles du dessin dans l'éditeur (merise-geometry, côté front) : les deux se suivent.
const TITLE_HEIGHT = 30;
const ATTRIBUTE_HEIGHT = 20;
const ATTRIBUTES_PADDING = 16;
// Une entité vide garde la place d'une ligne ; une association sans attribut n'a que la
// hauteur de son nom.
const MINIMUM_ENTITY_ROWS = 1;
const NAME_ONLY_PADDING = 10;
const MINIMUM_ENTITY_WIDTH = 140;
// Une association suit la longueur de son nom, écrit en gras, entre ces deux largeurs.
// Au-delà de la plus grande, le nom passe sur deux lignes.
const NAME_CHARACTER_WIDTH = 0.62;
const MINIMUM_ASSOCIATION_WIDTH = 80;
const MAXIMUM_ASSOCIATION_WIDTH = 200;
const NAME_LINE_HEIGHT = 18;

// Coupe un nom trop long pour une ligne en deux lignes, à l'espace le plus proche du
// milieu. Un nom sans espace reste entier.
export function wrapAssociationName(name: string, fontSize: number): string[] {
  const room = MAXIMUM_ASSOCIATION_WIDTH - TEXT_PADDING.width;
  if (name.length * fontSize * NAME_CHARACTER_WIDTH <= room) {
    return [name];
  }
  const middle = name.length / 2;
  const spaces = [...name.matchAll(/ /g)].map((match) => match.index);
  if (spaces.length === 0) {
    return [name];
  }
  const cut = spaces.reduce((best, index) =>
    Math.abs(index - middle) < Math.abs(best - middle) ? index : best,
  );
  return [name.slice(0, cut), name.slice(cut + 1)];
}

function associationSize(node: DiagramNodeDraft): {
  width: number;
  height: number;
} {
  const font = FONT_SIZES[node.textSize ?? 'medium'];
  const lines = wrapAssociationName(node.text ?? '', font);
  const names = (node.attributes ?? []).map((attribute) => attribute.name);
  const nameWidth = Math.min(
    Math.max(...lines.map((line) => line.length)) *
      font *
      NAME_CHARACTER_WIDTH +
      TEXT_PADDING.width,
    MAXIMUM_ASSOCIATION_WIDTH,
  );
  const attributesWidth =
    Math.max(0, ...names.map((name) => name.length)) * font * CHARACTER_WIDTH +
    TEXT_PADDING.width;
  const title = TITLE_HEIGHT + (lines.length - 1) * NAME_LINE_HEIGHT;
  const body =
    names.length === 0
      ? NAME_ONLY_PADDING
      : names.length * ATTRIBUTE_HEIGHT + ATTRIBUTES_PADDING;
  return {
    width: snapUp(
      Math.max(
        nameWidth,
        names.length > 0 ? attributesWidth : 0,
        MINIMUM_ASSOCIATION_WIDTH,
      ),
    ),
    height: snapUp(title + body),
  };
}

function attributesSize(node: DiagramNodeDraft): {
  width: number;
  height: number;
} {
  if (node.shape === 'association') {
    return associationSize(node);
  }
  const font = FONT_SIZES[node.textSize ?? 'medium'];
  const names = (node.attributes ?? []).map((attribute) => attribute.name);
  const longest = Math.max(...[node.text ?? '', ...names].map((t) => t.length));
  const rows = Math.max(names.length, MINIMUM_ENTITY_ROWS);
  return {
    width: snapUp(
      Math.max(
        longest * font * CHARACTER_WIDTH + TEXT_PADDING.width,
        MINIMUM_ENTITY_WIDTH,
      ),
    ),
    height: snapUp(TITLE_HEIGHT + rows * ATTRIBUTE_HEIGHT + ATTRIBUTES_PADDING),
  };
}

// Taille qui contient le texte de la forme, sans descendre sous la taille courante.
function textSize(node: DiagramNodeDraft): { width: number; height: number } {
  if (ATTRIBUTE_SHAPES.includes(node.shape)) {
    return attributesSize(node);
  }
  const font = FONT_SIZES[node.textSize ?? 'medium'];
  const lines = (node.text ?? '').split('\n');
  const longest = Math.max(...lines.map((line) => line.length));
  const ratio = ROUND_SHAPES.includes(node.shape) ? ROUND_SHAPE_RATIO : 1;
  const width = (longest * font * CHARACTER_WIDTH + TEXT_PADDING.width) * ratio;
  const height =
    (lines.length * font * LINE_HEIGHT + TEXT_PADDING.height) * ratio;
  if (node.shape === 'text') {
    return { width: snapUp(width), height: snapUp(height) };
  }
  // Une contrainte Merise est un petit rond autour de son sigle.
  if (node.shape === 'constraint') {
    const sigle = longest * font * CHARACTER_WIDTH + CONSTRAINT_PADDING;
    return {
      width: snapUp(Math.max(sigle, CONSTRAINT_SIZE)),
      height: CONSTRAINT_SIZE,
    };
  }
  const minimum =
    node.shape === 'cylinder' ? MINIMUM_CYLINDER_SIZE : MINIMUM_SIZE;
  return {
    width: snapUp(Math.max(width, minimum.width)),
    height: snapUp(Math.max(height, minimum.height)),
  };
}

function estimatedSize(node: DiagramNodeDraft): {
  width: number;
  height: number;
} {
  if (node.shape === 'class') {
    return classSize(node);
  }
  return PARENT_SHAPES.includes(node.shape)
    ? EMPTY_PARENT_SIZE
    : textSize(node);
}

function sized(node: DiagramNodeDraft): DiagramNodeDraft & {
  width: number;
  height: number;
} {
  if (node.shape === 'actor') {
    return { ...node, ...ACTOR_SIZE };
  }
  const estimate = estimatedSize(node);
  if (node.shape === 'class') {
    // Comme dans l'éditeur : une classe a la hauteur de ses membres, et ne s'élargit que
    // pour eux.
    return {
      ...node,
      width: Math.max(node.width ?? 0, estimate.width),
      height: estimate.height,
    };
  }
  if (ATTRIBUTE_SHAPES.includes(node.shape)) {
    // Une entité ou une association ne reste jamais plus petite que ses attributs : celle
    // qui en reçoit de nouveaux grandit, même si sa taille était donnée.
    return {
      ...node,
      width: Math.max(node.width ?? 0, estimate.width),
      height: Math.max(node.height ?? 0, estimate.height),
    };
  }
  return {
    ...node,
    width: node.width ?? estimate.width,
    height: node.height ?? estimate.height,
  };
}

function isPlaced(node: DiagramNodeDraft): boolean {
  return node.x !== undefined && node.y !== undefined;
}

// Arbre des formes pour la bibliothèque de mise en page : un conteneur ou un groupe porte
// ses formes, et sa taille découle d'elles.
function toElk(node: DiagramNodeDraft, nodes: DiagramNodeDraft[]): ElkNode {
  const children = nodes.filter((child) => child.parent === node.id);
  if (children.length === 0) {
    const { width, height } = sized(node);
    return { id: node.id, width, height };
  }
  const titled = node.shape === 'container' || node.shape === 'system';
  const top = titled ? CONTAINER_TITLE : 0;
  return {
    id: node.id,
    children: children.map((child) => toElk(child, nodes)),
    layoutOptions: {
      ...SPACING,
      'elk.padding': `[top=${top + PARENT_PADDING},left=${PARENT_PADDING},bottom=${PARENT_PADDING},right=${PARENT_PADDING}]`,
    },
  };
}

// Reporte dans le schéma les places calculées, ramenées en coordonnées absolues.
function collect(
  placed: ElkNode,
  origin: { x: number; y: number },
  boxes: Map<string, Pick<DiagramNode, 'x' | 'y' | 'width' | 'height'>>,
): void {
  for (const child of placed.children ?? []) {
    const x = origin.x + (child.x ?? 0);
    const y = origin.y + (child.y ?? 0);
    boxes.set(child.id, {
      x: snap(x),
      y: snap(y),
      width: snapUp(child.width ?? MINIMUM_SIZE.width),
      height: snapUp(child.height ?? MINIMUM_SIZE.height),
    });
    collect(child, { x, y }, boxes);
  }
}

function withoutPoints(edge: DiagramEdge): DiagramEdge {
  const copy = { ...edge };
  delete copy.points;
  return copy;
}

function arrange(draft: DiagramDraft): Diagram {
  const roots = draft.nodes.filter((node) => node.parent === undefined);
  const placed = runLayout({
    id: 'root',
    layoutOptions: LAYOUT_OPTIONS,
    children: roots.map((node) => toElk(node, draft.nodes)),
    edges: draft.edges.map((edge) => ({
      id: edge.id,
      sources: [edge.source],
      targets: [edge.target],
    })),
  });
  const boxes = new Map<
    string,
    Pick<DiagramNode, 'x' | 'y' | 'width' | 'height'>
  >();
  collect(placed, { x: 0, y: 0 }, boxes);
  return {
    ...draft,
    nodes: draft.nodes.map(
      // La taille calculée ici vaut pour tout, sauf pour un acteur, dont la taille est
      // fixe : il ne garde que sa place.
      (node) =>
        ({
          ...sized(node),
          ...boxes.get(node.id),
          ...(node.shape === 'actor' ? ACTOR_SIZE : {}),
        }) as DiagramNode,
    ),
    // Les coudes posés à la main valaient pour d'autres places : le tracé est recalculé.
    edges: draft.edges.map(withoutPoints),
  };
}

// Écart laissé sous le dessin, et entre deux formes posées côte à côte.
const ROW_GAP = 40;

// Pose les formes sans place en une rangée sous celles qui en ont une, de gauche à droite.
function placeBelow(draft: DiagramDraft): Diagram {
  const nodes = draft.nodes.map(sized);
  const placed = nodes.filter(isPlaced);
  const left = Math.min(...placed.map((node) => node.x ?? 0));
  const top =
    Math.max(...placed.map((node) => (node.y ?? 0) + node.height)) + ROW_GAP;
  let x = snap(left);
  return {
    ...draft,
    nodes: nodes.map((node) => {
      if (isPlaced(node)) {
        return node as DiagramNode;
      }
      const position = { x, y: snap(top) };
      x += snapUp(node.width + ROW_GAP);
      return { ...node, ...position };
    }),
  };
}

// Complète une ébauche de schéma. Si toutes ses formes sont placées, seules les tailles
// manquantes sont estimées. Si aucune ne l'est, elles sont rangées en suivant les liens. Si
// certaines le sont, le dessin existant est gardé et les nouvelles formes posées dessous :
// ajouter une forme ne défait pas une mise en page faite à la main.
export function layoutDiagram(draft: DiagramDraft): Diagram {
  if (draft.nodes.every(isPlaced)) {
    return {
      ...draft,
      nodes: draft.nodes.map((node) => sized(node) as DiagramNode),
    };
  }
  return draft.nodes.some(isPlaced) ? placeBelow(draft) : arrange(draft);
}
