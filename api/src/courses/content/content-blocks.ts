import { createHash } from 'node:crypto';
import { ContentNode } from './content-node.js';
import { sectionRange } from './content-outline.js';
import { SectionEditError } from './section-edit.js';

// Les deux parties d'un exercice, sous le nom que leur donne le Markdown du contrat.
export const EXERCISE_PARTS = ['enonce', 'corrige'] as const;
export type ExercisePart = (typeof EXERCISE_PARTS)[number];

// Ce qui contient les blocs qu'on retouche un par un : le corps d'une section, ou
// l'énoncé ou le corrigé d'un exercice.
export type BlockContainer =
  { section: string } | { exercise: string; part: ExercisePart };

const PART_TYPES: Record<ExercisePart, string> = {
  enonce: 'exerciseStatement',
  corrige: 'exerciseSolution',
};

// Blocs qui tiennent le plan du document ou des tentatives : ils ont leurs propres
// opérations et ne se retouchent pas comme un bloc ordinaire.
const STRUCTURAL_TYPES = ['heading', 'exercise', 'quiz'];

export function isStructural(block: ContentNode): boolean {
  return STRUCTURAL_TYPES.includes(block.type);
}

// Même écriture quel que soit l'ordre des clés, que la base ne garantit pas.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonical);
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([key, inner]) => [key, canonical(inner)]),
    );
  }
  return value;
}

// Empreinte courte du contenu d'un bloc : qui veut le retoucher la redonne, ce qui
// prouve qu'il vise bien le bloc qu'il a lu.
export function fingerprintOf(block: ContentNode): string {
  return createHash('sha256')
    .update(JSON.stringify(canonical(block)))
    .digest('hex')
    .slice(0, 8);
}

function exerciseOf(document: ContentNode, key: string): ContentNode {
  const exercise = (document.content ?? []).find(
    (block) => block.type === 'exercise' && block.attrs?.['key'] === key,
  );
  if (!exercise) {
    throw new SectionEditError(
      `Ce document n’a pas d’exercice « ${key} ». Les clés des exercices sont données par get_course_outline.`,
    );
  }
  return exercise;
}

// Blocs du conteneur, dans l'ordre. Ceux d'une section sont ce qui suit son titre,
// sous-sections comprises.
export function blocksIn(
  document: ContentNode,
  container: BlockContainer,
): ContentNode[] {
  if ('exercise' in container) {
    const part = (exerciseOf(document, container.exercise).content ?? []).find(
      (child) => child.type === PART_TYPES[container.part],
    );
    return part?.content ?? [];
  }
  const range = sectionRange(document, container.section);
  if (!range) {
    throw new SectionEditError(
      `Ce document n’a pas de section « ${container.section} ». Ses sections sont données par get_course_outline.`,
    );
  }
  return (document.content ?? []).slice(range.start + 1, range.end);
}

function withPart(
  exercise: ContentNode,
  part: ExercisePart,
  next: ContentNode[],
): ContentNode {
  return {
    ...exercise,
    content: (exercise.content ?? []).map((child) =>
      child.type === PART_TYPES[part] ? { ...child, content: next } : child,
    ),
  };
}

// Le document avec ces blocs à la place de ceux du conteneur ; tout le reste, titre de
// la section compris, est rendu tel quel.
export function putBlocksIn(
  document: ContentNode,
  container: BlockContainer,
  next: ContentNode[],
): ContentNode {
  const all = document.content ?? [];
  if ('exercise' in container) {
    const exercise = exerciseOf(document, container.exercise);
    return {
      ...document,
      content: all.map((block) =>
        block === exercise ? withPart(block, container.part, next) : block,
      ),
    };
  }
  const range = sectionRange(document, container.section);
  if (!range) {
    return document;
  }
  return {
    ...document,
    content: [
      ...all.slice(0, range.start + 1),
      ...next,
      ...all.slice(range.end),
    ],
  };
}
