import type { ELK, ElkNode } from 'elkjs/lib/elk-api.js';
import elkModule from 'elkjs/lib/elk.bundled.js';
import {
  Diagram,
  DiagramDraft,
  DiagramEdge,
  DiagramNode,
  DiagramNodeDraft,
  PARENT_SHAPES,
} from './diagram.js';

// Mise en page automatique d'un schéma dont les formes ne sont pas placées. Les tailles
// manquantes sont estimées d'après le texte, puis les formes sont rangées en couches, de
// gauche à droite, en suivant les liens. Les positions données sont gardées quand toutes
// les formes en ont une.

// La bibliothèque est un module CommonJS : son type, lu comme un module ES, ne dit pas que
// son export par défaut se construit. C'est pourtant ce que Node en fait.
const Elk = elkModule as unknown as new () => ELK;

const GRID = 10;
const FONT_SIZES = { small: 11, medium: 13, large: 16 };
// Largeur moyenne d'un caractère et hauteur d'une ligne, en proportion du corps du texte.
const CHARACTER_WIDTH = 0.58;
const LINE_HEIGHT = 1.4;
const MINIMUM_SIZE = { width: 120, height: 60 };
// Un cylindre trop plat ne se lit plus comme un cylindre.
const MINIMUM_CYLINDER_SIZE = { width: 100, height: 80 };
const EMPTY_PARENT_SIZE = { width: 200, height: 120 };
// Place gardée autour du texte ; une ellipse ou un losange en demande davantage.
const TEXT_PADDING = { width: 32, height: 24 };
const ROUND_SHAPES = ['ellipse', 'diamond'];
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

// Taille qui contient le texte de la forme, sans descendre sous la taille courante.
function textSize(node: DiagramNodeDraft): { width: number; height: number } {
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
  const minimum =
    node.shape === 'cylinder' ? MINIMUM_CYLINDER_SIZE : MINIMUM_SIZE;
  return {
    width: snapUp(Math.max(width, minimum.width)),
    height: snapUp(Math.max(height, minimum.height)),
  };
}

function sized(node: DiagramNodeDraft): DiagramNodeDraft & {
  width: number;
  height: number;
} {
  const estimate = PARENT_SHAPES.includes(node.shape)
    ? EMPTY_PARENT_SIZE
    : textSize(node);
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
  const top = node.shape === 'container' ? CONTAINER_TITLE : 0;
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

async function arrange(draft: DiagramDraft): Promise<Diagram> {
  const roots = draft.nodes.filter((node) => node.parent === undefined);
  const placed = await new Elk().layout({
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
      (node) => ({ ...sized(node), ...boxes.get(node.id) }) as DiagramNode,
    ),
    // Les coudes posés à la main valaient pour d'autres places : le tracé est recalculé.
    edges: draft.edges.map(withoutPoints),
  };
}

// Complète une ébauche de schéma. Si toutes ses formes sont placées, seules les tailles
// manquantes sont estimées ; sinon toutes les formes sont rangées, celles déjà placées
// comprises, pour que le résultat soit cohérent.
export async function layoutDiagram(draft: DiagramDraft): Promise<Diagram> {
  if (draft.nodes.every(isPlaced)) {
    return {
      ...draft,
      nodes: draft.nodes.map((node) => sized(node) as DiagramNode),
    };
  }
  return arrange(draft);
}
