import {
  BadRequestException,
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

// Test d'une UE, sans son contenu : une ligne de la liste.
export interface AssessmentSummary {
  id: number;
  title: string;
  createdAt: Date;
  quizCount: number;
  exerciseCount: number;
  totalPoints: number;
}

export interface AssessmentReading extends Pick<
  Assessment,
  'id' | 'title' | 'content' | 'createdAt'
> {
  ue: { code: string; title: string };
  // QCM et exercices dans leur ordre, avec leurs points.
  parts: AssessmentPart[];
}

function summaryOf(assessment: Assessment): AssessmentSummary {
  const parts = partsOf(assessment.content, assessment.points);
  return {
    id: assessment.id,
    title: assessment.title,
    createdAt: assessment.createdAt,
    quizCount: parts.filter((part) => part.kind === 'quiz').length,
    exerciseCount: parts.filter((part) => part.kind === 'exercise').length,
    totalPoints: parts.reduce((total, part) => total + part.points, 0),
  };
}

// Tests d'une UE : des QCM et des exercices qui portent sur l'ensemble de ses cours.
@Injectable()
export class AssessmentsService {
  constructor(
    @InjectRepository(Assessment)
    private readonly assessments: Repository<Assessment>,
    private readonly ueService: UeService,
  ) {}

  // Les plus récents d'abord.
  async findAllByUe(ueCode: string): Promise<AssessmentSummary[]> {
    const ue = await this.ueService.findByCode(ueCode);
    const assessments = await this.assessments.find({
      where: { ueId: ue.id },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    return assessments.map(summaryOf);
  }

  async findOne(id: number): Promise<AssessmentReading> {
    const assessment = await this.load(id);
    return {
      id: assessment.id,
      title: assessment.title,
      content: assessment.content,
      createdAt: assessment.createdAt,
      ue: {
        code: assessment.ue?.code ?? '',
        title: assessment.ue?.title ?? '',
      },
      parts: partsOf(assessment.content, assessment.points),
    };
  }

  // Sans contenu, le test est créé vide : son contenu se pose ensuite.
  async create(
    ueCode: string,
    title: string,
    input?: AssessmentContentInput,
  ): Promise<AssessmentReading> {
    const ue = await this.ueService.findByCode(ueCode);
    const checked = input ? this.check(input) : { content: null, points: null };
    const { id } = await this.assessments.save(
      this.assessments.create({ ueId: ue.id, title, ...checked }),
    );
    return this.findOne(id);
  }

  // Pose le contenu du test en entier, à la place de celui qu'il a.
  async setContent(
    id: number,
    input: AssessmentContentInput,
    title?: string,
  ): Promise<AssessmentReading> {
    const assessment = await this.load(id);
    Object.assign(assessment, this.check(input));
    assessment.title = title ?? assessment.title;
    await this.assessments.save(assessment);
    return this.findOne(id);
  }

  async remove(id: number): Promise<void> {
    await this.assessments.remove(await this.load(id));
  }

  private check(
    input: AssessmentContentInput,
  ): Pick<Assessment, 'content' | 'points'> {
    const checked = checkAssessmentContent(input);
    if (collectFigures(checked.content).length > 0) {
      throw new BadRequestException('Un test n’accepte pas encore d’image.');
    }
    return checked;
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
