import { keyExercises } from '../import/exercise-from-blocks.js';
import { markdownToContent } from '../import/markdown-to-content.js';
import { blocksIn } from './content-blocks.js';
import { ContentNode } from './content-node.js';
import { outlineOf } from './content-outline.js';
import { findBlocks } from './find-blocks.js';
import { ensureHeadingIds } from './heading-ids.js';

function documentOf(markdown: string): ContentNode {
  const document = markdownToContent(markdown).document;
  keyExercises(document.content ?? []);
  return ensureHeadingIds(document);
}

const isCallout = (block: ContentNode): boolean => block.type === 'callout';

const course = documentOf(`> [!noter]
> Avant le premier titre.

## 1. Processus

Texte.

> [!retenir]
> Premier encadré.

### 1.1 États

- Prêt

> [!attention]
> Second encadré.

## 2. Ordonnancement

Suite.
`);

const exercises = documentOf(`## Série 1

> [!exercice] Exercice 1
>
> Énoncé.
>
> > [!corrige]
> > Premier point.
> >
> > > [!retenir]
> > > À garder.
`);

describe('findBlocks', () => {
  it('range chaque bloc sous sa section la plus proche, avec son rang', () => {
    const [first, states] = outlineOf(course);

    const { places, outside } = findBlocks(course, isCallout);

    expect(outside).toBe(1);
    expect(
      places.map(({ container, title, found }) => ({
        container,
        title,
        ranks: found.map(({ rank }) => rank),
      })),
    ).toEqual([
      { container: { section: first.id }, title: first.title, ranks: [2] },
      { container: { section: states.id }, title: states.title, ranks: [2] },
    ]);
  });

  it('donne un rang qui désigne le même bloc dans son conteneur', () => {
    for (const { container, found } of findBlocks(course, isCallout).places) {
      for (const { rank, block } of found) {
        expect(blocksIn(course, container)[rank - 1]).toBe(block);
      }
    }
  });

  it('cherche dans l’énoncé et le corrigé des exercices', () => {
    const { places } = findBlocks(exercises, isCallout);

    expect(places).toHaveLength(1);
    expect(places[0]).toMatchObject({
      container: { exercise: 'exercice-1', part: 'corrige' },
      title: 'Exercice 1',
    });
    expect(places[0].found.map(({ rank }) => rank)).toEqual([2]);
  });

  it('ne rend rien quand aucun bloc ne répond', () => {
    expect(findBlocks(course, (block) => block.type === 'table')).toEqual({
      places: [],
      outside: 0,
    });
  });
});
