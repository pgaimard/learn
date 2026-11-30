import { ContentNode } from './content-node.js';
import { extractPlainText } from './extract-plain-text.js';

describe('extractPlainText', () => {
  it('met un bloc par ligne, y compris dans les listes et les tableaux', () => {
    const text = extractPlainText({
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: '1. Processus' }],
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Un ' },
            { type: 'text', text: 'processus', marks: [{ type: 'bold' }] },
            { type: 'hardBreak' },
            { type: 'text', text: 'en exécution.' },
          ],
        },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Prêt' }],
                },
              ],
            },
          ],
        },
        { type: 'codeBlock', content: [{ type: 'text', text: 'fork();' }] },
        { type: 'paragraph' },
      ],
    });

    expect(text).toBe(
      '1. Processus\nUn processus\nen exécution.\nPrêt\nfork();',
    );
  });
  it('reprend le titre d’un QCM et le texte de ses choix', () => {
    const text = extractPlainText({
      type: 'doc',
      content: [
        {
          type: 'quiz',
          attrs: { title: 'Processus' },
          content: [
            {
              type: 'quizQuestion',
              content: [
                {
                  type: 'quizPrompt',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Vrai ?' }],
                    },
                  ],
                },
                {
                  type: 'quizChoice',
                  attrs: { correct: true },
                  content: [{ type: 'text', text: 'oui' }],
                },
              ],
            },
          ],
        },
      ],
    });

    expect(text).toBe('Processus\nVrai ?\noui');
  });
});

describe('extractPlainText, schéma', () => {
  it('donne les textes du schéma puis sa légende', () => {
    const document: ContentNode = {
      type: 'doc',
      content: [
        {
          type: 'diagram',
          attrs: {
            diagram: {
              version: 1,
              mode: 'free',
              nodes: [
                {
                  id: 'a',
                  shape: 'rectangle',
                  x: 0,
                  y: 0,
                  width: 100,
                  height: 50,
                  text: 'Routeur',
                },
              ],
              edges: [],
            },
          },
          content: [{ type: 'text', text: 'Figure 1 : le réseau' }],
        },
      ],
    };

    expect(extractPlainText(document)).toBe('Routeur\nFigure 1 : le réseau');
  });
});
