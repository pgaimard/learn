import { markdownToContent } from '../import/markdown-to-content.js';
import { keyExercises } from '../import/exercise-from-blocks.js';
import { blocksIn, fingerprintOf, isStructural } from './content-blocks.js';
import { ContentNode } from './content-node.js';
import { outlineOf } from './content-outline.js';
import { ensureHeadingIds } from './heading-ids.js';
import { SectionEditError } from './section-edit.js';

function documentOf(markdown: string): ContentNode {
  const document = markdownToContent(markdown).document;
  keyExercises(document.content ?? []);
  return ensureHeadingIds(document);
}

const course = documentOf(`## 1. Processus

Premier paragraphe.

- Prêt
- Élu

### 1.1 États

Détail.

## 2. Ordonnancement

Suite.
`);
const [first, , scheduling] = outlineOf(course).map((section) => section.id);

const exercises = documentOf(`> [!exercice] Exercice 1
>
> Énoncé.
>
> > [!corrige]
> > Premier point.
> >
> > Second point.
`);

describe('blocksIn', () => {
  it('rend le corps d’une section, sans son titre, sous-sections comprises', () => {
    expect(
      blocksIn(course, { section: first }).map((block) => block.type),
    ).toEqual(['paragraph', 'bulletList', 'heading', 'paragraph']);
    expect(blocksIn(course, { section: scheduling })).toHaveLength(1);
  });

  it('rend l’énoncé ou le corrigé d’un exercice', () => {
    const where = { exercise: 'exercice-1' };

    expect(blocksIn(exercises, { ...where, part: 'enonce' })).toHaveLength(1);
    expect(blocksIn(exercises, { ...where, part: 'corrige' })).toHaveLength(2);
  });

  it('refuse une section ou un exercice inconnus', () => {
    expect(() => blocksIn(course, { section: 'inconnue' })).toThrow(
      SectionEditError,
    );
    expect(() =>
      blocksIn(exercises, { exercise: 'inconnu', part: 'corrige' }),
    ).toThrow(SectionEditError);
  });
});

describe('fingerprintOf', () => {
  const [paragraph, list] = blocksIn(course, { section: first });

  it('distingue deux blocs et ne dépend pas de l’ordre des clés', () => {
    const reordered: ContentNode = {
      content: paragraph.content,
      type: paragraph.type,
    };

    expect(fingerprintOf(paragraph)).toMatch(/^[0-9a-f]{8}$/);
    expect(fingerprintOf(paragraph)).not.toBe(fingerprintOf(list));
    expect(fingerprintOf({ ...reordered, attrs: paragraph.attrs })).toBe(
      fingerprintOf(paragraph),
    );
  });

  it('change dès que le texte du bloc change', () => {
    const changed = documentOf('## 1. Processus\n\nPremier paragraphe !\n');
    const [other] = blocksIn(changed, {
      section: outlineOf(changed)[0].id,
    });

    expect(fingerprintOf(other)).not.toBe(fingerprintOf(paragraph));
  });
});

describe('isStructural', () => {
  it('reconnaît un titre, un exercice et un QCM', () => {
    const types = blocksIn(course, { section: first }).map(isStructural);

    expect(types).toEqual([false, false, true, false]);
    expect(isStructural((exercises.content ?? [])[0])).toBe(true);
  });
});
