import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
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
  // Contenu du test ; sans bonnes réponses ni corrigés tant que la copie n'est pas rendue.
  content: ContentNode;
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
  targets: ExerciseTarget[];
  points: Record<string, number>;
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

  // Commence une copie ; s'il y en a déjà une en cours, c'est elle qui est rendue.
  async start(assessmentId: number): Promise<PaperReading> {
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
      return (open ?? (await manager.save(Paper, { assessmentId }))).id;
    });
    return this.findOne(id);
  }

  // Avec « withSolutions », le contenu d'une copie en cours garde ses réponses : c'est pour
  // l'IA, jamais pour l'écran.
  async findOne(
    id: number,
    { withSolutions = false } = {},
  ): Promise<PaperReading> {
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
      content:
        isSubmitted || withSolutions
          ? assessment.content
          : subjectOf(assessment.content),
      parts,
      comment: paper.comment,
    };
  }

  // Enregistre la réponse en cours à un exercice ou à un QCM, à la place de la précédente.
  async saveAnswer(
    id: number,
    partKey: string,
    input: SaveDraftDto,
  ): Promise<void> {
    await this.papers.manager.transaction(async (manager) => {
      const { paper, targets } = await this.lockOpen(manager, id);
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

  // Rend la copie : ses réponses se figent et ses QCM sont notés. Une partie sans réponse
  // a sa ligne, elle aussi, pour recevoir ses points.
  async submit(id: number): Promise<PaperReading> {
    await this.papers.manager.transaction(async (manager) => {
      const { paper, targets, points } = await this.lockOpen(manager, id);
      const answers = new Map(
        (await manager.findBy(PaperAnswer, { paperId: id })).map((answer) => [
          answer.partKey,
          answer.answer,
        ]),
      );
      await manager.save(
        targets.map(({ key, kind, block }) => {
          const answer = answers.get(key) ?? null;
          const checked = (answer as QuizAnswers | null)?.checked ?? [];
          return manager.create(PaperAnswer, {
            paperId: id,
            partKey: key,
            answer,
            score:
              kind === 'quiz'
                ? quizScore(block, checked, points[key] ?? 0)
                : null,
          });
        }),
      );
      paper.submittedAt = new Date();
      await manager.save(paper);
    });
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
