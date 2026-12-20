import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Not, Repository } from 'typeorm';
import { collectFigures } from '../../courses/content/collect-figures.js';
import { ContentNode } from '../../courses/content/content-node.js';
import {
  ExerciseTarget,
  exerciseTargetsOf,
} from '../../courses/content/exercise-targets.js';
import { ContentRules } from '../../courses/content/validate-content.js';
import { answerText } from '../../exercises/answer-text.js';
import { checkAnswer, checkBoxes } from '../../exercises/check-answer.js';
import { QuizAnswers } from '../../exercises/exercise-attempt.entity.js';
import { SaveDraftDto } from '../../exercises/exercise.dto.js';
import { AssessmentPart, partsOf, subjectOf } from '../assessment-content.js';
import { Assessment } from '../assessment.entity.js';
import { AssessmentImagesService } from '../images/assessment-images.service.js';
import { PaperAnswer } from './paper-answer.entity.js';
import { clockOf, deadlineOf, elapsedAt, PaperClock } from './paper-clock.js';
import { gradeOf, quizScore } from './paper-grading.js';
import { Paper } from './paper.entity.js';

// Copie d'un test, sans ses réponses.
export interface PaperSummary {
  id: number;
  startedAt: Date;
  // null : c'est la copie en cours.
  submittedAt: Date | null;
  // Note sur 20 ; null tant que toutes les réponses n'ont pas leurs points.
  grade: number | null;
}

export interface PaperPart extends AssessmentPart {
  answer: ContentNode | QuizAnswers | null;
  // Réponse annotée par l'IA ; null tant qu'elle ne l'est pas.
  correction: ContentNode | null;
  // Points obtenus ; null tant que la réponse n'est pas notée.
  score: number | null;
}

export interface PaperReading extends PaperSummary {
  assessment: { id: number; title: string; ue: { code: string } };
  // Temps d'un examen ; null pour un entraînement.
  clock: PaperClock | null;
  // Contenu du test ; sans bonnes réponses ni corrigés tant que la copie n'est pas rendue, et
  // null pendant la pause d'un examen.
  content: ContentNode | null;
  parts: PaperPart[];
  // Commentaire d'ensemble de l'IA.
  comment: ContentNode | null;
}

// Ce que l'IA ajoute à une copie rendue ; ce qui est absent reste en place.
export interface PaperCorrection {
  answers: { key: string; correction?: ContentNode; score?: number }[];
  comment?: ContentNode;
}

interface PaperRow {
  id: number;
  assessmentId: number;
  startedAt: Date;
  submittedAt: Date | null;
  earned: string | null;
  isGraded: boolean;
}

// Copie verrouillée le temps d'une écriture, avec les parties de son test et leurs points.
interface LockedPaper {
  paper: Paper;
  durationMinutes: number | null;
  targets: ExerciseTarget[];
  points: Record<string, number>;
}

// Échéance d'une copie dont le temps est écoulé ; null tant qu'il en reste, ou en pause.
function expiryOf(
  paper: Paper,
  durationMinutes: number | null,
  now: Date,
): Date | null {
  const deadline = deadlineOf(paper, durationMinutes);
  return deadline !== null && deadline <= now ? deadline : null;
}

function totalOf(points: Record<string, number> | null): number {
  return Object.values(points ?? {}).reduce((total, value) => total + value, 0);
}

// Copies des tests : les réponses s'y enregistrent au fil de la saisie, jusqu'à la remise.
@Injectable()
export class PapersService {
  constructor(
    @InjectRepository(Paper) private readonly papers: Repository<Paper>,
    @InjectRepository(PaperAnswer)
    private readonly answers: Repository<PaperAnswer>,
    private readonly images: AssessmentImagesService,
  ) {}

