import { keyExercises } from '../import/exercise-from-blocks.js';
import { markdownToContent } from '../import/markdown-to-content.js';
import {
  BlockTarget,
  deleteBlock,
  insertBlocks,
  replaceBlock,
} from './block-edit.js';
import { BlockContainer, blocksIn, fingerprintOf } from './content-blocks.js';
import { ContentNode } from './content-node.js';
import { outlineOf } from './content-outline.js';
import { contentToMarkdown } from './content-to-markdown.js';
import { ensureHeadingIds } from './heading-ids.js';
import { SectionEditError } from './section-edit.js';

function blocks(markdown: string): ContentNode[] {
  return markdownToContent(markdown).document.content ?? [];
}

function documentOf(markdown: string): ContentNode {
  const document = markdownToContent(markdown).document;
  keyExercises(document.content ?? []);
  return ensureHeadingIds(document);
}

function markdownOf(document: ContentNode): string {
  return contentToMarkdown(document).markdown;
}

const course = documentOf(`## 1. Processus

Premier paragraphe.

Second paragraphe.

### 1.1 États

Détail.

## 2. Ordonnancement

Suite.
`);
const [first, , scheduling] = outlineOf(course).map((section) => section.id);
const section: BlockContainer = { section: first };

const exercises = documentOf(`> [!exercice] Exercice 1
>
> Énoncé.
>
> > [!corrige]
> > Premier point.
> >
> > Second point.
`);
const solution: BlockContainer = { exercise: 'exercice-1', part: 'corrige' };
const statement: BlockContainer = { exercise: 'exercice-1', part: 'enonce' };

function target(
  document: ContentNode,
  container: BlockContainer,
  rank: number,
): BlockTarget {
  return {
    rank,
    fingerprint: fingerprintOf(blocksIn(document, container)[rank - 1]),
  };
}

describe('replaceBlock', () => {
  it('remplace le bloc visé et rend les autres tels quels', () => {
    const edited = replaceBlock(
      course,
      section,
      target(course, section, 2),
      blocks('Second paragraphe corrigé.\n\n- et une liste\n'),
    );

    expect(markdownOf(edited)).toBe(
      markdownOf(course).replace(
        'Second paragraphe.',
        'Second paragraphe corrigé.\n\n- et une liste',
      ),
    );
    expect(edited.content?.[0]).toBe(course.content?.[0]);
    expect(edited.content?.[1]).toBe(course.content?.[1]);
    expect(edited.content?.at(-1)).toBe(course.content?.at(-1));
  });

  it('remplace un bloc du corrigé sans toucher à l’énoncé', () => {
    const edited = replaceBlock(
      exercises,
      solution,
      target(exercises, solution, 1),
      blocks('Premier point, corrigé.\n'),
    );

    expect(markdownOf(edited)).toBe(
      markdownOf(exercises).replace(
        'Premier point.',
        'Premier point, corrigé.',
      ),
    );
    expect(blocksIn(edited, statement)).toBe(blocksIn(exercises, statement));
  });

  it('refuse une empreinte qui n’est pas celle du bloc, ou un rang absent', () => {
    const wrong = {
      rank: 1,
      fingerprint: target(course, section, 2).fingerprint,
    };
    const text = blocks('Autre.\n');

    expect(() => replaceBlock(course, section, wrong, text)).toThrow(
      'L’empreinte',
    );
    expect(() =>
      replaceBlock(course, section, { ...wrong, rank: 9 }, text),
    ).toThrow('Il n’y a pas de bloc 9 ici : 4 bloc(s).');
    expect(() =>
      replaceBlock(course, section, { ...wrong, rank: 0 }, text),
    ).toThrow(SectionEditError);
  });

  it('refuse de toucher à un titre, ou de poser un titre, un exercice ou rien', () => {
    const heading = target(course, section, 3);
    const paragraph = target(course, section, 1);

    expect(() =>
      replaceBlock(course, section, heading, blocks('Texte.\n')),
    ).toThrow('ne se retouche pas comme un bloc');
    expect(() =>
      replaceBlock(course, section, paragraph, blocks('### Titre\n')),
    ).toThrow('ni titre, ni QCM, ni exercice');
    expect(() =>
      replaceBlock(
        course,
        section,
        paragraph,
        blocks('> [!exercice] Autre\n>\n> Énoncé.\n'),
      ),
    ).toThrow('ni titre, ni QCM, ni exercice');
    expect(() => replaceBlock(course, section, paragraph, [])).toThrow(
      'aucun bloc',
    );
  });
});

describe('insertBlocks', () => {
  it('insère après un bloc, ou en tête juste après le titre', () => {
    const added = blocks('Ajout.\n');
    const after = insertBlocks(
      course,
      section,
      added,
      target(course, section, 1),
    );
    const head = insertBlocks(course, { section: scheduling }, added);

    expect(markdownOf(after)).toBe(
      markdownOf(course).replace(
        'Premier paragraphe.',
        'Premier paragraphe.\n\nAjout.',
      ),
    );
    expect(markdownOf(head)).toBe(
      markdownOf(course).replace('Suite.', 'Ajout.\n\nSuite.'),
    );
  });

  it('insère après un sous-titre, mais refuse une empreinte fausse', () => {
    const added = blocks('Ajout.\n');
    const heading = target(course, section, 3);

    expect(markdownOf(insertBlocks(course, section, added, heading))).toContain(
      '### 1.1 États\n\nAjout.\n\nDétail.',
    );
    expect(() =>
      insertBlocks(course, section, added, { ...heading, rank: 1 }),
    ).toThrow('L’empreinte');
  });
});

describe('deleteBlock', () => {
  it('supprime le bloc visé seulement', () => {
    const edited = deleteBlock(course, section, target(course, section, 2));

    expect(markdownOf(edited)).toBe(
      markdownOf(course).replace('Second paragraphe.\n\n', ''),
    );
  });

  it('laisse une section vide sous son titre', () => {
    const container = { section: scheduling };
    const edited = deleteBlock(course, container, target(course, container, 1));

    expect(blocksIn(edited, container)).toEqual([]);
    expect(outlineOf(edited)).toEqual(outlineOf(course));
  });

  it('refuse de supprimer un titre', () => {
    expect(() =>
      deleteBlock(course, section, target(course, section, 3)),
    ).toThrow('ne se retouche pas comme un bloc');
  });

  it('vide un corrigé en y laissant un paragraphe, mais ne vide pas un énoncé', () => {
    const once = deleteBlock(
      exercises,
      solution,
      target(exercises, solution, 1),
    );
    const emptied = deleteBlock(once, solution, target(once, solution, 1));

    expect(blocksIn(emptied, solution)).toEqual([{ type: 'paragraph' }]);
    expect(() =>
      deleteBlock(exercises, statement, target(exercises, statement, 1)),
    ).toThrow('Un exercice garde un énoncé');
  });
});
