import { ContentMark, ContentNode } from '../courses/content/content-node.js';

// Ce que l'IA ajoute à une réponse validée : des blocs de correction, placés après un bloc
// de la réponse, et des erreurs marquées dans son texte.
export interface AiCorrection {
  blocks: { after: number; content: ContentNode[] }[];
  mistakes: { quote: string; style: MistakeStyle }[];
}

export type MistakeStyle = 'underline' | 'highlight';

export class AiCorrectionError extends Error {}

const MARK_OF: Record<MistakeStyle, string> = {
  underline: 'mistake',
  highlight: 'highlight',
};

export function isAiCorrection(block: ContentNode): boolean {
  return block.type === 'correction' && block.attrs?.['author'] === 'ai';
}

function withMark(node: ContentNode, type: string): ContentNode {
  const marks: ContentMark[] = node.marks ?? [];
  return marks.some((mark) => mark.type === type)
    ? node
    : { ...node, marks: [...marks, { type }] };
}

// Marque les caractères [from, to) d'une suite de textes ; un élément qui n'est pas du texte
// (un retour à la ligne) y compte pour un caractère.
function markRange(
  children: ContentNode[],
  from: number,
  to: number,
  type: string,
): ContentNode[] {
  let offset = 0;
  return children.flatMap((child) => {
    const text = child.type === 'text' ? (child.text ?? '') : '\n';
    const start = Math.max(from - offset, 0);
    const end = Math.min(to - offset, text.length);
    offset += text.length;
    if (child.type !== 'text' || start >= end) {
      return [child];
    }
    return [
      ...(start > 0 ? [{ ...child, text: text.slice(0, start) }] : []),
      withMark({ ...child, text: text.slice(start, end) }, type),
      ...(end < text.length ? [{ ...child, text: text.slice(end) }] : []),
    ];
  });
}

// Marque la première occurrence du passage dans le bloc ; null s'il ne s'y trouve pas.
function markQuote(
  node: ContentNode,
  quote: string,
  type: string,
): ContentNode | null {
  const children = node.content ?? [];
  if (children.some((child) => child.type === 'text')) {
    const text = children
      .map((child) => (child.type === 'text' ? (child.text ?? '') : '\n'))
      .join('');
    const from = text.indexOf(quote);
    return from < 0
      ? null
      : {
          ...node,
          content: markRange(children, from, from + quote.length, type),
        };
  }
  for (const [index, child] of children.entries()) {
    const marked =
      child.type === 'correction' ? null : markQuote(child, quote, type);
    if (marked) {
      return { ...node, content: children.with(index, marked) };
    }
  }
  return null;
}

function withMistakes(
  document: ContentNode,
  mistakes: AiCorrection['mistakes'],
): ContentNode {
  return mistakes.reduce((marked, { quote, style }) => {
    const next = markQuote(marked, quote, MARK_OF[style]);
    if (!next) {
      throw new AiCorrectionError(
        `Le passage « ${quote} » ne se trouve pas tel quel dans un bloc de la réponse.`,
      );
    }
    return next;
  }, document);
}

// Applique la correction de l'IA à une réponse, déjà corrigée ou non. Ses blocs de
// correction précédents sont remplacés ; ceux de l'utilisateur et les erreurs déjà
// marquées restent. Les blocs de la réponse se comptent à partir de 1, sans les corrections.
export function applyAiCorrection(
  base: ContentNode,
  correction: AiCorrection,
): ContentNode {
  const kept = (base.content ?? []).filter((block) => !isAiCorrection(block));
  const count = kept.filter((block) => block.type !== 'correction').length;
  const misplaced = correction.blocks.find(
    ({ after }) => after < 1 || after > count,
  );
  if (misplaced) {
    throw new AiCorrectionError(
      `La réponse a ${count} bloc(s) : il n’y a pas de bloc ${misplaced.after}.`,
    );
  }
  const content: ContentNode[] = [];
  let rank = 0;
  for (const [index, block] of kept.entries()) {
    content.push(block);
    rank += block.type === 'correction' ? 0 : 1;
    // Après les corrections que l'utilisateur a déjà placées sous ce bloc.
    if (kept[index + 1]?.type !== 'correction') {
      content.push(
        ...correction.blocks
          .filter(({ after }) => after === rank)
          .map((added) => ({
            type: 'correction',
            attrs: { author: 'ai' },
            content: added.content,
          })),
      );
    }
  }
  return withMistakes({ ...base, content }, correction.mistakes);
}
