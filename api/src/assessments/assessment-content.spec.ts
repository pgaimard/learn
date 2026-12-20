import { BadRequestException } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { ContentNode } from '../courses/content/content-node.js';
import { checkAssessmentContent, partsOf } from './assessment-content.js';

// L'exemple partagé des exercices d'un cours : un test a le même format.
const content = JSON.parse(
  readFileSync(
    new URL(
      '../../../contracts/exercises-content.example.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as ContentNode;

function exercise(title: string, key: string): ContentNode {
  const text = [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }];
  return {
    type: 'exercise',
    attrs: { title, key },
    content: [
      { type: 'exerciseStatement', content: text },
      { type: 'exerciseSolution', content: text },
    ],
  };
}

function checking(points: number[], blocks = content.content): () => unknown {
  return () =>
    checkAssessmentContent({
      content: { type: 'doc', content: blocks },
      points,
    });
}

describe('checkAssessmentContent', () => {
  const count = partsOf(content, null).length;
  const points = Array.from({ length: count }, (_, index) => index + 0.5);

  it('range les points par clé, dans l’ordre des QCM et des exercices', () => {
    const checked = checkAssessmentContent({ content, points });

    const parts = partsOf(checked.content, checked.points);
    expect(count).toBeGreaterThan(1);
    expect(parts.map((part) => part.points)).toEqual(points);
  });

  it('refuse un nombre de points qui n’est pas celui des parties', () => {
    expect(checking(points.slice(1))).toThrow(BadRequestException);
  });

  it('refuse des points nuls, trop grands ou plus fins que le quart', () => {
    for (const wrong of [0, 101, 1.1]) {
      expect(checking([wrong, ...points.slice(1)])).toThrow(/quart de point/);
    }
  });

  it('refuse un contenu sans QCM ni exercice', () => {
    expect(checking([], [{ type: 'paragraph' }])).toThrow(/au moins un QCM/);
  });

  it('refuse un exercice dont la clé est celle d’un QCM', () => {
    const quiz = content.content?.find((block) => block.type === 'quiz');

    expect(
      checking([1, 1], [quiz as ContentNode, exercise('QCM 1', 'qcm-1')]),
    ).toThrow(/même clé/);
  });
});
