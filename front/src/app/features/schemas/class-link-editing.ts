import { Cell, Graph } from '@maxgraph/core';
import { ClassRelation, Diagram, DiagramEdge, DiagramNode, Navigability } from './diagram';
import { cellText, graphMode } from './diagram-graph';
import { edgeFields, edgeStyle, hasAssociationEnds } from './diagram-style';

// Diagramme de classes : la nature et les bouts du lien sélectionné, que le panneau montre
// et change, et les vérifications légères des liens. Tout passe par la cellule, comme le
// reste de l'éditeur.

// Natures proposées pour un lien ; null est l'association.
export const CLASS_LINKS: { relation: ClassRelation | null; label: string; hint: string }[] = [
  { relation: null, label: 'Association', hint: 'Les deux classes sont liées : trait simple.' },
  {
    relation: 'aggregation',
    label: 'Agrégation',
    hint: 'Le départ est le tout, l’arrivée une partie qui peut exister sans lui : losange vide au départ.',
  },
  {
    relation: 'composition',
    label: 'Composition',
    hint: 'Le départ est le tout, l’arrivée une partie qui disparaît avec lui : losange plein au départ.',
  },
  {
    relation: 'generalization',
    label: 'Héritage',
    hint: 'Le départ est un cas particulier de l’arrivée : triangle vide à l’arrivée.',
  },
  {
    relation: 'realization',
    label: 'Réalisation',
    hint: 'Le départ réalise l’interface d’arrivée : pointillé et triangle vide.',
  },
  {
    relation: 'dependency',
    label: 'Dépendance',
    hint: 'Le départ utilise l’arrivée : pointillé et flèche ouverte.',
  },
];

// Multiplicités proposées à la saisie, qui reste libre.
export const MULTIPLICITIES = ['1', '0..1', '*', '0..*', '1..*'];

type Ends = Required<
  Pick<DiagramEdge, 'sourceMultiplicity' | 'targetMultiplicity' | 'sourceRole' | 'targetRole'>
>;

export interface ClassLinkSelection extends Ends {
  relation: ClassRelation | null;
  source: string;
  target: string;
  // Faux pour un héritage, une réalisation ou une dépendance, qui n'ont ni multiplicité ni
  // rôle ni navigabilité.
  hasEnds: boolean;
  navigability: Navigability | null;
}

// Changement d'un bout du lien : null retire la navigabilité.
export type ClassLinkChange = Partial<Ends> & { navigability?: Navigability | null };

function selectedLink(graph: Graph): Cell | null {
  const cells = graph.getSelectionCells();
  const cell = cells.length === 1 ? cells[0] : null;
  return graphMode(graph) === 'class' && cell?.isEdge() ? cell : null;
}

// Ce que le panneau montre : le seul lien sélectionné d'un diagramme de classes.
export function classLinkSelection(graph: Graph): ClassLinkSelection | null {
  const cell = selectedLink(graph);
  if (!cell) {
    return null;
  }
  const fields = edgeFields(cell.getStyle(), 'none');
  return {
    relation: (fields.relation as ClassRelation | undefined) ?? null,
    source: cellText(cell.getTerminal(true)),
    target: cellText(cell.getTerminal(false)),
    hasEnds: hasAssociationEnds(fields.relation),
    navigability: fields.navigability ?? null,
    sourceMultiplicity: fields.sourceMultiplicity ?? '',
    targetMultiplicity: fields.targetMultiplicity ?? '',
    sourceRole: fields.sourceRole ?? '',
    targetRole: fields.targetRole ?? '',
  };
}

// Donne sa nature au lien sélectionné : son trait et ses pointes en découlent. Le losange
// d'une agrégation ou d'une composition occupe le départ : elle ne se parcourt plus que
// vers l'arrivée.
export function setClassRelation(graph: Graph, relation: ClassRelation | null): void {
  const cell = selectedLink(graph);
  if (!cell) {
    return;
  }
  const fields = { ...edgeFields(cell.getStyle(), 'none'), relation: relation ?? undefined };
  if (relation !== null && fields.navigability) {
    fields.navigability = fields.navigability === 'backward' ? undefined : 'forward';
  }
  graph.getDataModel().setStyle(cell, edgeStyle(fields, 'none'));
}

// Change une multiplicité, un rôle ou la navigabilité du lien sélectionné.
export function setClassLink(graph: Graph, change: ClassLinkChange): void {
  const cell = selectedLink(graph);
  if (!cell) {
    return;
  }
  const { navigability, ...texts } = change;
  const trimmed = Object.fromEntries(
    Object.entries(texts).map(([key, text]) => [key, text.trim()]),
  );
  const fields = {
    ...edgeFields(cell.getStyle(), 'none'),
    ...trimmed,
    ...(navigability === undefined ? {} : { navigability: navigability ?? undefined }),
  };
  graph.getDataModel().setStyle(cell, edgeStyle(fields, 'none'));
}

function quoted(node: DiagramNode): string {
  return `« ${(node.text ?? '').trim() || 'sans nom'} »`;
}

// Une valeur ou un intervalle : 1, *, 0..1, 1..*.
const MULTIPLICITY = /^(\*|\d+(\.\.(\d+|\*))?)$/;

function inheritanceAlert(source: DiagramNode, target: DiagramNode): string | null {
  if (source.id === target.id) {
    return `${quoted(source)} hérite d’elle-même.`;
  }
  if ([source.classKind, target.classKind].includes('enumeration')) {
    return `L’héritage entre ${quoted(source)} et ${quoted(target)} touche une énumération : une énumération n’hérite pas.`;
  }
  if (target.classKind === 'interface' && source.classKind !== 'interface') {
    return `${quoted(source)} hérite de l’interface ${quoted(target)} : c’est une réalisation.`;
  }
  return source.classKind === 'interface' && target.classKind !== 'interface'
    ? `L’interface ${quoted(source)} hérite de la classe ${quoted(target)} : une interface n’hérite que d’une interface.`
    : null;
}

// Ce qui cloche dans un lien entre deux classes.
function linkAlerts(edge: DiagramEdge, source: DiagramNode, target: DiagramNode): string[] {
  const between = `${quoted(source)} et ${quoted(target)}`;
  const alerts: (string | null)[] = [
    edge.relation === 'generalization' ? inheritanceAlert(source, target) : null,
    edge.relation === 'realization' && target.classKind !== 'interface'
      ? `La réalisation entre ${between} doit viser une interface.`
      : null,
    ...[edge.sourceMultiplicity, edge.targetMultiplicity].map((multiplicity) =>
      multiplicity && !MULTIPLICITY.test(multiplicity)
        ? `La multiplicité « ${multiplicity} » du lien entre ${between} n’est pas de la forme 1, 0..1, * ou 1..*.`
        : null,
    ),
  ];
  return alerts.filter((alert) => alert !== null);
}

// Vérifications légères des liens d'un diagramme de classes : héritages et réalisations qui
// ne relient pas ce qu'ils demandent, multiplicités mal écrites. Un lien vers une note ou
// un texte annote : il est libre. Elles signalent, sans rien empêcher.
export function classLinkAlerts(diagram: Diagram): string[] {
  const classes = new Map(
    diagram.nodes.filter((node) => node.shape === 'class').map((node) => [node.id, node]),
  );
  const alerts = diagram.edges.flatMap((edge) => {
    const source = classes.get(edge.source);
    const target = classes.get(edge.target);
    return source && target ? linkAlerts(edge, source, target) : [];
  });
  return [...new Set(alerts)];
}
