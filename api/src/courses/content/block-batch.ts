import {
  assertOrdinary,
  BlockTarget,
  editableIndexOf,
  EMPTY_PARAGRAPH,
  indexOf,
} from './block-edit.js';
import { BlockContainer, blocksIn, putBlocksIn } from './content-blocks.js';
import { ContentNode } from './content-node.js';
import { sectionRange } from './content-outline.js';
import { SectionEditError } from './section-edit.js';

// Une retouche d'un lot. Les rangs sont ceux lus avant le lot : aucune retouche ne
// décale les rangs des autres.
export type BlockEdit =
  | {
      op: 'replace';
      container: BlockContainer;
      target: BlockTarget;
      blocks: ContentNode[];
    }
  | {
      op: 'insert';
      container: BlockContainer;
      after?: BlockTarget;
      blocks: ContentNode[];
    }
  | { op: 'delete'; container: BlockContainer; target: BlockTarget };

// Suite de blocs où une retouche s'applique : le premier niveau du document, ou une
// partie d'un exercice. Deux sections emboîtées partagent la même suite.
type Sequence = { exercise: string; part: 'enonce' | 'corrige' } | null;

// Retouche ramenée à une place dans sa suite, telle qu'elle était avant le lot.
interface Change {
  number: number;
  sequence: Sequence;
  // Bloc remplacé ou supprimé ; pour une insertion, bloc après lequel insérer (-1 : en tête).
  index: number;
  op: BlockEdit['op'];
  blocks: ContentNode[];
}

function keyOf(sequence: Sequence): string {
  return sequence ? `${sequence.exercise}/${sequence.part}` : '';
}

// Où commence le conteneur dans sa suite.
function offsetOf(document: ContentNode, container: BlockContainer): number {
  if ('exercise' in container) {
    return 0;
  }
  return (sectionRange(document, container.section)?.start ?? 0) + 1;
}

function resolve(
  document: ContentNode,
  edit: BlockEdit,
  number: number,
): Change {
  const { container } = edit;
  const all = blocksIn(document, container);
  const offset = offsetOf(document, container);
  const sequence = 'exercise' in container ? container : null;
  if (edit.op === 'delete') {
    const index = offset + editableIndexOf(all, edit.target);
    return { number, sequence, index, op: edit.op, blocks: [] };
  }
  const index =
    edit.op === 'replace'
      ? editableIndexOf(all, edit.target)
      : edit.after === undefined
        ? -1
        : indexOf(all, edit.after);
  assertOrdinary(edit.blocks, container);
  return {
    number,
    sequence,
    index: offset + index,
    op: edit.op,
    blocks: edit.blocks,
  };
}

// Un même bloc ne se remplace ni ne se supprime deux fois dans un lot.
function assertDistinct(changes: Change[]): void {
  const seen = new Map<string, number>();
  for (const change of changes.filter(({ op }) => op !== 'insert')) {
    const key = `${keyOf(change.sequence)}:${change.index}`;
    const other = seen.get(key);
    if (other !== undefined) {
      throw new SectionEditError(
        `Opération ${change.number} : ce bloc est déjà visé par l’opération ${other}.`,
      );
    }
    seen.set(key, change.number);
  }
}

// La suite après ses retouches. Ce qui s'insère après un bloc le suit, qu'il soit
// gardé, remplacé ou supprimé, dans l'ordre des opérations.
function applyTo(blocks: ContentNode[], changes: Change[]): ContentNode[] {
  const next: ContentNode[] = [];
  for (let index = -1; index < blocks.length; index += 1) {
    const here = changes.filter((change) => change.index === index);
    const edited = here.find(({ op }) => op !== 'insert');
    if (index >= 0) {
      next.push(...(edited ? edited.blocks : [blocks[index]]));
    }
    next.push(
      ...here.filter(({ op }) => op === 'insert').flatMap((c) => c.blocks),
    );
  }
  return next;
}

function editPart(
  document: ContentNode,
  container: NonNullable<Sequence>,
  changes: Change[],
): ContentNode {
  const next = applyTo(blocksIn(document, container), changes);
  if (next.length > 0) {
    return putBlocksIn(document, container, next);
  }
  if (container.part === 'enonce') {
    throw new SectionEditError(
      `Opération ${changes[0].number} : un exercice garde un énoncé, qui ne se vide pas.`,
    );
  }
  return putBlocksIn(document, container, [EMPTY_PARAGRAPH]);
}

function resolveAll(document: ContentNode, edits: BlockEdit[]): Change[] {
  return edits.map((edit, index) => {
    try {
      return resolve(document, edit, index + 1);
    } catch (error) {
      if (error instanceof SectionEditError) {
        throw new SectionEditError(`Opération ${index + 1} : ${error.message}`);
      }
      throw error;
    }
  });
}

// Applique toutes les retouches d'un lot, ou aucune : chacune est vérifiée sur le
// document tel qu'il a été lu, avant la première écriture.
export function editBlocks(
  document: ContentNode,
  edits: BlockEdit[],
): ContentNode {
  const changes = resolveAll(document, edits);
  assertDistinct(changes);
  const parts = new Map<string, NonNullable<Sequence>>();
  for (const { sequence } of changes) {
    if (sequence) {
      parts.set(keyOf(sequence), {
        exercise: sequence.exercise,
        part: sequence.part,
      });
    }
  }
  // Une partie d'exercice retouchée laisse l'exercice à sa place : les rangs du premier
  // niveau restent ceux du document lu.
  const withParts = [...parts.entries()].reduce(
    (current, [key, container]) =>
      editPart(
        current,
        container,
        changes.filter((change) => keyOf(change.sequence) === key),
      ),
    document,
  );
  const top = changes.filter((change) => change.sequence === null);
  return top.length === 0
    ? withParts
    : { ...withParts, content: applyTo(withParts.content ?? [], top) };
}
