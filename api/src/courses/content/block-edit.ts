import {
  BlockContainer,
  blocksIn,
  fingerprintOf,
  isStructural,
  putBlocksIn,
} from './content-blocks.js';
import { ContentNode } from './content-node.js';
import { EXERCISE_BLOCKS } from './content-schema.js';
import { SectionEditError } from './section-edit.js';

// Bloc visé : son rang dans le conteneur, et l'empreinte lue avec lui.
export interface BlockTarget {
  rank: number;
  fingerprint: string;
}

export const EMPTY_PARAGRAPH: ContentNode = { type: 'paragraph' };

// Le rang seul peut être mal compté : l'empreinte prouve que le bloc visé est celui lu.
export function indexOf(blocks: ContentNode[], target: BlockTarget): number {
  const block = blocks.at(target.rank - 1);
  if (target.rank < 1 || !block) {
    throw new SectionEditError(
      `Il n’y a pas de bloc ${target.rank} ici : ${blocks.length} bloc(s). Relisez-les avec read_blocks.`,
    );
  }
  if (fingerprintOf(block) !== target.fingerprint) {
    throw new SectionEditError(
      `L’empreinte « ${target.fingerprint} » n’est pas celle du bloc ${target.rank}. Relisez les blocs avec read_blocks et redonnez le rang et l’empreinte du bloc visé.`,
    );
  }
  return target.rank - 1;
}

export function editableIndexOf(
  blocks: ContentNode[],
  target: BlockTarget,
): number {
  const index = indexOf(blocks, target);
  if (isStructural(blocks[index])) {
    throw new SectionEditError(
      'Un titre, un QCM ou un exercice ne se retouche pas comme un bloc : un titre se modifie avec sa section (replace_section), un corrigé par set_exercise_solution, et les QCM et exercices dans l’éditeur.',
    );
  }
  return index;
}

export function assertOrdinary(
  blocks: ContentNode[],
  container: BlockContainer,
): void {
  if (blocks.length === 0) {
    throw new SectionEditError('Le Markdown donné ne contient aucun bloc.');
  }
  if (blocks.some(isStructural)) {
    throw new SectionEditError(
      'Le Markdown d’un bloc ne contient ni titre, ni QCM, ni exercice : une section s’ajoute par insert_section, un QCM ou un exercice par add_exercises.',
    );
  }
  if (
    'exercise' in container &&
    blocks.some((block) => !EXERCISE_BLOCKS.includes(block.type))
  ) {
    throw new SectionEditError(
      'L’énoncé et le corrigé d’un exercice ne contiennent pas de diaporama.',
    );
  }
}

// Remplace le bloc visé par ces blocs ; ses voisins sont rendus tels quels.
export function replaceBlock(
  document: ContentNode,
  container: BlockContainer,
  target: BlockTarget,
  blocks: ContentNode[],
): ContentNode {
  const all = blocksIn(document, container);
  const index = editableIndexOf(all, target);
  assertOrdinary(blocks, container);
  return putBlocksIn(document, container, [
    ...all.slice(0, index),
    ...blocks,
    ...all.slice(index + 1),
  ]);
}

// Insère ces blocs après le bloc visé, ou en tête du conteneur.
export function insertBlocks(
  document: ContentNode,
  container: BlockContainer,
  blocks: ContentNode[],
  after?: BlockTarget,
): ContentNode {
  const all = blocksIn(document, container);
  const at = after === undefined ? 0 : indexOf(all, after) + 1;
  assertOrdinary(blocks, container);
  return putBlocksIn(document, container, [
    ...all.slice(0, at),
    ...blocks,
    ...all.slice(at),
  ]);
}

// Supprime le bloc visé. Un corrigé vidé garde le paragraphe vide où on le saisit ;
// un énoncé ne se vide pas.
export function deleteBlock(
  document: ContentNode,
  container: BlockContainer,
  target: BlockTarget,
): ContentNode {
  const all = blocksIn(document, container);
  const index = editableIndexOf(all, target);
  const rest = [...all.slice(0, index), ...all.slice(index + 1)];
  if (rest.length > 0 || 'section' in container) {
    return putBlocksIn(document, container, rest);
  }
  if (container.part === 'enonce') {
    throw new SectionEditError(
      'Un exercice garde un énoncé : remplacez ce bloc au lieu de le supprimer.',
    );
  }
  return putBlocksIn(document, container, [EMPTY_PARAGRAPH]);
}
