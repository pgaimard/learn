import { Injectable } from '@nestjs/common';
import type { ContentNode } from '../courses/content/content-node.js';
import { contentToMarkdown } from '../courses/content/content-to-markdown.js';
import { CoursesService } from '../courses/courses.service.js';
import type {
  ExerciseAttempt,
  QuizAnswers,
} from '../exercises/exercise-attempt.entity.js';
import {
  type AttemptRecord,
  ExercisesService,
} from '../exercises/exercises.service.js';
import type { MarkdownReading } from './reference-reader.service.js';

// Exercice ou QCM du document « Exercices », avec la clé qui rattache ses réponses. Un QCM
// est désigné par son rang parmi ceux du document : « qcm-1 », « qcm-2 »…
interface Target {
  key: string;
  kind: 'exercise' | 'quiz';
  title: string;
  block: ContentNode;
}

function targetsOf(document: ContentNode | null): Target[] {
  let quizRank = 0;
  return (document?.content ?? []).flatMap((block): Target[] => {
    const title = stringOf(block.attrs?.['title']);
    if (block.type === 'exercise') {
      return [
        { key: stringOf(block.attrs?.['key']), kind: 'exercise', title, block },
      ];
    }
    if (block.type === 'quiz') {
      quizRank++;
      return [{ key: `qcm-${quizRank}`, kind: 'quiz', title, block }];
    }
    return [];
  });
}

function stringOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function summary(attempt: AttemptRecord): object {
  return {
    id: attempt.id,
    state: attempt.submittedAt === null ? 'draft' : 'submitted',
    submittedAt: attempt.submittedAt?.toISOString() ?? null,
    updatedAt: attempt.updatedAt.toISOString(),
    score: attempt.score,
    maxScore: attempt.maxScore,
  };
}

function markdownOf(content: ContentNode[] | undefined): string {
  return contentToMarkdown({ type: 'doc', content: content ?? [] }).markdown;
}

// Un QCM tel qu'il a été rempli : chaque choix avec la case cochée ou non, et « attendu »
// sur ceux qu'il fallait cocher.
function quizMarkdown(quiz: ContentNode, checked: boolean[][]): string {
  const questions = (quiz.content ?? []).map((question, rank) => {
    const parts = question.content ?? [];
    const prompt = markdownOf(
      parts.find((part) => part.type === 'quizPrompt')?.content,
    ).trim();
    const choices = parts
      .filter((part) => part.type === 'quizChoice')
      .map((choice, index) => {
        const box = checked[rank]?.[index] === true ? '[x]' : '[ ]';
        const text = markdownOf([
          { type: 'paragraph', content: choice.content },
        ]).trim();
        const expected = choice.attrs?.['correct'] === true ? ' (attendu)' : '';
        return `- ${box} ${text}${expected}`;
      });
    return [`Question ${rank + 1}`, '', prompt, '', ...choices].join('\n');
  });
  return questions.join('\n\n');
}

// Ce que l'IA lit des réponses données aux exercices et aux QCM d'un cours. Lecture
// seule : ni les réponses ni les notes ne se modifient par le connecteur.
@Injectable()
export class AnswerReaderService {
  constructor(
    private readonly coursesService: CoursesService,
    private readonly exercises: ExercisesService,
  ) {}

  async list(courseId: number): Promise<object> {
    const course = await this.coursesService.findById(courseId);
    const targets = targetsOf(course.exercisesContent);
    const attempts = await this.exercises.history(courseId);
    const known = new Set(targets.map((target) => target.key));
    // Réponses à un exercice que le cours n'a plus : elles restent lisibles.
    const orphans = [
      ...new Set(attempts.map((attempt) => attempt.exerciseKey)),
    ].filter((key) => !known.has(key));
    const answersOf = (key: string): object[] =>
      attempts.filter((attempt) => attempt.exerciseKey === key).map(summary);
    return {
      course: course.id,
      title: course.title,
      exercises: [
        ...targets.map(({ key, kind, title }) => ({
          key,
          kind,
          title,
          answers: answersOf(key),
        })),
        ...orphans.map((key) => ({
          key,
          removed: true,
          answers: answersOf(key),
        })),
      ],
    };
  }

  async read(attemptId: number): Promise<MarkdownReading> {
    const attempt = await this.exercises.findById(attemptId);
    const course = await this.coursesService.findById(attempt.courseId);
    const target = targetsOf(course.exercisesContent).find(
      (candidate) => candidate.key === attempt.exerciseKey,
    );
    const { markdown, losses } = this.markdown(attempt, target);
    return {
      about: {
        id: attempt.id,
        course: course.id,
        exercise: attempt.exerciseKey,
        title: target?.title ?? null,
        kind: attempt.kind,
        state: attempt.submittedAt === null ? 'draft' : 'submitted',
        submittedAt: attempt.submittedAt?.toISOString() ?? null,
        score: attempt.score,
        maxScore: attempt.maxScore,
        losses,
      },
      markdown,
    };
  }

  private markdown(
    attempt: ExerciseAttempt,
    target: Target | undefined,
  ): { markdown: string; losses: string[] } {
    if (attempt.answer === null) {
      return {
        markdown: 'Les cases cochées de cette tentative n’ont pas été gardées.',
        losses: [],
      };
    }
    if (attempt.kind === 'exercise') {
      return contentToMarkdown(attempt.answer as ContentNode);
    }
    const { checked } = attempt.answer as QuizAnswers;
    if (target?.kind !== 'quiz') {
      return {
        markdown: `Ce QCM n’est plus dans le cours. Cases cochées, une liste par question : ${JSON.stringify(checked)}`,
        losses: [],
      };
    }
    return { markdown: quizMarkdown(target.block, checked), losses: [] };
  }
}
