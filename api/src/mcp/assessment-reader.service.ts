import { Injectable, NotFoundException } from '@nestjs/common';
import {
  type AssessmentReading,
  AssessmentsService,
} from '../assessments/assessments.service.js';
import { contentToMarkdown } from '../courses/content/content-to-markdown.js';
import type { MarkdownReading } from './reference-reader.service.js';

// Ce qui situe un test : son UE, et les points de chaque QCM et de chaque exercice.
export function assessmentSheet({
  id,
  title,
  ue,
  createdAt,
  parts,
}: AssessmentReading): object {
  return {
    test: id,
    ue: ue.code,
    title,
    createdAt: createdAt.toISOString(),
    parts,
    totalPoints: parts.reduce((total, part) => total + part.points, 0),
  };
}

// Ce que l'IA lit des tests d'une UE.
@Injectable()
export class AssessmentReaderService {
  constructor(private readonly assessments: AssessmentsService) {}

  async list(ueCode: string): Promise<object[]> {
    const tests = await this.assessments.findAllByUe(ueCode);
    return tests.map(({ id, ...test }) => ({ test: id, ...test }));
  }

  async read(id: number): Promise<MarkdownReading> {
    const assessment = await this.assessments.findOne(id);
    if (assessment.content === null) {
      throw new NotFoundException(
        'Ce test n’a pas encore de contenu : il se pose avec set_test_content.',
      );
    }
    const { markdown, losses } = contentToMarkdown(assessment.content);
    return { about: { ...assessmentSheet(assessment), losses }, markdown };
  }
}
