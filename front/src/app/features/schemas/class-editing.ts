import { Cell, Graph } from '@maxgraph/core';
import { ClassKind, ClassMember, Diagram } from './diagram';
import { cellText, fitClass, reservedIds } from './diagram-graph';
import { CLASS_SHAPE, MeriseStyle, nodeFields, nodeStyle } from './diagram-style';

// Diagramme de classes : la nature et les membres de la classe sélectionnée, que le panneau
// montre et change, et les vérifications légères du diagramme. Tout passe par la cellule,
// comme le reste de l'éditeur.

// Natures proposées pour une classe ; null est la classe concrète.
export const CLASS_KINDS: { kind: ClassKind | null; label: string }[] = [
  { kind: null, label: 'Classe' },
  { kind: 'abstract', label: 'Abstraite' },
  { kind: 'interface', label: 'Interface' },
  { kind: 'enumeration', label: 'Énumération' },
];

export interface ClassSelection {
  name: string;
  kind: ClassKind | null;
  // Attributs et opérations, chacun dans son ordre d'affichage.
  members: ClassMember[];
}

function selectedClass(graph: Graph): Cell | null {
  const cells = graph.getSelectionCells();
  const cell = cells.length === 1 ? cells[0] : null;
  return cell?.isVertex() && cell.getStyle().shape === CLASS_SHAPE ? cell : null;
}

// Ce que le panneau montre : la seule classe sélectionnée.
export function classSelection(graph: Graph): ClassSelection | null {
  const cell = selectedClass(graph);
  if (!cell) {
    return null;
  }
  const { classKind, members } = nodeFields(cell.getStyle());
  return { name: cellText(cell), kind: classKind ?? null, members: members ?? [] };
}

function everyCell(parent: Cell): Cell[] {
  return parent.getChildren().flatMap((cell) => [cell, ...everyCell(cell)]);
}

// Identifiant libre pour un nouveau membre : unique parmi les formes, les liens et les
// membres du schéma.
export function freshMemberId(graph: Graph): string {
  const taken = new Set<string>(reservedIds(graph));
  for (const cell of everyCell(graph.getDefaultParent())) {
    taken.add(cell.getId() ?? '');
    for (const member of (cell.getStyle() as MeriseStyle).members ?? []) {
      taken.add(member.id);
    }
  }
  let next = 1;
  while (taken.has(`member-${next}`)) {
    next += 1;
  }
  return `member-${next}`;
}

// Ne garde d'un membre que ce qui dit quelque chose : ni type vide, ni paramètres sur un
// attribut, ni liste de paramètres vide.
function tidy(member: ClassMember): ClassMember {
  const type = member.type?.trim();
  const parameters = (member.kind === 'operation' ? (member.parameters ?? []) : []).map(
    (parameter) => {
      const parameterType = parameter.type?.trim();
      return { name: parameter.name.trim(), ...(parameterType ? { type: parameterType } : {}) };
    },
  );
  return {
    id: member.id,
    kind: member.kind,
    name: member.name.trim(),
    ...(member.visibility ? { visibility: member.visibility } : {}),
    ...(type ? { type } : {}),
    ...(parameters.length > 0 ? { parameters } : {}),
  };
}

// Change la nature ou les membres de la classe sélectionnée, en une seule étape de
// l'historique : la classe reprend la taille de ce qu'elle montre.
function change(graph: Graph, fields: { classKind?: ClassKind; members?: ClassMember[] }): void {
  const cell = selectedClass(graph);
  if (!cell) {
    return;
  }
  graph.batchUpdate(() => {
    graph.getDataModel().setStyle(cell, nodeStyle({ ...nodeFields(cell.getStyle()), ...fields }));
    fitClass(graph, cell);
  });
}

export function setClassKind(graph: Graph, kind: ClassKind | null): void {
  change(graph, { classKind: kind ?? undefined });
}

export function setMembers(graph: Graph, members: ClassMember[]): void {
  change(graph, { members: members.map(tidy) });
}

// Types primitifs d'UML ; UnlimitedNatural, qui sert aux multiplicités, n'est pas proposé.
const PRIMITIVE_TYPES = ['Boolean', 'Integer', 'Real', 'String'];

// Types proposés à la saisie : les types primitifs d'UML, puis les classes, interfaces et
// énumérations du diagramme. La saisie reste libre.
export function typeSuggestions(diagram: Diagram): string[] {
  const names = diagram.nodes
    .filter((node) => node.shape === 'class')
    .map((node) => (node.text ?? '').trim())
    .filter((name) => name !== '')
    .sort((a, b) => a.localeCompare(b, 'fr'));
  return [...new Set([...PRIMITIVE_TYPES, ...names])];
}

function quoted(text: string | undefined): string {
  return `« ${(text ?? '').trim() || 'sans nom'} »`;
}

// Vérifications légères d'un diagramme de classes : classes, membres et paramètres sans
// nom. Elles signalent, sans rien empêcher.
export function classAlerts(diagram: Diagram): string[] {
  const alerts = diagram.nodes
    .filter((node) => node.shape === 'class')
    .flatMap((node) => {
      const members = node.members ?? [];
      const parameters = members.filter((member) =>
        (member.parameters ?? []).some((parameter) => parameter.name === ''),
      );
      return [
        ...((node.text ?? '').trim() === '' ? ['Une classe n’a pas de nom.'] : []),
        ...(members.some((member) => member.name === '')
          ? [`Un membre de ${quoted(node.text)} n’a pas de nom.`]
          : []),
        ...parameters.map(
          (member) =>
            `Un paramètre de ${quoted(member.name)}, dans ${quoted(node.text)}, n’a pas de nom.`,
        ),
      ];
    });
  return [...new Set(alerts)];
}
