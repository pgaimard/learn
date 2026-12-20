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
  durationMinutes,
  parts,
}: AssessmentReading): object {
  return {
    test: id,
    ue: ue.code,
    title,
    createdAt: createdAt.toISOString(),
    kind: durationMinutes === null ? 'training' : 'exam',
    durationMinutes,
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
    return tests.map(({ id, lastPaper, ...test }) => ({
      test: id,
      ...test,
      lastPaper: lastPaper && {
        paper: lastPaper.id,
        submittedAt: lastPaper.submittedAt,
        grade: lastPaper.grade,
      },
    }));
  }

  async read(id: number): Promise<MarkdownReading> {
    const assessment = await this.assessments.findOne(id);
    const { papers } = await this.assessments.findDetails(id);
    if (assessment.content === null) {
      throw new NotFoundException(
        'Ce test n’a pas encore de contenu : il se pose avec set_test_content.',
      );
    }
    const { markdown, losses } = contentToMarkdown(assessment.content);
    return {
      about: {
        ...assessmentSheet(assessment),
        papers: papers.map(({ id: paper, ...summary }) => ({
          paper,
          ...summary,
        })),
        losses,
      },
      markdown,
    };
  }
}
