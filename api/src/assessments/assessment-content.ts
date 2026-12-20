import { BadRequestException } from '@nestjs/common';
import { ContentNode } from '../courses/content/content-node.js';
import { exerciseTargetsOf } from '../courses/content/exercise-targets.js';
import { ensureHeadingIds } from '../courses/content/heading-ids.js';
import { validateContent } from '../courses/content/validate-content.js';

// QCM ou exercice d'un test, avec ses points.
export interface AssessmentPart {
  key: string;
  kind: 'exercise' | 'quiz';
  title: string;
  points: number;
}

// Contenu d'un test et points de ses QCM et de ses exercices, dans leur ordre.
export interface AssessmentContentInput {
  content: ContentNode;
  points: number[];
}

const MAX_POINTS = 100;

function isValidPoints(points: number): boolean {
  return points > 0 && points <= MAX_POINTS && Number.isInteger(points * 4);
}

export function partsOf(
  content: ContentNode | null,
  points: Record<string, number> | null,
): AssessmentPart[] {
  return exerciseTargetsOf(content).map(({ key, kind, title }) => ({
    key,
    kind,
    title,
    points: points?.[key] ?? 0,
  }));
}

// Vérifie le contenu d'un test, traité comme hostile, et range les points par clé.
export function checkAssessmentContent(input: AssessmentContentInput): {
  content: ContentNode;
  points: Record<string, number>;
} {
  const errors = validateContent(input.content, { exercises: true });
  if (errors.length > 0) {
    throw new BadRequestException(errors);
  }
  const targets = exerciseTargetsOf(input.content);
  if (targets.length === 0) {
    throw new BadRequestException(
      'Un test contient au moins un QCM ou un exercice.',
    );
  }
  // Le rang d'un QCM fait sa clé : un exercice intitulé « QCM 1 » aurait la même.
  if (new Set(targets.map(({ key }) => key)).size !== targets.length) {
    throw new BadRequestException(
      'Deux parties du test ont la même clé : donnez à chaque exercice un titre différent, qui ne soit pas « QCM 1 ».',
    );
  }
  if (input.points.length !== targets.length) {
    throw new BadRequestException(
      `Le test a ${targets.length} QCM et exercices, et ${input.points.length} valeurs de points : il en faut une pour chacun, dans leur ordre.`,
    );
  }
  if (!input.points.every(isValidPoints)) {
    throw new BadRequestException(
      `Les points vont de 0,25 à ${MAX_POINTS}, au quart de point.`,
    );
  }
  return {
    content: ensureHeadingIds(input.content),
    points: Object.fromEntries(
      targets.map(({ key }, index) => [key, input.points[index]]),
    ),
  };
}

// Le contenu sans ce qui donne les réponses : ni bonnes réponses, ni explications, ni
// corrigés. C'est ce que voit celui qui passe le test.
export function subjectOf(node: ContentNode): ContentNode {
  if (node.type === 'quizChoice') {
    return { ...node, attrs: { ...node.attrs, correct: false } };
  }
  if (node.type === 'quizExplanation' || node.type === 'exerciseSolution') {
    return { ...node, content: [{ type: 'paragraph' }] };
  }
  return node.content
    ? { ...node, content: node.content.map(subjectOf) }
    : node;
}
