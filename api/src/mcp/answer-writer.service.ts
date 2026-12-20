import { BadRequestException, Injectable } from '@nestjs/common';
import type { ContentNode } from '../courses/content/content-node.js';
import {
  AiCorrectionError,
  applyAiCorrection,
  type MistakeStyle,
} from '../exercises/ai-correction.js';
import { ExercisesService } from '../exercises/exercises.service.js';
import { AnswerReaderService } from './answer-reader.service.js';
import { blocksOf } from './course-writer.service.js';
import type { MarkdownReading } from './reference-reader.service.js';

export interface CorrectionInput {
  corrections?: { after: number; markdown: string }[];
  mistakes?: { quote: string; style: MistakeStyle }[];
}

export interface AnswerCorrectionInput extends CorrectionInput {
  // Note sur 20 ; null la retire ; absente, la note en place est gardée.
  score?: number | null;
}

// Réponse annotée par l'IA : ses blocs de correction, écrits en Markdown, et les erreurs
// marquées. Sert aux exercices d'un cours comme à ceux d'un test.
export function correctedAnswer(
  base: ContentNode,
  { corrections = [], mistakes = [] }: CorrectionInput,
): ContentNode {
  try {
    return applyAiCorrection(base, {
      blocks: corrections.map(({ after, markdown }) => ({
        after,
        content: blocksOf(markdown),
      })),
      mistakes,
    });
  } catch (error) {
    if (error instanceof AiCorrectionError) {
      throw new BadRequestException(error.message);
    }
    throw error;
  }
}

// Correction par l'IA d'une réponse validée à un exercice : des blocs de correction, des
// erreurs marquées, une note. La réponse elle-même ne change pas : les protections sont
// celles d'ExercisesService.correct.
@Injectable()
export class AnswerWriterService {
  constructor(
    private readonly exercises: ExercisesService,
    private readonly reader: AnswerReaderService,
  ) {}

  async correct(
    attemptId: number,
    input: AnswerCorrectionInput,
  ): Promise<MarkdownReading> {
    const corrections = input.corrections ?? [];
    const mistakes = input.mistakes ?? [];
    if (
      corrections.length + mistakes.length === 0 &&
      input.score === undefined
    ) {
      throw new BadRequestException(
        'Rien à faire : donner des corrections, des erreurs ou une note.',
      );
    }
    const attempt = await this.exercises.findById(attemptId);
    if (attempt.kind !== 'exercise' || attempt.submittedAt === null) {
      throw new BadRequestException(
        'Seule une réponse validée à un exercice se corrige.',
      );
    }
    if (corrections.length + mistakes.length > 0) {
      const corrected = correctedAnswer(
        attempt.correction ?? (attempt.answer as ContentNode),
        input,
      );
      await this.exercises.correct(attemptId, {
        correction: corrected as unknown as Record<string, unknown>,
      });
    }
    if (input.score !== undefined) {
      await this.exercises.grade(attemptId, { score: input.score });
    }
    return this.reader.read(attemptId);
  }
}
