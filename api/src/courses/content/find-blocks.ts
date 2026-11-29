import { BlockContainer, blocksIn, EXERCISE_PARTS } from './content-blocks.js';
import { ContentNode } from './content-node.js';
import { plainText } from './inline-to-markdown.js';

// Bloc trouvé, avec son rang dans le conteneur où il se retouche.
export interface FoundBlock {
  rank: number;
  block: ContentNode;
}

// Conteneur où des blocs ont été trouvés : la section la plus proche, ou l'énoncé ou le
// corrigé d'un exercice.
export interface FoundPlace {
  container: BlockContainer;
  title: string;
  found: FoundBlock[];
}

export interface BlockSearchResult {
  places: FoundPlace[];
  // Blocs trouvés avant le premier titre : aucune section ne permet de les désigner.
  outside: number;
}

function stringOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function matchesIn(
  blocks: ContentNode[],
  matches: (block: ContentNode) => boolean,
): FoundBlock[] {
  return blocks
    .map((block, index) => ({ rank: index + 1, block }))
    .filter(({ block }) => matches(block));
}

function inExercise(
  document: ContentNode,
  exercise: ContentNode,
  matches: (block: ContentNode) => boolean,
): FoundPlace[] {
  const key = stringOf(exercise.attrs?.['key']);
  const title = stringOf(exercise.attrs?.['title']);
  return EXERCISE_PARTS.map((part) => {
    const container = { exercise: key, part };
    const found = matchesIn(blocksIn(document, container), matches);
    return { container, title, found };
  }).filter((place) => place.found.length > 0);
}

// Cherche dans tout un document les blocs qui répondent au critère. Chacun est rangé
// sous sa section la plus proche, avec le rang qu'il y a : celui qu'attend une retouche.
export function findBlocks(
  document: ContentNode,
  matches: (block: ContentNode) => boolean,
): BlockSearchResult {
  const places: FoundPlace[] = [];
  let current: FoundPlace | null = null;
  let heading = -1;
  let outside = 0;
  for (const [index, block] of (document.content ?? []).entries()) {
    if (block.type === 'heading') {
      heading = index;
      current = {
        container: { section: stringOf(block.attrs?.['id']) },
        title: plainText(block).trim(),
        found: [],
      };
      places.push(current);
    } else if (block.type === 'exercise') {
      places.push(...inExercise(document, block, matches));
    } else if (matches(block)) {
      if (current) {
        current.found.push({ rank: index - heading, block });
      } else {
        outside += 1;
      }
    }
  }
  return { places: places.filter((place) => place.found.length > 0), outside };
}
