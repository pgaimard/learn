import { Diagram } from './diagram.js';
import { layoutDiagram } from './layout-diagram.js';
import { isDiagramDraft, validateDiagramDraft } from './validate-diagram.js';

// Notation d'un schéma dans le Markdown du contrat : un bloc de code de langage « schema »,
// dont la ligne d'ouverture porte la légende et le corps le schéma en JSON.

export const DIAGRAM_LANGUAGE = 'schema';

// Vrai si la ligne d'ouverture d'un bloc de code annonce un schéma.
export function isDiagramFence(info: string): boolean {
  return info.trim().split(/\s+/)[0] === DIAGRAM_LANGUAGE;
}

// Légende écrite après le mot « schema », sur la ligne d'ouverture.
export function captionOf(info: string): string {
  return info.trim().slice(DIAGRAM_LANGUAGE.length).trim();
}

// Une légende tient sur la ligne d'ouverture : ni retour à la ligne, ni accent grave, qui
// fermerait le bloc.
export function captionLine(caption: string): string {
  return caption
    .replace(/[`\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Le schéma en JSON, une forme ou un lien par ligne : lisible et peu coûteux à relire.
export function diagramToMarkdown(diagram: Diagram, caption: string): string[] {
  const list = (items: unknown[]): string =>
    items.length === 0
      ? '[]'
      : `[\n${items.map((item) => `    ${JSON.stringify(item)}`).join(',\n')}\n  ]`;
  const title = captionLine(caption);
  return [
    `\`\`\`${DIAGRAM_LANGUAGE}${title === '' ? '' : ` ${title}`}`,
    '{',
    `  "version": ${diagram.version},`,
    `  "mode": ${JSON.stringify(diagram.mode)},`,
    `  "nodes": ${list(diagram.nodes)},`,
    `  "edges": ${list(diagram.edges)}`,
    '}',
    '```',
  ]
    .join('\n')
    .split('\n');
}

export type ParsedDiagram =
  | { diagram: Diagram; errors?: undefined }
  | { diagram?: undefined; errors: string[] };

// Lit le corps d'un bloc « schema ». Les formes sans position sont placées ici : ce qui est
// rendu est un schéma complet, prêt à être enregistré.
export function diagramFromMarkdown(json: string): ParsedDiagram {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return { errors: ['le schéma n’est pas un JSON valide.'] };
  }
  if (!isDiagramDraft(value)) {
    return { errors: validateDiagramDraft(value) };
  }
  return { diagram: layoutDiagram(value) };
}
