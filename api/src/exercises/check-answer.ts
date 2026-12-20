import { BadRequestException } from '@nestjs/common';
import { ContentNode } from '../courses/content/content-node.js';
import {
  ContentRules,
  validateContent,
} from '../courses/content/validate-content.js';

const MAX_ANSWER_LENGTH = 200_000;
const MAX_QUIZ_QUESTIONS = 50;
const MAX_QUIZ_CHOICES = 10;

// Cases cochées d'un QCM : une liste par question, un booléen par choix, rien d'autre.
export function checkBoxes(checked: unknown): boolean[][] {
  const isValid =
    Array.isArray(checked) &&
    checked.length <= MAX_QUIZ_QUESTIONS &&
    checked.every(
      (question) =>
        Array.isArray(question) &&
        question.length <= MAX_QUIZ_CHOICES &&
        question.every((box) => typeof box === 'boolean'),
    );
  if (!isValid) {
    throw new BadRequestException(
      'Les cases cochées sont une liste de booléens par question.',
    );
  }
  return checked as boolean[][];
}

// La réponse est un contenu comme celui d'un cours, traité comme hostile.
export function checkAnswer(
  answer: unknown,
  rules: ContentRules = {},
): ContentNode {
  const errors = validateContent(answer, rules);
  if (errors.length > 0) {
    throw new BadRequestException(errors);
  }
  if (JSON.stringify(answer).length > MAX_ANSWER_LENGTH) {
    throw new BadRequestException('La réponse est trop longue.');
  }
  return answer as ContentNode;
}
