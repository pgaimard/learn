import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
import { collectFigures } from '../courses/content/collect-figures.js';
import { ContentNode } from '../courses/content/content-node.js';
import { isExerciseKey } from '../courses/content/content-schema.js';
import {
  ContentRules,
  validateContent,
} from '../courses/content/validate-content.js';
import { Course } from '../courses/course.entity.js';
import { CourseImagesService } from '../courses/images/course-images.service.js';
import { ExerciseAttempt } from './exercise-attempt.entity.js';
import { answerText } from './answer-text.js';
import {
  CorrectAttemptDto,
  EXERCISE_MAX_SCORE,
  GradeAttemptDto,
  SaveDraftDto,
  SubmitAttemptDto,
} from './exercise.dto.js';

const MAX_ANSWER_LENGTH = 200_000;
const MAX_HISTORY = 200;

// Tentative validée, sans sa réponse : une ligne de l'historique.
export type AttemptSummary = Pick<
  ExerciseAttempt,
  'id' | 'kind' | 'score' | 'maxScore' | 'submittedAt'
>;

// Tentative ou brouillon, sans sa réponse.
export type AttemptRecord = AttemptSummary &
  Pick<ExerciseAttempt, 'exerciseKey' | 'updatedAt'>;

export interface ExerciseProgress {
  // Brouillon en cours, s'il y en a un.
  draft: ExerciseAttempt | null;
  // Tentatives validées, de la plus récente à la plus ancienne.
  attempts: AttemptSummary[];
}

// Réponses données aux exercices et aux QCM d'un cours : le brouillon en cours, les
// tentatives validées et leur note.
@Injectable()
export class ExercisesService {
  constructor(
    @InjectRepository(ExerciseAttempt)
    private readonly attempts: Repository<ExerciseAttempt>,
    @InjectRepository(Course) private readonly courses: Repository<Course>,
    private readonly images: CourseImagesService,
  ) {}

  async progress(courseId: number, key: string): Promise<ExerciseProgress> {
    await this.checkTarget(courseId, key);
    const [draft, attempts] = await Promise.all([
      this.findDraft(courseId, key),
      this.attempts.find({
        select: {
          id: true,
          kind: true,
          score: true,
          maxScore: true,
          submittedAt: true,
        },
        where: { courseId, exerciseKey: key, submittedAt: Not(IsNull()) },
        order: { submittedAt: 'DESC', id: 'DESC' },
        take: MAX_HISTORY,
      }),
    ]);
    return { draft, attempts };
  }

  // Réponse à retenir pour chaque exercice et chaque QCM du cours : la dernière validée,
  // à défaut le brouillon en cours. Sert à l'export des réponses.
  async answers(courseId: number): Promise<ExerciseAttempt[]> {
    await this.checkCourse(courseId);
    return (
      this.attempts
        .createQueryBuilder('attempt')
        .distinctOn(['attempt.exerciseKey'])
        .where('attempt.courseId = :courseId', { courseId })
        .orderBy('attempt.exerciseKey')
        // Une tentative validée passe avant le brouillon, la plus récente d'abord.
        .addOrderBy('attempt.submittedAt', 'DESC', 'NULLS LAST')
        .addOrderBy('attempt.id', 'DESC')
        .getMany()
    );
  }

  async checkCourse(courseId: number): Promise<void> {
    if (!(await this.courses.existsBy({ id: courseId }))) {
      throw new NotFoundException('Ce cours n’existe pas.');
    }
  }

  // Toutes les réponses données dans le cours, brouillons compris, sans leur contenu :
  // les plus récentes d'abord.
  history(courseId: number): Promise<AttemptRecord[]> {
    return this.attempts.find({
      select: {
        id: true,
        exerciseKey: true,
        kind: true,
        score: true,
        maxScore: true,
        submittedAt: true,
        updatedAt: true,
      },
      where: { courseId },
      order: { updatedAt: 'DESC', id: 'DESC' },
    });
  }

  async findById(id: number): Promise<ExerciseAttempt> {
    const attempt = await this.attempts.findOneBy({ id });
    if (!attempt) {
      throw new NotFoundException('Cette tentative n’existe pas.');
    }
    return attempt;
  }

  // Enregistre la réponse en cours (la rédaction d'un exercice, ou les cases cochées d'un
  // QCM) ; elle remplace le brouillon précédent.
  async saveDraft(
    courseId: number,
    key: string,
    input: SaveDraftDto,
  ): Promise<ExerciseAttempt> {
    await this.checkTarget(courseId, key);
    if (input.answer !== undefined && input.checked !== undefined) {
      throw new BadRequestException(
        'Un brouillon est une réponse rédigée ou des cases cochées, pas les deux.',
      );
    }
    const isQuiz = input.checked !== undefined;
    const draft =
      (await this.findDraft(courseId, key)) ??
      this.attempts.create({ courseId, exerciseKey: key });
    draft.kind = isQuiz ? 'quiz' : 'exercise';
    draft.answer = isQuiz
      ? { checked: checkBoxes(input.checked) }
      : await this.checkedAnswer(courseId, input.answer);
    return this.attempts.save(draft);
  }

  // Abandonne le brouillon en cours, s'il y en a un.
  async removeDraft(courseId: number, key: string): Promise<void> {
    await this.checkTarget(courseId, key);
    await this.attempts.delete({
      courseId,
      exerciseKey: key,
      submittedAt: IsNull(),
    });
  }