  // Copies de ces tests, rangées par test : les plus récentes d'abord.
  async summaries(
    assessments: Assessment[],
  ): Promise<Map<number, PaperSummary[]>> {
    const byAssessment = new Map(
      assessments.map(({ id }) => [id, [] as PaperSummary[]]),
    );
    if (assessments.length === 0) {
      return byAssessment;
    }
    await this.submitExpired();
    const totals = new Map(
      assessments.map(({ id, points }) => [id, totalOf(points)]),
    );
    const rows = await this.papers
      .createQueryBuilder('paper')
      .leftJoin(PaperAnswer, 'answer', 'answer.paperId = paper.id')
      .select('paper.id', 'id')
      .addSelect('paper.assessmentId', 'assessmentId')
      .addSelect('paper.startedAt', 'startedAt')
      .addSelect('paper.submittedAt', 'submittedAt')
      .addSelect('sum(answer.score)', 'earned')
      .addSelect(
        'paper.submittedAt IS NOT NULL AND bool_and(answer.score IS NOT NULL)',
        'isGraded',
      )
      .where('paper.assessmentId IN (:...ids)', { ids: [...totals.keys()] })
      .groupBy('paper.id')
      .orderBy('paper.startedAt', 'DESC')
      .addOrderBy('paper.id', 'DESC')
      .getRawMany<PaperRow>();
    for (const { assessmentId, earned, isGraded, ...paper } of rows) {
      byAssessment.get(assessmentId)?.push({
        ...paper,
        grade: isGraded
          ? gradeOf(Number(earned), totals.get(assessmentId) ?? 0)
          : null,
      });
    }
    return byAssessment;
  }

