import { BadRequestException, Injectable } from '@nestjs/common';
import type { AssessmentContentInput } from '../assessments/assessment-content.js';
import { AssessmentsService } from '../assessments/assessments.service.js';
import { AssessmentImagesService } from '../assessments/images/assessment-images.service.js';
import { buildImageSource } from '../courses/content/collect-figures.js';
import { assessmentSheet } from './assessment-reader.service.js';
import { blocksOf, svgBuffer } from './course-writer.service.js';

export interface TestContentInput {
  markdown: string;
  // Points de chaque QCM et de chaque exercice, dans leur ordre.
  points: number[];
}

// Durée d'un examen quand elle n'est pas donnée : deux heures.
const DEFAULT_EXAM_MINUTES = 120;

export interface TestCreationInput extends Partial<TestContentInput> {
  kind: 'training' | 'exam';
  duration?: number;
}

function contentOf({
  markdown,
  points,
}: TestContentInput): AssessmentContentInput {
  return { content: { type: 'doc', content: blocksOf(markdown) }, points };
}

// Écriture des tests par l'IA. Le Markdown est converti ici ; les règles d'un test sont
// celles d'AssessmentsService.
@Injectable()
export class AssessmentWriterService {
  constructor(
    private readonly assessments: AssessmentsService,
    private readonly images: AssessmentImagesService,
  ) {}

  // Le contenu et les points se donnent ensemble, ou pas du tout.
  async create(
    ue: string,
    title: string,
    { markdown, points, kind, duration }: TestCreationInput,
  ): Promise<object> {
    if ((markdown === undefined) !== (points === undefined)) {
      throw new BadRequestException(
        '« markdown » et « points » se donnent ensemble.',
      );
    }
    if (kind === 'training' && duration !== undefined) {
      throw new BadRequestException(
        '« duration » ne vaut que pour un examen (« kind » : « exam »).',
      );
    }
    return assessmentSheet(
      await this.assessments.create(
        ue,
        title,
        markdown === undefined || points === undefined
          ? undefined
          : contentOf({ markdown, points }),
        kind === 'exam' ? (duration ?? DEFAULT_EXAM_MINUTES) : null,
      ),
    );
  }

  async setContent(
    id: number,
    input: TestContentInput,
    title?: string,
  ): Promise<object> {
    return assessmentSheet(
      await this.assessments.setContent(id, contentOf(input), title),
    );
  }

  // Enregistre un schéma SVG, assaini comme toute image envoyée, et rend son adresse.
  async uploadImage(id: number, svg: string, alt: string): Promise<object> {
    const image = await this.images.upload(id, svgBuffer(svg), alt);
    const src = buildImageSource('assessments', id, image.id);
    return { test: id, src, markdown: `![${alt}](${src})` };
  }
}
