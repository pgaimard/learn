import { Injectable } from '@nestjs/common';
import {
  type PaperPart,
  type PaperReading,
  PapersService,
} from '../assessments/papers/papers.service.js';
import type { ContentNode } from '../courses/content/content-node.js';
import { contentToMarkdown } from '../courses/content/content-to-markdown.js';
import { exerciseTargetsOf } from '../courses/content/exercise-targets.js';
import type { QuizAnswers } from '../exercises/exercise-attempt.entity.js';
import { answerMarkdown, quizMarkdown } from './answer-reader.service.js';
import type { MarkdownReading } from './reference-reader.service.js';

interface Written {
  markdown: string;
  losses: string[];
}

function written(title: string, { markdown, losses }: Written): Written {
  return { markdown: `### ${title}\n\n${markdown.trim()}`, losses };
}

function documentOf(node: ContentNode | undefined): Written {
  return contentToMarkdown({ type: 'doc', content: node?.content ?? [] });
}

// Énoncé, corrigé et réponse d'un exercice ; questions et cases cochées d'un QCM.
function partMarkdown(part: PaperPart, block: ContentNode): Written[] {
  if (part.kind === 'quiz') {
    const checked = (part.answer as QuizAnswers | null)?.checked ?? [];
    return [{ markdown: quizMarkdown(block, checked), losses: [] }];
  }
  const answer = part.correction ?? (part.answer as ContentNode | null);
  return [
    written('Énoncé', documentOf(block.content?.[0])),
    written('Corrigé', documentOf(block.content?.[1])),
    written(
      'Réponse',
      answer
        ? answerMarkdown(answer)
        : { markdown: 'Sans réponse.', losses: [] },
    ),
  ];
}

// Ce que l'IA lit de la copie d'un test. Les réponses ne se modifient pas ici : la
// correction passe par PaperWriterService.
@Injectable()
export class PaperReaderService {
  constructor(private readonly papers: PapersService) {}

  async read(id: number): Promise<MarkdownReading> {
    const paper = await this.papers.findOne(id, { withSolutions: true });
    const blocks = new Map(
      exerciseTargetsOf(paper.content).map(({ key, block }) => [key, block]),
    );
    const losses = new Set<string>();
    const sections = paper.parts.map((part) => {
      const block = blocks.get(part.key) ?? { type: part.kind };
      const texts = partMarkdown(part, block);
      texts.forEach((text) => text.losses.forEach((loss) => losses.add(loss)));
      return [
        `## ${part.key} — ${part.title || 'Sans titre'}`,
        ...texts.map((text) => text.markdown.trim()),
      ].join('\n\n');
    });
    return {
      about: { ...this.about(paper), losses: [...losses] },
      markdown: `${sections.join('\n\n')}\n`,
    };
  }

  private about(paper: PaperReading): object {
    return {
      paper: paper.id,
      test: paper.assessment.id,
      title: paper.assessment.title,
      ue: paper.assessment.ue.code,
      state: paper.submittedAt === null ? 'draft' : 'submitted',
      startedAt: paper.startedAt.toISOString(),
      submittedAt: paper.submittedAt?.toISOString() ?? null,
      grade: paper.grade,
      exam: paper.clock,
      parts: paper.parts.map(({ key, kind, title, points, score }) => ({
        key,
        kind,
        title,
        points,
        score,
      })),
      comment: paper.comment ? documentOf(paper.comment).markdown.trim() : null,
    };
  }
}
