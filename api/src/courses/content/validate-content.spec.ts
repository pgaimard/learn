import { readFileSync } from 'node:fs';
import { ContentNode } from './content-node.js';
import { validateContent } from './validate-content.js';

function doc(...content: ContentNode[]): ContentNode {
  return { type: 'doc', content };
}

function paragraph(text: string, marks?: ContentNode['marks']): ContentNode {
  return { type: 'paragraph', content: [{ type: 'text', text, marks }] };
}

const EXERCISES = { exercises: true };

describe('validateContent', () => {
  it('accepte le cours d’exemple partagé avec le front', () => {
    const example: unknown = JSON.parse(
      readFileSync(
        new URL(
          '../../../../contracts/course-content.example.json',
          import.meta.url,
        ),
        'utf8',
      ),
    );

    expect(validateContent(example)).toEqual([]);
  });

  it('accepte les exercices d’exemple partagés avec le front, comme exercices seulement', () => {
    const example: unknown = JSON.parse(
      readFileSync(
        new URL(
          '../../../../contracts/exercises-content.example.json',
          import.meta.url,
        ),
        'utf8',
      ),
    );

    expect(validateContent(example, { exercises: true })).toEqual([]);
    expect(validateContent(example)).toEqual([
      'Un QCM ou un exercice se place dans les exercices du cours, pas ailleurs.',
    ]);
  });

  it('accepte un document utilisant tous les blocs autorisés', () => {
    const document = doc(
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Section' }],
      },
      paragraph('Texte', [
        { type: 'bold' },
        {
          type: 'link',
          attrs: {
            href: 'https://cnam.fr',
            target: '_blank',
            rel: null,
            class: null,
          },
        },
      ]),
      {
        type: 'bulletList',
        content: [{ type: 'listItem', content: [paragraph('Un')] }],
      },
      {
        type: 'orderedList',
        attrs: { start: 1, type: null },
        content: [{ type: 'listItem', content: [paragraph('Deux')] }],
      },
      { type: 'blockquote', content: [paragraph('Citation')] },
      {
        type: 'codeBlock',
        attrs: { language: 'c' },
        content: [{ type: 'text', text: 'int main() {}' }],
      },
      {
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [
              {
                type: 'tableHeader',
                attrs: { colspan: 1, rowspan: 1, colwidth: null },
                content: [paragraph('En-tête')],
              },
              {
                type: 'tableCell',
                attrs: { colspan: 1, rowspan: 1, colwidth: [120] },
                content: [paragraph('Cellule')],
              },
            ],
          },
        ],
      },
      { type: 'horizontalRule' },
      { type: 'paragraph' },
    );

    expect(validateContent(document)).toEqual([]);
  });

  it('refuse ce qui n’est pas un document', () => {
    expect(validateContent('<script>')).toEqual([
      'Le contenu doit être un document de l’éditeur.',
    ]);
    expect(validateContent({ type: 'paragraph' })).toHaveLength(1);
  });

  it('refuse un bloc inconnu', () => {
    const errors = validateContent(
      doc({ type: 'iframe', attrs: { src: 'https://x' } }),
    );

    expect(errors).toEqual(['Bloc non autorisé : « iframe ».']);
  });

  it('refuse un schéma dont le dessin sort du format', () => {
    const errors = validateContent(
      doc({
        type: 'diagram',
        attrs: {
          diagram: {
            version: 1,
            mode: 'free',
            nodes: [{ id: 'a' }],
            edges: [],
          },
        },
      }),
    );

    expect(errors).toEqual([
      'Valeur non autorisée pour « diagram » sur « diagram ».',
    ]);
  });

  it('refuse un bloc mal placé', () => {
    const errors = validateContent(
      doc({ type: 'listItem', content: [paragraph('x')] }),
    );

    expect(errors).toEqual([
      'Le bloc « listItem » n’est pas autorisé dans « doc ».',
    ]);
  });

  it('refuse un attribut inconnu', () => {
    const errors = validateContent(
      doc({ type: 'heading', attrs: { level: 2, onclick: 'alert(1)' } }),
    );

    expect(errors).toEqual([
      'Attribut non autorisé sur « heading » : « onclick ».',
    ]);
  });

  it('réserve le titre de niveau 1 au titre du cours', () => {
    const errors = validateContent(
      doc({ type: 'heading', attrs: { level: 1 } }),
    );

    expect(errors).toEqual([
      'Valeur non autorisée pour « level » sur « heading ».',
    ]);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,x',
    ' javascript:alert(1)',
    'vbscript:x',
  ])('refuse le lien « %s »', (href) => {
    const errors = validateContent(
      doc(paragraph('x', [{ type: 'link', attrs: { href } }])),
    );

    expect(errors).toEqual([
      'Valeur non autorisée pour « href » sur « link ».',
    ]);
  });

  it('refuse une marque inconnue', () => {
    const errors = validateContent(
      doc(paragraph('x', [{ type: 'textStyle' }])),
    );

    expect(errors).toEqual(['Marque non autorisée : « textStyle ».']);
  });

  it('refuse une propriété inconnue sur un bloc', () => {
    const errors = validateContent(
      doc({
        type: 'paragraph',
        html: '<img onerror=x>',
      } as unknown as ContentNode),
    );

    expect(errors).toEqual([
      'Propriété non autorisée sur « paragraph » : « html ».',
    ]);
  });

  it('refuse un type d’encadré inconnu', () => {
    const errors = validateContent(
      doc({
        type: 'callout',
        attrs: { kind: 'publicité' },
        content: [paragraph('x')],
      }),
    );

    expect(errors).toEqual([
      'Valeur non autorisée pour « kind » sur « callout ».',
    ]);
  });

  it('accepte l’alignement d’un paragraphe ou d’un titre, parmi quatre valeurs', () => {
    const aligned = (textAlign: unknown): ContentNode => ({
      type: 'paragraph',
      attrs: { textAlign },
      content: [{ type: 'text', text: 'Texte' }],
    });
    const heading: ContentNode = {
      type: 'heading',
      attrs: { level: 2, textAlign: 'center' },
      content: [{ type: 'text', text: 'Titre' }],
    };

    expect(
      validateContent(doc(heading, aligned('justify'), aligned(null))),
    ).toEqual([]);
    expect(validateContent(doc(aligned('start; color: red')))).toEqual([
      'Valeur non autorisée pour « textAlign » sur « paragraph ».',
    ]);
  });

  it('accepte l’alignement vertical d’une cellule, parmi trois valeurs', () => {
    const table = (verticalAlign: unknown): ContentNode => ({
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            {
              type: 'tableCell',
              attrs: { verticalAlign },
              content: [paragraph('a')],
            },
          ],
        },
      ],
    });

    expect(validateContent(doc(table('middle'), table(null)))).toEqual([]);
    expect(validateContent(doc(table('baseline')))).toEqual([
      'Valeur non autorisée pour « verticalAlign » sur « tableCell ».',
    ]);
  });

  describe('exercice', () => {
    const statement: ContentNode = {
      type: 'exerciseStatement',
      content: [paragraph('Calculez.')],
    };
    const solution: ContentNode = {
      type: 'exerciseSolution',
      content: [paragraph('42.')],
    };
    const exercise = (
      children: ContentNode[],
      key: unknown = 'exercice-1',
    ): ContentNode => ({
      type: 'exercise',
      attrs: { title: 'Exercice 1', key },
      content: children,
    });

    it('accepte un énoncé suivi d’un corrigé', () => {
      expect(
        validateContent(doc(exercise([statement, solution])), EXERCISES),
      ).toEqual([]);
    });

    it('refuse un exercice sans corrigé, ou dont l’ordre est inversé', () => {
      expect(validateContent(doc(exercise([statement])), EXERCISES)).toEqual([
        'Le bloc « exercise » ne peut pas être vide.',
      ]);
      expect(
        validateContent(doc(exercise([solution, statement])), EXERCISES),
      ).toEqual([
        'Le bloc « exerciseSolution » n’est pas autorisé dans « exercise ».',
        'Le bloc « exerciseStatement » n’est pas autorisé dans « exercise ».',
      ]);
    });

    it('refuse une clé mal formée, et un titre dans l’énoncé', () => {
      expect(
        validateContent(
          doc(exercise([statement, solution], 'Exercice 1')),
          EXERCISES,
        ),
      ).toEqual(['Valeur non autorisée pour « key » sur « exercise ».']);
      const heading: ContentNode = {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Question 1' }],
      };
      expect(
        validateContent(
          doc(
            exercise([
              { type: 'exerciseStatement', content: [heading] },
              solution,
            ]),
          ),
          EXERCISES,
        ),
      ).toEqual([
        'Le bloc « heading » n’est pas autorisé dans « exerciseStatement ».',
      ]);
    });

    it('n’accepte l’exercice qu’au premier niveau du document', () => {
      const callout: ContentNode = {
        type: 'callout',
        attrs: { kind: 'retenir' },
        content: [exercise([statement, solution])],
      };

      expect(validateContent(doc(callout), EXERCISES)).toEqual([
        'Le bloc « exercise » n’est pas autorisé dans « callout ».',
      ]);
    });
  });

  describe('QCM', () => {
    const choice = (correct: boolean, text = 'oui'): ContentNode => ({
      type: 'quizChoice',
      attrs: { correct },
      content: [{ type: 'text', text }],
    });
    const prompt: ContentNode = {
      type: 'quizPrompt',
      content: [paragraph('Vrai ?')],
    };
    const explanation: ContentNode = {
      type: 'quizExplanation',
      content: [{ type: 'paragraph' }],
    };
    const question = (...children: ContentNode[]): ContentNode => ({
      type: 'quizQuestion',
      content: children,
    });
    const quiz = (...questions: ContentNode[]): ContentNode => ({
      type: 'quiz',
      attrs: { title: 'Processus' },
      content: questions,
    });
    const valid = question(prompt, choice(true), choice(false), explanation);

    it('accepte une question faite d’un énoncé, de choix puis d’une explication', () => {
      expect(validateContent(doc(quiz(valid)), EXERCISES)).toEqual([]);
    });

    it('n’accepte le QCM qu’au premier niveau du document', () => {
      const callout: ContentNode = {
        type: 'callout',
        attrs: { kind: 'retenir' },
        content: [quiz(valid)],
      };

      expect(validateContent(doc(callout), EXERCISES)).toEqual([
        'Le bloc « quiz » n’est pas autorisé dans « callout ».',
      ]);
    });

    it('refuse une question sans énoncé en tête ou sans explication en fin', () => {
      expect(
        validateContent(
          doc(quiz(question(choice(true), prompt, choice(false), explanation))),
          EXERCISES,
        ),
      ).toEqual([
        'Le bloc « quizChoice » n’est pas autorisé dans « quizQuestion ».',
        'Le bloc « quizPrompt » n’est pas autorisé dans « quizQuestion ».',
      ]);
      expect(
        validateContent(
          doc(quiz(question(prompt, choice(true), explanation, choice(false)))),
          EXERCISES,
        ),
      ).toEqual([
        'Le bloc « quizExplanation » n’est pas autorisé dans « quizQuestion ».',
        'Le bloc « quizChoice » n’est pas autorisé dans « quizQuestion ».',
      ]);
    });

    it('refuse une question de moins de deux choix, et un QCM vide', () => {
      expect(
        validateContent(
          doc(quiz(question(prompt, choice(true), explanation))),
          EXERCISES,
        ),
      ).toEqual(['Le bloc « quizQuestion » ne peut pas être vide.']);
      expect(validateContent(doc(quiz()), EXERCISES)).toEqual([
        'Le bloc « quiz » ne peut pas être vide.',
      ]);
    });

    it('refuse un choix dont la bonne réponse n’est pas un booléen', () => {
      const odd: ContentNode = { ...choice(true), attrs: { correct: 'oui' } };

      expect(
        validateContent(
          doc(quiz(question(prompt, odd, choice(false), explanation))),
          EXERCISES,
        ),
      ).toEqual(['Valeur non autorisée pour « correct » sur « quizChoice ».']);
    });
  });

  describe('diaporama', () => {
    const figure: ContentNode = {
      type: 'figure',
      attrs: { src: '/api/courses/1/images/2', alt: 'État initial' },
      content: [{ type: 'text', text: 'Étape 1' }],
    };
    const slide = (...explanation: ContentNode[]): ContentNode => ({
      type: 'slide',
      content: [figure, ...explanation],
    });
    const slideshow = (...slides: ContentNode[]): ContentNode => ({
      type: 'slideshow',
      attrs: { title: 'Exécution d’une instruction' },
      content: slides,
    });

    it('accepte des étapes faites d’une image puis de paragraphes et de listes', () => {
      const list: ContentNode = {
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [paragraph('Bus d’adresses.')] },
        ],
      };

      expect(
        validateContent(
          doc(
            slideshow(slide(paragraph('Le compteur ordinal.'), list), slide()),
          ),
        ),
      ).toEqual([]);
    });

    it('n’accepte le diaporama qu’au premier niveau du document', () => {
      const callout: ContentNode = {
        type: 'callout',
        attrs: { kind: 'retenir' },
        content: [slideshow(slide())],
      };

      expect(validateContent(doc(callout))).toEqual([
        'Le bloc « slideshow » n’est pas autorisé dans « callout ».',
      ]);
    });

    it('impose une image en tête de chaque étape, et une seule', () => {
      const withoutImage: ContentNode = {
        type: 'slide',
        content: [paragraph('Texte seul.')],
      };

      expect(validateContent(doc(slideshow(withoutImage)))).toEqual([
        'Le bloc « paragraph » n’est pas autorisé dans « slide ».',
      ]);
      expect(validateContent(doc(slideshow(slide(figure))))).toEqual([
        'Le bloc « figure » n’est pas autorisé dans « slide ».',
      ]);
    });

    it('refuse un diaporama vide, ou de plus de 60 étapes', () => {
      expect(validateContent(doc(slideshow()))).toEqual([
        'Le bloc « slideshow » ne peut pas être vide.',
      ]);
      expect(
        validateContent(
          doc(slideshow(...Array.from({ length: 61 }, () => slide()))),
        ),
      ).toEqual([
        'Le bloc « slideshow » ne peut pas contenir plus de 60 éléments.',
      ]);
    });
  });

  it('refuse une liste vide', () => {
    expect(validateContent(doc({ type: 'bulletList' }))).toEqual([
      'Le bloc « bulletList » ne peut pas être vide.',
    ]);
  });

  it('refuse un document trop imbriqué', () => {
    let nested: ContentNode = paragraph('fond');
    for (let depth = 0; depth < 40; depth++) {
      nested = { type: 'blockquote', content: [nested] };
    }

    expect(validateContent(doc(nested))).toEqual([
      'Le contenu est trop volumineux ou trop imbriqué.',
    ]);
  });

  it('accepte l’épingle de la fiche de révision sur un bloc, et la refuse ailleurs', () => {
    const pinnedParagraph = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { pinned: true },
          content: [{ type: 'text', text: 'Définition clé.' }],
        },
      ],
    };
    const pinnedHeading = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2, pinned: true },
          content: [{ type: 'text', text: 'Titre' }],
        },
      ],
    };
    const wrongValue = {
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { pinned: 'oui' } }],
    };

    expect(validateContent(pinnedParagraph)).toEqual([]);
    expect(validateContent(pinnedHeading)).toEqual([
      'Attribut non autorisé sur « heading » : « pinned ».',
    ]);
    expect(validateContent(wrongValue)).toEqual([
      'Valeur non autorisée pour « pinned » sur « paragraph ».',
    ]);
  });

  it('n’accepte le bloc de correction et les marques d’erreur que dans une correction', () => {
    const corrected = doc(
      paragraph('Faux', [{ type: 'mistake' }, { type: 'highlight' }]),
      { type: 'correction', content: [paragraph('Juste')] },
    );
    const nested = doc({
      type: 'blockquote',
      content: [{ type: 'correction', content: [paragraph('Juste')] }],
    });

    expect(validateContent(corrected, { corrections: true })).toEqual([]);
    expect(validateContent(corrected)).toEqual([
      'Marque non autorisée : « mistake ».',
      'Marque non autorisée : « highlight ».',
      'Le bloc « correction » n’est pas autorisé dans « doc ».',
    ]);
    expect(validateContent(nested, { corrections: true })).toEqual([
      'Le bloc « correction » n’est pas autorisé dans « blockquote ».',
    ]);
  });
});
