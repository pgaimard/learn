import { ContentNode } from '../content/content-node';

// Titres des sections absentes de l'export, car inutiles en examen : ce qu'est devenue une
// technologie depuis le cours, et ce qui parle du document lui-même. Comparés sans numéro, sans
// accents et en minuscules.
const LEFT_OUT = [
  /^evolutions? technologiques?\b/,
  /^comment lire ce document\b/,
  /^structure du (chapitre|cours)\b/,
  /^ecarts avec le cours\b/,
];

function titleOf(heading: ContentNode): string {
  return (heading.content ?? [])
    .map((child) => child.text ?? '')
    .join('')
    .trim();
}

function isLeftOut(title: string): boolean {
  const plain = title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('’', "'")
    .replace(/^\d+(\.\d+)*\.?\s*/, '')
    .toLowerCase();
  return LEFT_OUT.some((pattern) => pattern.test(plain));
}

function levelOf(node: ContentNode): number | null {
  const level = node.type === 'heading' ? node.attrs?.['level'] : null;
  return typeof level === 'number' ? level : null;
}

// Une section va de son titre au titre suivant de même niveau ou de niveau supérieur.
function sectionEnd(blocks: ContentNode[], start: number, level: number): number {
  const length = blocks.slice(start + 1).findIndex((block) => {
    const next = levelOf(block);
    return next !== null && next <= level;
  });
  return length < 0 ? blocks.length : start + 1 + length;
}

// Cours à exporter : sans ces sections ni ce qu'elles contiennent. Les numéros des titres restent
// tels quels, pour que les renvois du texte restent justes.
export function exportedContent(course: ContentNode): ContentNode {
  const blocks = course.content ?? [];
  const exported: ContentNode[] = [];
  let index = 0;
  while (index < blocks.length) {
    const level = levelOf(blocks[index]);
    if (level !== null && isLeftOut(titleOf(blocks[index]))) {
      index = sectionEnd(blocks, index, level);
    } else {
      exported.push(blocks[index]);
      index += 1;
    }
  }
  return { ...course, content: exported };
}
