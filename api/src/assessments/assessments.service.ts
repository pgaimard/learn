import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { collectFigures } from '../courses/content/collect-figures.js';
import { UeService } from '../ue/ue.service.js';
import {
  AssessmentContentInput,
  AssessmentPart,
  checkAssessmentContent,
  partsOf,
} from './assessment-content.js';
import { Assessment } from './assessment.entity.js';
import { AssessmentImagesService } from './images/assessment-images.service.js';
import { Paper } from './papers/paper.entity.js';
import { PapersService, PaperSummary } from './papers/papers.service.js';

// Test d'une UE, sans son contenu : une ligne de la liste.
export interface AssessmentSummary {
  id: number;
  title: string;
  createdAt: Date;
  quizCount: number;
  exerciseCount: number;
  totalPoints: number;
  // Durée d'un examen ; null pour un entraînement.
  durationMinutes: number | null;
  // Une copie est en cours.
  isStarted: boolean;
  // Dernière copie rendue, avec sa note sur 20 une fois corrigée ; null sans copie rendue.
  lastPaper: { id: number; submittedAt: Date; grade: number | null } | null;
}

export interface AssessmentReading extends Pick<
  Assessment,
  'id' | 'title' | 'content' | 'createdAt' | 'durationMinutes'
> {
  ue: { code: string; title: string };
  // QCM et exercices dans leur ordre, avec leurs points.
  parts: AssessmentPart[];
}

// Test tel que sa page le montre : sans son contenu, qui se lit dans une copie, et avec ses
// copies, les plus récentes d'abord.
export interface AssessmentDetails extends Omit<AssessmentReading, 'content'> {
  papers: PaperSummary[];
}

function lastPaperOf(papers: PaperSummary[]): AssessmentSummary['lastPaper'] {
  for (const { id, submittedAt, grade } of papers) {
    if (submittedAt !== null) {
      return { id, submittedAt, grade };
    }
  }
  return null;
}

function summaryOf(
  assessment: Assessment,
  papers: PaperSummary[],
): AssessmentSummary {
  const parts = partsOf(assessment.content, assessment.points);
  return {
    id: assessment.id,
    title: assessment.title,
    createdAt: assessment.createdAt,
    quizCount: parts.filter((part) => part.kind === 'quiz').length,
    exerciseCount: parts.filter((part) => part.kind === 'exercise').length,
    totalPoints: parts.reduce((total, part) => total + part.points, 0),
    durationMinutes: assessment.durationMinutes,
    isStarted: papers.some((paper) => paper.submittedAt === null),
    lastPaper: lastPaperOf(papers),
  };
}

// Tests d'une UE : des QCM et des exercices qui portent sur l'ensemble de ses cours.
@Injectable()
export class AssessmentsService {
  constructor(
    @InjectRepository(Assessment)
    private readonly assessments: Repository<Assessment>,
    private readonly ueService: UeService,
    private readonly imagesService: AssessmentImagesService,
    private readonly papersService: PapersService,
  ) {}

  // Les plus récents d'abord.
  async findAllByUe(ueCode: string): Promise<AssessmentSummary[]> {
    const ue = await this.ueService.findByCode(ueCode);
    const assessments = await this.assessments.find({
      where: { ueId: ue.id },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    const papers = await this.papersService.summaries(assessments);
    return assessments.map((assessment) =>
      summaryOf(assessment, papers.get(assessment.id) ?? []),
    );
  }

  async findDetails(id: number): Promise<AssessmentDetails> {
    const papers = await this.papersService.summaries([await this.load(id)]);
    const { title, createdAt, durationMinutes, ue, parts } =
      await this.findOne(id);
    return {
      id,
      title,
      createdAt,
      durationMinutes,
      ue,
      parts,
      papers: papers.get(id) ?? [],
    };
  }

  async findOne(id: number): Promise<AssessmentReading> {
    const assessment = await this.load(id);
    return {
      id: assessment.id,
      title: assessment.title,
      content: assessment.content,
      createdAt: assessment.createdAt,
      durationMinutes: assessment.durationMinutes,
      ue: {
        code: assessment.ue?.code ?? '',
        title: assessment.ue?.title ?? '',
      },
      parts: partsOf(assessment.content, assessment.points),
    };
  }

  // Sans contenu, le test est créé vide : son contenu se pose ensuite. Avec une durée, c'est
  // un examen.
  async create(
    ueCode: string,
    title: string,
    input?: AssessmentContentInput,
    durationMinutes: number | null = null,
  ): Promise<AssessmentReading> {
    const ue = await this.ueService.findByCode(ueCode);
    const checked = input
      ? checkAssessmentContent(input)
      : { content: null, points: null };
    if (checked.content && collectFigures(checked.content).length > 0) {
      throw new BadRequestException(
        'Les images s’ajoutent une fois le test créé.',
      );
    }
    const { id } = await this.assessments.save(
      this.assessments.create({
        ueId: ue.id,
        title,
        durationMinutes,
        ...checked,
      }),
    );
    return this.findOne(id);
  }

  // Pose le contenu du test en entier, à la place de celui qu'il a. Une copie commencée fige
  // le test : ses réponses n'auraient plus de sens.
  async setContent(
    id: number,
    input: AssessmentContentInput,
    title?: string,
  ): Promise<AssessmentReading> {
    const assessment = await this.load(id);
    const checked = checkAssessmentContent(input);
    const figures = collectFigures(checked.content);
    await this.imagesService.assertFiguresExist(id, figures);
    Object.assign(assessment, checked);
    assessment.title = title ?? assessment.title;
    // Le test et ses images changent ensemble ou pas du tout.
    const unused = await this.assessments.manager.transaction(
      async (manager) => {
        await manager.findOne(Assessment, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (await manager.existsBy(Paper, { assessmentId: id })) {
          throw new ConflictException(
            'Une copie de ce test est commencée : son contenu ne change plus. Créez un autre test.',
          );
        }
        await manager.save(assessment);
        return this.imagesService.reconcile(manager, id, figures);
      },
    );
    await this.imagesService.removeFiles(unused);
    return this.findOne(id);
  }

  async remove(id: number): Promise<void> {
    const assessment = await this.load(id);
    // Les lignes des images partent avec le test ; leurs fichiers sont effacés ensuite.
    const images = await this.imagesService.findByAssessment(id);
    await this.assessments.remove(assessment);
    await this.imagesService.removeFiles(images);
  }

  private async load(id: number): Promise<Assessment> {
    const assessment = await this.assessments.findOne({
      where: { id },
      relations: { ue: true },
    });
    if (!assessment) {
      throw new NotFoundException('Ce test n’existe pas.');
    }
    return assessment;
  }
}
