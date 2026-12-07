import { Diagram } from './diagram.js';

// Textes d'un schéma, un par ligne : ceux des formes, de leurs attributs et de leurs membres, puis les
// étiquettes et les rôles des liens. Ils alimentent la recherche.
export function diagramText(diagram: Diagram): string {
  const texts = [
    ...diagram.nodes.flatMap((node) => [
      node.text ?? '',
      ...(node.attributes ?? []).map((attribute) => attribute.name),
      ...(node.members ?? []).map((member) => member.name),
    ]),
    ...diagram.edges.flatMap((edge) => [
      edge.label ?? '',
      edge.role ?? '',
      edge.sourceRole ?? '',
      edge.targetRole ?? '',
    ]),
  ];
  return texts
    .map((text) => text.replace(/\s+/g, ' ').trim())
    .filter((text) => text.length > 0)
    .join('\n');
}