  // Valide une réponse : le brouillon d'un exercice devient une tentative ; un QCM
  // enregistre son score.
  async submit(
    courseId: number,
    key: string,
    input: SubmitAttemptDto,
  ): Promise<ExerciseAttempt> {
    await this.checkTarget(courseId, key);
    if (input.kind === 'quiz') {
      return this.submitQuiz(courseId, key, input);
    }
    const attempt =
      (await this.findDraft(courseId, key)) ??
      this.attempts.create({ courseId, exerciseKey: key });
    attempt.kind = 'exercise';
    attempt.answer = await this.checkedAnswer(courseId, input.answer);
    attempt.submittedAt = new Date();
    return this.attempts.save(attempt);
  }

  // Note que l'on se donne après avoir lu le corrigé.
  async grade(id: number, input: GradeAttemptDto): Promise<ExerciseAttempt> {
    const attempt = await this.findById(id);
    if (attempt.kind !== 'exercise' || attempt.submittedAt === null) {
      throw new BadRequestException(
        'Seule une réponse validée à un exercice se note.',
      );
    }
    if (input.score !== null && !Number.isInteger(input.score * 2)) {
      throw new BadRequestException('La note se donne au demi-point.');
    }
    attempt.score = input.score;
    attempt.maxScore = input.score === null ? null : EXERCISE_MAX_SCORE;
    return this.attempts.save(attempt);
  }

  // Corrige une réponse validée : on y ajoute des blocs de correction, on y souligne ou
  // surligne des erreurs. La réponse d'origine est gardée telle quelle, à part.
  async correct(
    id: number,
    input: CorrectAttemptDto,
  ): Promise<ExerciseAttempt> {
    const attempt = await this.findById(id);
    if (attempt.kind !== 'exercise' || attempt.submittedAt === null) {
      throw new BadRequestException(
        'Seule une réponse validée à un exercice se corrige.',
      );
    }
    const correction = checkAnswer(input.correction, { corrections: true });
    if (answerText(correction) !== answerText(attempt.answer as ContentNode)) {
      throw new BadRequestException(
        'Une correction s’ajoute à la réponse : elle n’en change pas le texte.',
      );
    }
    await this.images.assertFiguresExist(
      attempt.courseId,
      collectFigures(correction),
    );
    attempt.correction = correction;
    return this.attempts.save(attempt);
  }

  // Rouvre une réponse validée pour la continuer : elle redevient le brouillon de son
  // exercice, sans doublon dans l'historique. Sa note et sa correction sont retirées ; un
  // brouillon commencé entre-temps lui laisse la place.
  async reopen(id: number): Promise<ExerciseAttempt> {
    const attempt = await this.findById(id);
    if (attempt.kind !== 'exercise' || attempt.submittedAt === null) {
      throw new BadRequestException(
        'Seule une réponse validée à un exercice se rouvre.',
      );
    }
    return this.attempts.manager.transaction(async (manager) => {
      await manager.delete(ExerciseAttempt, {
        courseId: attempt.courseId,
        exerciseKey: attempt.exerciseKey,
        submittedAt: IsNull(),
      });
      attempt.submittedAt = null;
      attempt.score = null;
      attempt.maxScore = null;
      attempt.correction = null;
      return manager.save(attempt);
    });
  }

  // Le QCM validé remplace son brouillon : son score est gardé, avec ses cases cochées
  // quand elles sont données.
  private async submitQuiz(
    courseId: number,
    key: string,
    input: SubmitAttemptDto,
  ): Promise<ExerciseAttempt> {
    const score = input.score ?? 0;
    const maxScore = input.maxScore ?? 0;
    if (score > maxScore) {
      throw new BadRequestException(
        'Le score ne dépasse pas le nombre de questions.',
      );
    }
    const attempt =
      (await this.findDraft(courseId, key)) ??
      this.attempts.create({ courseId, exerciseKey: key });
    attempt.kind = 'quiz';
    attempt.answer =
      input.checked === undefined
        ? null
        : { checked: checkBoxes(input.checked) };
    attempt.score = score;
    attempt.maxScore = maxScore;
    attempt.submittedAt = new Date();
    return this.attempts.save(attempt);
  }

  private findDraft(
    courseId: number,
    key: string,
  ): Promise<ExerciseAttempt | null> {
    return this.attempts.findOneBy({
      courseId,
      exerciseKey: key,
      submittedAt: IsNull(),
    });
  }

  // Une clé mal formée ou un cours inconnu désignent un exercice qui n'existe pas.
  // Une réponse ne montre que des images du cours de son exercice.
  private async checkedAnswer(
    courseId: number,
    input: unknown,
  ): Promise<ContentNode> {
    const answer = checkAnswer(input);
    await this.images.assertFiguresExist(courseId, collectFigures(answer));
    return answer;
  }

  private async checkTarget(courseId: number, key: string): Promise<void> {
    if (
      !isExerciseKey(key) ||
      !(await this.courses.existsBy({ id: courseId }))
    ) {
      throw new NotFoundException('Cet exercice n’existe pas.');
    }
  }
}

const MAX_QUIZ_QUESTIONS = 50;
const MAX_QUIZ_CHOICES = 10;

// Cases cochées d'un QCM : une liste par question, un booléen par choix, rien d'autre.
function checkBoxes(checked: unknown): boolean[][] {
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
function checkAnswer(answer: unknown, rules: ContentRules = {}): ContentNode {
  const errors = validateContent(answer, rules);
  if (errors.length > 0) {
    throw new BadRequestException(errors);
  }
  if (JSON.stringify(answer).length > MAX_ANSWER_LENGTH) {
    throw new BadRequestException('La réponse est trop longue.');
  }
  return answer as ContentNode;
}
