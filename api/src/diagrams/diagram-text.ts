import { Diagram } from './diagram.js';

// Textes d'un schéma, un par ligne : ceux des formes, de leurs attributs, de leurs membres
// et de leurs activités, puis les étiquettes et les rôles des liens, et ce que disent les
// transitions. Ils alimentent la recherche.
export function diagramText(diagram: Diagram): string {
  const texts = [
    ...diagram.nodes.flatMap((node) => [
      node.text ?? '',
      ...(node.attributes ?? []).map((attribute) => attribute.name),
      ...(node.members ?? []).map((member) => member.name),
      ...Object.values(node.activities ?? {}),
    ]),
    ...diagram.edges.flatMap((edge) => [
      edge.label ?? '',
      edge.role ?? '',
      edge.sourceRole ?? '',
      edge.targetRole ?? '',
      edge.event ?? '',
      edge.guard ?? '',
      edge.action ?? '',
    ]),
  ];
  return texts
    .map((text) => text.replace(/\s+/g, ' ').trim())
    .filter((text) => text.length > 0)
    .join('\n');
}
