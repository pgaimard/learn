import { Diagram } from './diagram.js';

// Textes d'un schéma, un par ligne : ceux des formes et de leurs attributs, puis les
// étiquettes et les rôles des liens. Ils alimentent la recherche.
export function diagramText(diagram: Diagram): string {
  const texts = [
    ...diagram.nodes.flatMap((node) => [
      node.text ?? '',
      ...(node.attributes ?? []).map((attribute) => attribute.name),
    ]),
    ...diagram.edges.flatMap((edge) => [edge.label ?? '', edge.role ?? '']),
  ];
  return texts
    .map((text) => text.replace(/\s+/g, ' ').trim())
    .filter((text) => text.length > 0)
    .join('\n');
}
