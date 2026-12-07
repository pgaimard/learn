import { ContentNode } from '../courses/content/content-node.js';
import { AiCorrectionError, applyAiCorrection } from './ai-correction.js';

function paragraph(...content: ContentNode[]): ContentNode {
  return { type: 'paragraph', content };
}

function text(value: string, ...marks: string[]): ContentNode {
  return marks.length > 0
    ? { type: 'text', text: value, marks: marks.map((type) => ({ type })) }
    : { type: 'text', text: value };
}

function correction(value: string, author?: string): ContentNode {
  return {
    type: 'correction',
    ...(author ? { attrs: { author } } : {}),
    content: [paragraph(text(value))],
  };
}

function doc(...content: ContentNode[]): ContentNode {
  return { type: 'doc', content };
}

describe('applyAiCorrection', () => {
  it('place les blocs de correction après le bloc désigné de la réponse', () => {
    const answer = doc(paragraph(text('Un')), paragraph(text('Deux')));

    const corrected = applyAiCorrection(answer, {
      blocks: [
        { after: 2, content: [paragraph(text('Sur deux'))] },
        { after: 1, content: [paragraph(text('Sur un'))] },
      ],
      mistakes: [],
    });

    expect(corrected).toEqual(
      doc(
        paragraph(text('Un')),
        correction('Sur un', 'ai'),
        paragraph(text('Deux')),
        correction('Sur deux', 'ai'),
      ),
    );
  });

  it('remplace ses blocs précédents et garde ceux de l’utilisateur', () => {
    const already = doc(
      paragraph(text('Un')),
      correction('De moi'),
      correction('Ancienne', 'ai'),
      paragraph(text('Deux')),
    );

    const corrected = applyAiCorrection(already, {
      blocks: [{ after: 1, content: [paragraph(text('Nouvelle'))] }],
      mistakes: [],
    });

    expect(corrected).toEqual(
      doc(
        paragraph(text('Un')),
        correction('De moi'),
        correction('Nouvelle', 'ai'),
        paragraph(text('Deux')),
      ),
    );
  });

  it('marque un passage, même à cheval sur deux mises en forme', () => {
    const answer = doc(
      paragraph(text('Un '), text('programme', 'bold'), text(' lancé')),
    );

    const corrected = applyAiCorrection(answer, {
      blocks: [],
      mistakes: [
        { quote: 'gramme lan', style: 'underline' },
        { quote: 'Un', style: 'highlight' },
      ],
    });

    expect(corrected).toEqual(
      doc(
        paragraph(
          text('Un', 'highlight'),
          text(' '),
          text('pro', 'bold'),
          text('gramme', 'bold', 'mistake'),
          text(' lan', 'mistake'),
          text('cé'),
        ),
      ),
    );
  });

  it('cherche le passage dans les listes et les tableaux, pas dans une correction', () => {
    const answer = doc(correction('faux'), {
      type: 'bulletList',
      content: [{ type: 'listItem', content: [paragraph(text('faux'))] }],
    });

    const corrected = applyAiCorrection(answer, {
      blocks: [],
      mistakes: [{ quote: 'faux', style: 'underline' }],
    });

    expect(corrected.content?.[0]).toEqual(correction('faux'));
    expect(JSON.stringify(corrected.content?.[1])).toContain('mistake');
  });

  it('refuse un bloc qui n’existe pas ou un passage introuvable', () => {
    const answer = doc(paragraph(text('Un')), correction('De moi'));

    expect(() =>
      applyAiCorrection(answer, {
        blocks: [{ after: 2, content: [paragraph(text('x'))] }],
        mistakes: [],
      }),
    ).toThrow(AiCorrectionError);
    expect(() =>
      applyAiCorrection(answer, {
        blocks: [],
        mistakes: [{ quote: 'De moi', style: 'underline' }],
      }),
    ).toThrow(AiCorrectionError);
  });
});
