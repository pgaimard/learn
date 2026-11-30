import { Diagram } from './diagram.js';

// Textes d'un schéma, un par ligne : ceux des formes, puis les étiquettes des liens. Ils
// alimentent la recherche.
export function diagramText(diagram: Diagram): string {
  const texts = [
    ...diagram.nodes.map((node) => node.text ?? ''),
    ...diagram.edges.map((edge) => edge.label ?? ''),
  ];
  return texts
    .map((text) => text.replace(/\s+/g, ' ').trim())
    .filter((text) => text.length > 0)
    .join('\n');
}