  // Commence une copie ; s'il y en a déjà une en cours, c'est elle qui est donnée. Le temps
  // d'un examen part aussitôt.
  async start(assessmentId: number): Promise<PaperReading> {
    await this.submitExpired();
    const id = await this.papers.manager.transaction(async (manager) => {
      // Le test est verrouillé : son contenu ne change pas pendant qu'une copie s'ouvre.
      const assessment = await manager.findOne(Assessment, {
        where: { id: assessmentId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!assessment) {
        throw new NotFoundException('Ce test n’existe pas.');
      }
      if (assessment.content === null) {
        throw new BadRequestException(
          'Ce test est en préparation : il n’a pas encore de contenu.',
        );
      }
      const open = await manager
        .createQueryBuilder(Paper, 'paper')
        .where('paper.assessmentId = :assessmentId', { assessmentId })
        .andWhere('paper.submittedAt IS NULL')
        .getOne();
      const resumedAt = assessment.durationMinutes === null ? null : new Date();
      return (open ?? (await manager.save(Paper, { assessmentId, resumedAt })))
        .id;
    });
    return this.findOne(id);
  }

  // Avec « withSolutions », le contenu d'une copie en cours garde ses réponses : c'est pour
  // l'IA, jamais pour l'écran.
  async findOne(
    id: number,
    { withSolutions = false } = {},
  ): Promise<PaperReading> {
    await this.submitExpired();
    const paper = await this.papers.findOne({
      where: { id },
      relations: { assessment: { ue: true } },
    });
    const assessment = paper?.assessment;
    if (!paper || !assessment?.content) {
      throw new NotFoundException('Cette copie n’existe pas.');
    }
    const answers = new Map(
      (await this.answers.findBy({ paperId: id })).map((answer) => [
        answer.partKey,
        answer,
      ]),
    );
    const parts = partsOf(assessment.content, assessment.points).map(
      (part): PaperPart => ({
        ...part,
        answer: answers.get(part.key)?.answer ?? null,
        correction: answers.get(part.key)?.correction ?? null,
        score: answers.get(part.key)?.score ?? null,
      }),
    );
    const isSubmitted = paper.submittedAt !== null;
    const clock = clockOf(paper, assessment.durationMinutes, new Date());
    const isGraded = isSubmitted && parts.every(({ score }) => score !== null);
    return {
      id,
      startedAt: paper.startedAt,
      submittedAt: paper.submittedAt,
      grade: isGraded
        ? gradeOf(
            parts.reduce((earned, { score }) => earned + (score ?? 0), 0),
            totalOf(assessment.points),
          )
        : null,
      assessment: {
        id: assessment.id,
        title: assessment.title,
        ue: { code: assessment.ue?.code ?? '' },
      },
      clock,
      content: withSolutions
        ? assessment.content
        : this.shownContent(assessment.content, isSubmitted, clock),
      parts,
      comment: paper.comment,
    };
  }

  private shownContent(
    content: ContentNode,
    isSubmitted: boolean,
    clock: PaperClock | null,
  ): ContentNode | null {
    if (isSubmitted) {
      return content;
    }
    return clock?.isPaused ? null : subjectOf(content);
  }

  // Enregistre la réponse en cours à un exercice ou à un QCM, à la place de la précédente.
  async saveAnswer(
    id: number,
    partKey: string,
    input: SaveDraftDto,
  ): Promise<void> {
    await this.submitExpired();
    await this.papers.manager.transaction(async (manager) => {
      const { paper, targets, durationMinutes } = await this.lockOpen(
        manager,
        id,
      );
      if (durationMinutes !== null && paper.resumedAt === null) {
        throw new ConflictException(
          'L’examen est en pause : reprenez-le pour répondre.',
        );
      }
      const target = targets.find(({ key }) => key === partKey);
      if (!target) {
        throw new NotFoundException('Cet exercice n’existe pas.');
      }
      const answer = await this.checkedAnswer(
        paper.assessmentId,
        target,
        input,
      );
      await manager.save(
        manager.create(PaperAnswer, { paperId: id, partKey, answer }),
      );
    });
  }

  // Arrête le temps d'un examen ; le sujet est masqué jusqu'à la reprise.
  pause(id: number): Promise<PaperReading> {
    return this.setClock(id, (paper, now) => {
      paper.elapsedMs = Math.round(elapsedAt(paper, now));
      paper.resumedAt = null;
    });
  }

  resume(id: number): Promise<PaperReading> {
    return this.setClock(id, (paper, now) => {
      paper.resumedAt ??= now;
    });
  }

  // Rend la copie : ses réponses se figent et ses QCM sont notés.
  async submit(id: number): Promise<PaperReading> {
    await this.submitExpired();
    await this.papers.manager.transaction(async (manager) =>
      this.close(manager, await this.lockOpen(manager, id), new Date()),
    );
    return this.findOne(id);
  }

  // Corrige une copie rendue : des exercices annotés, leurs points, un commentaire d'ensemble.
  // Les réponses d'origine ne changent pas, ni les points des QCM. Tout passe, ou rien.
  async correct(
    id: number,
    { answers, comment }: PaperCorrection,
  ): Promise<void> {
    await this.papers.manager.transaction(async (manager) => {
      const { paper, targets, points } = await this.lock(manager, id);
      if (paper.submittedAt === null) {
        throw new ConflictException(
          'Cette copie est en cours : elle se corrige une fois rendue.',
        );
      }
      for (const { key, correction, score } of answers) {
        const target = targets.find((candidate) => candidate.key === key);
        if (target?.kind !== 'exercise') {
          throw new BadRequestException(
            `« ${key} » n’est pas un exercice de ce test : seuls ses exercices se corrigent.`,
          );
        }
        if (score !== undefined && score > (points[key] ?? 0)) {
          throw new BadRequestException(
            `L’exercice « ${key} » vaut ${points[key] ?? 0} points au plus.`,
          );
        }
        const answer = await manager.findOneByOrFail(PaperAnswer, {
          paperId: id,
          partKey: key,
        });
        answer.score = score ?? answer.score;
        if (correction) {
          answer.correction = await this.checkedCorrection(
            paper.assessmentId,
            answer.answer as ContentNode | null,
            correction,
          );
        }
        await manager.save(answer);
      }
      if (comment) {
        paper.comment = await this.checkedText(paper.assessmentId, comment);
        await manager.save(paper);
      }
    });
  }

  private async setClock(
    id: number,
    change: (paper: Paper, now: Date) => void,
  ): Promise<PaperReading> {
    await this.submitExpired();
    await this.papers.manager.transaction(async (manager) => {
      const { paper, durationMinutes } = await this.lockOpen(manager, id);
      if (durationMinutes === null) {
        throw new BadRequestException(
          'Seul un examen est chronométré et se met en pause.',
        );
      }
      change(paper, new Date());
      await manager.save(paper);
    });
    return this.findOne(id);
  }

  // Rend les copies d'examen dont le temps est écoulé, à l'heure de leur échéance. Fait avant
  // toute lecture et toute écriture : passé ce temps, personne ne voit plus la copie ouverte,
  // et rien ne s'y écrit, même si la page est restée fermée.
  private async submitExpired(): Promise<void> {
    const running = await this.papers.find({
      select: {
        id: true,
        elapsedMs: true,
        resumedAt: true,
        assessment: { id: true, durationMinutes: true },
      },
      where: { submittedAt: IsNull(), resumedAt: Not(IsNull()) },
      relations: { assessment: true },
    });
    const now = new Date();
    const expired = running.filter((paper) =>
      expiryOf(paper, paper.assessment?.durationMinutes ?? null, now),
    );
    for (const { id } of expired) {
      await this.papers.manager.transaction(async (manager) => {
        const locked = await this.lock(manager, id);
        // Rendue ou mise en pause entre-temps, elle n'a plus d'échéance.
        const expiry = expiryOf(locked.paper, locked.durationMinutes, now);
        if (expiry) {
          await this.close(manager, locked, expiry);
        }
      });
    }
  }

  // Fige une copie et note ses QCM. Une partie sans réponse a sa ligne, elle aussi, pour
  // recevoir ses points.
  private async close(
    manager: EntityManager,
    { paper, targets, points }: LockedPaper,
    at: Date,
  ): Promise<void> {
    const answers = new Map(
      (await manager.findBy(PaperAnswer, { paperId: paper.id })).map(
        (answer) => [answer.partKey, answer.answer],
      ),
    );
    await manager.save(
      targets.map(({ key, kind, block }) => {
        const answer = answers.get(key) ?? null;
        const checked = (answer as QuizAnswers | null)?.checked ?? [];
        return manager.create(PaperAnswer, {
          paperId: paper.id,
          partKey: key,
          answer,
          score:
            kind === 'quiz'
              ? quizScore(block, checked, points[key] ?? 0)
              : null,
        });
      }),
    );
    paper.elapsedMs = Math.round(elapsedAt(paper, at));
    paper.resumedAt = null;
    paper.submittedAt = at;
    await manager.save(paper);
  }

  // Copie en cours, verrouillée : une réponse n'arrive pas pendant ou après la remise.
  private async lockOpen(
    manager: EntityManager,
    id: number,
  ): Promise<LockedPaper> {
    const locked = await this.lock(manager, id);
    if (locked.paper.submittedAt !== null) {
      throw new ConflictException(
        'Cette copie est rendue : ses réponses ne changent plus.',
      );
    }
    return locked;
  }

  private async lock(manager: EntityManager, id: number): Promise<LockedPaper> {
    const paper = await manager.findOne(Paper, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!paper) {
      throw new NotFoundException('Cette copie n’existe pas.');
    }
    const assessment = await manager.findOneByOrFail(Assessment, {
      id: paper.assessmentId,
    });
    return {
      paper,
      durationMinutes: assessment.durationMinutes,
      targets: exerciseTargetsOf(assessment.content),
      points: assessment.points ?? {},
    };
  }

  // Un QCM reçoit des cases cochées, un exercice une réponse rédigée, qui ne montre que des
  // images de son test.
  private async checkedAnswer(
    assessmentId: number,
    { kind }: ExerciseTarget,
    input: SaveDraftDto,
  ): Promise<ContentNode | QuizAnswers> {
    if (kind === 'quiz') {
      return { checked: checkBoxes(input.checked) };
    }
    return this.checkedText(assessmentId, input.answer);
  }

  // Une correction s'ajoute à la réponse : elle n'en change pas le texte.
  private async checkedCorrection(
    assessmentId: number,
    answer: ContentNode | null,
    input: ContentNode,
  ): Promise<ContentNode> {
    const correction = await this.checkedText(assessmentId, input, {
      corrections: true,
    });
    if (answer === null || answerText(correction) !== answerText(answer)) {
      throw new BadRequestException(
        'Une correction s’ajoute à la réponse : elle n’en change pas le texte.',
      );
    }
    return correction;
  }

  private async checkedText(
    assessmentId: number,
    input: unknown,
    rules: ContentRules = {},
  ): Promise<ContentNode> {
    const text = checkAnswer(input, rules);
    await this.images.assertFiguresExist(assessmentId, collectFigures(text));
    return text;
  }
}
