import { keyExercises } from '../import/exercise-from-blocks.js';
import { markdownToContent } from '../import/markdown-to-content.js';
import { BlockEdit, editBlocks } from './block-batch.js';
import { BlockTarget, deleteBlock, replaceBlock } from './block-edit.js';
import { BlockContainer, blocksIn, fingerprintOf } from './content-blocks.js';
import { ContentNode } from './content-node.js';
import { outlineOf } from './content-outline.js';
import { contentToMarkdown } from './content-to-markdown.js';
import { ensureHeadingIds } from './heading-ids.js';
import { SectionEditError } from './section-edit.js';

function documentOf(markdown: string): ContentNode {
  const document = markdownToContent(markdown).document;
  keyExercises(document.content ?? []);
  return ensureHeadingIds(document);
}

function blocksOf(markdown: string): ContentNode[] {
  return markdownToContent(markdown).document.content ?? [];
}

const COURSE = `## 1. Processus

Un.

Deux.

### 1.1 États

Trois.

Quatre.

## 2. Ordonnancement

Cinq.
`;
const course = documentOf(COURSE);
const [first, states, scheduling] = outlineOf(course).map(({ id }) => id);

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

// Bloc d'un conteneur, désigné comme le ferait une lecture.
function at(
  document: ContentNode,
  container: BlockContainer,
  rank: number,
): BlockTarget {
  const block = blocksIn(document, container)[rank - 1];
  return { rank, fingerprint: fingerprintOf(block) };
}

function markdownOf(document: ContentNode): string {
  return contentToMarkdown(document).markdown;
}

describe('editBlocks', () => {
  it('applique plusieurs retouches avec les rangs lus avant le lot', () => {
    const whole = { section: first };
    const edits: BlockEdit[] = [
      { op: 'delete', container: whole, target: at(course, whole, 1) },
      {
        op: 'replace',
        container: { section: states },
        target: at(course, { section: states }, 2),
        blocks: blocksOf('Quatre bis.\n'),
      },
      {
        op: 'insert',
        container: { section: scheduling },
        blocks: blocksOf('Avant cinq.\n'),
      },
      {
        op: 'insert',
        container: whole,
        after: at(course, whole, 2),
        blocks: blocksOf('Après deux.\n'),
      },
    ];

    expect(markdownOf(editBlocks(course, edits))).toBe(
      COURSE.replace('Un.\n\n', '')
        .replace('Deux.\n', 'Deux.\n\nAprès deux.\n')
        .replace('Quatre.', 'Quatre bis.')
        .replace('Cinq.', 'Avant cinq.\n\nCinq.'),
    );
  });

  it('vaut une retouche seule quand le lot n’en a qu’une', () => {
    const container = { section: states };
    const target = at(course, container, 1);
    const blocks = blocksOf('Trois bis.\n');

    expect(
      editBlocks(course, [{ op: 'replace', container, target, blocks }]),
    ).toEqual(replaceBlock(course, container, target, blocks));
    expect(editBlocks(course, [{ op: 'delete', container, target }])).toEqual(
      deleteBlock(course, container, target),
    );
  });

  it('insère à la place d’un bloc supprimé, dans l’ordre des opérations', () => {
    const container = { section: scheduling };
    const target = at(course, container, 1);

    const edited = editBlocks(course, [
      { op: 'insert', container, after: target, blocks: blocksOf('A.\n') },
      { op: 'delete', container, target },
      { op: 'insert', container, after: target, blocks: blocksOf('B.\n') },
    ]);

    expect(markdownOf(edited)).toBe(COURSE.replace('Cinq.', 'A.\n\nB.'));
  });

  it('retouche le corrigé d’un exercice, et lui garde un paragraphe s’il est vidé', () => {
    const emptied = editBlocks(exercises, [
      { op: 'delete', container: solution, target: at(exercises, solution, 1) },
      { op: 'delete', container: solution, target: at(exercises, solution, 2) },
    ]);

    expect(blocksIn(emptied, solution)).toEqual([{ type: 'paragraph' }]);
    expect(blocksIn(emptied, { ...solution, part: 'enonce' })).toEqual(
      blocksIn(exercises, { ...solution, part: 'enonce' }),
    );
  });

  it('refuse tout le lot en nommant l’opération fautive', () => {
    const container = { section: first };
    const good = at(course, container, 1);
    const attempts: [BlockEdit[], RegExp][] = [
      [
        [
          { op: 'delete', container, target: good },
          {
            op: 'delete',
            container,
            target: { rank: 2, fingerprint: '00000000' },
          },
        ],
        /^Opération 2 : L’empreinte « 00000000 »/,
      ],
      [
        [
          { op: 'delete', container, target: good },
          {
            op: 'replace',
            container,
            target: good,
            blocks: blocksOf('Autre.\n'),
          },
        ],
        /^Opération 2 : ce bloc est déjà visé par l’opération 1\.$/,
      ],
      [
        [{ op: 'delete', container, target: at(course, container, 3) }],
        /^Opération 1 : Un titre, un QCM ou un exercice/,
      ],
      [
        [
          {
            op: 'insert',
            container,
            blocks: blocksOf('## Titre\n'),
          },
        ],
        /^Opération 1 : Le Markdown d’un bloc/,
      ],
      [
        [
          {
            op: 'delete',
            container: { ...solution, part: 'enonce' },
            target: at(exercises, { ...solution, part: 'enonce' }, 1),
          },
        ],
        /^Opération 1 : un exercice garde un énoncé/,
      ],
    ];

    for (const [edits, message] of attempts) {
      const document = edits.some(({ container: c }) => 'exercise' in c)
        ? exercises
        : course;
      expect(() => editBlocks(document, edits)).toThrow(SectionEditError);
      expect(() => editBlocks(document, edits)).toThrow(message);
    }
  });

  it('voit qu’une section et sa sous-section visent le même bloc', () => {
    const inWhole = at(course, { section: first }, 4);
    const inStates = at(course, { section: states }, 1);

    expect(inWhole.fingerprint).toBe(inStates.fingerprint);
    expect(() =>
      editBlocks(course, [
        { op: 'delete', container: { section: first }, target: inWhole },
        { op: 'delete', container: { section: states }, target: inStates },
      ]),
    ).toThrow(/déjà visé par l’opération 1/);
  });
});
