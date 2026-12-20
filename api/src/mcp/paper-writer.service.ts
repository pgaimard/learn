import { BadRequestException, Injectable } from '@nestjs/common';
import {
  type PaperPart,
  PapersService,
} from '../assessments/papers/papers.service.js';
import type { ContentNode } from '../courses/content/content-node.js';
import {
  correctedAnswer,
  type CorrectionInput,
} from './answer-writer.service.js';
import { blocksOf } from './course-writer.service.js';
import { PaperReaderService } from './paper-reader.service.js';
import type { MarkdownReading } from './reference-reader.service.js';

export interface PartCorrectionInput extends CorrectionInput {
  key: string;
  // Points obtenus ; absents, ceux en place sont gardés.
  points?: number;
}

export interface PaperCorrectionInput {
  answers?: PartCorrectionInput[];
  // Commentaire d'ensemble, en Markdown ; absent, celui en place est gardé.
  comment?: string;
}

// Correction par l'IA d'une copie rendue : des annotations et des points sur ses exercices, un
// commentaire d'ensemble. Les réponses ne changent pas : les protections sont celles de
// PapersService.correct.
@Injectable()
export class PaperWriterService {
  constructor(
    private readonly papers: PapersService,
    private readonly reader: PaperReaderService,
  ) {}

  async correct(
    id: number,
    { answers = [], comment }: PaperCorrectionInput,
  ): Promise<MarkdownReading> {
    if (answers.length === 0 && comment === undefined) {
      throw new BadRequestException(
        'Rien à faire : donner des réponses à corriger ou un commentaire.',
      );
    }
    const { parts } = await this.papers.findOne(id);
    await this.papers.correct(id, {
      answers: answers.map(({ key, points, ...input }) => ({
        key,
        score: points,
        correction: this.correction(
          parts.find((part) => part.key === key),
          input,
        ),
      })),
      comment:
        comment === undefined
          ? undefined
          : { type: 'doc', content: blocksOf(comment) },
    });
    return this.reader.read(id);
  }

  // Réponse annotée ; rien quand il n'y a que des points à donner. Une clé inconnue et un QCM
  // sont refusés ensuite, par PapersService.
  private correction(
    part: PaperPart | undefined,
    input: CorrectionInput,
  ): ContentNode | undefined {
    const count =
      (input.corrections?.length ?? 0) + (input.mistakes?.length ?? 0);
    if (count === 0 || part?.kind !== 'exercise') {
      return undefined;
    }
    if (part.answer === null) {
      throw new BadRequestException(
        `L’exercice « ${part.key} » est sans réponse : il ne reçoit que des points.`,
      );
    }
    return correctedAnswer(
      part.correction ?? (part.answer as ContentNode),
      input,
    );
  }
}
