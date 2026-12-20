import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { ReadStream } from 'node:fs';
import { EntityManager, In, Not, Repository } from 'typeorm';
import { FigureReference } from '../../courses/content/collect-figures.js';
import { prepareImage } from '../../courses/images/course-images.service.js';
import { IMAGE_EXTENSIONS } from '../../courses/images/detect-image-type.js';
import { ImageStorageService } from '../../courses/images/image-storage.service.js';
import { Assessment } from '../assessment.entity.js';
import { AssessmentImage } from './assessment-image.entity.js';

// Images des tests : mêmes règles et même stockage que les images de cours.
@Injectable()
export class AssessmentImagesService {
  constructor(
    @InjectRepository(AssessmentImage)
    private readonly images: Repository<AssessmentImage>,
    private readonly storage: ImageStorageService,
  ) {}

  async upload(
    assessmentId: number,
    data: Buffer,
    altText: string,
  ): Promise<AssessmentImage> {
    if (
      !(await this.images.manager.existsBy(Assessment, { id: assessmentId }))
    ) {
      throw new NotFoundException('Ce test n’existe pas.');
    }
    const { content, mimeType } = prepareImage(data);
    const storageName = `${randomUUID()}.${IMAGE_EXTENSIONS[mimeType]}`;
    await this.storage.write(storageName, content);
    try {
      return await this.images.save(
        this.images.create({
          assessmentId,
          storageName,
          mimeType,
          size: content.length,
          altText,
        }),
      );
    } catch (error) {
      await this.storage.remove(storageName);
      throw error;
    }
  }

  async open(
    assessmentId: number,
    imageId: number,
  ): Promise<{ image: AssessmentImage; stream: ReadStream }> {
    const image = await this.images.findOneBy({ id: imageId, assessmentId });
    if (!image) {
      throw new NotFoundException('Cette image n’existe pas.');
    }
    return { image, stream: this.storage.open(image.storageName) };
  }

  findByAssessment(assessmentId: number): Promise<AssessmentImage[]> {
    return this.images.findBy({ assessmentId });
  }

  // Refuse un contenu qui référence une image inconnue ou venue d'ailleurs (un autre
  // test, un cours, un terme).
  async assertFiguresExist(
    assessmentId: number,
    figures: FigureReference[],
  ): Promise<void> {
    const ids = [...new Set(figures.map((figure) => figure.imageId))];
    const isForeign = figures.some(
      (figure) =>
        figure.owner !== 'assessments' || figure.ownerId !== assessmentId,
    );
    const known = await this.images.countBy({ assessmentId, id: In(ids) });
    if (isForeign || known !== ids.length) {
      throw new BadRequestException(
        'Le contenu référence une image qui n’appartient pas à ce test.',
      );
    }
  }

  // Aligne les images sur le contenu enregistré : met à jour les textes alternatifs et
  // supprime les lignes des images qui ne sont plus utilisées. Renvoie ces dernières, dont les
  // fichiers restent à effacer une fois la transaction validée.
  async reconcile(
    manager: EntityManager,
    assessmentId: number,
    figures: FigureReference[],
  ): Promise<AssessmentImage[]> {
    for (const figure of figures) {
      await manager.update(
        AssessmentImage,
        { id: figure.imageId, assessmentId },
        { altText: figure.altText },
      );
    }
    const usedIds = figures.map((figure) => figure.imageId);
    const unused = await manager.findBy(AssessmentImage, {
      assessmentId,
      id: Not(In(usedIds)),
    });
    await manager.remove([...unused]);
    return unused;
  }

  async removeFiles(images: AssessmentImage[]): Promise<void> {
    await Promise.all(
      images.map((image) => this.storage.remove(image.storageName)),
    );
  }
}
