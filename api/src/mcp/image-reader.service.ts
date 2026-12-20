import { BadRequestException, Injectable } from '@nestjs/common';
import type { ReadStream } from 'node:fs';
import { buffer } from 'node:stream/consumers';
import {
  type ImageOwner,
  parseImageSource,
} from '../courses/content/collect-figures.js';
import { AssessmentImagesService } from '../assessments/images/assessment-images.service.js';
import { CourseImagesService } from '../courses/images/course-images.service.js';
import { ProjectNoteImagesService } from '../projects/notes/images/project-note-images.service.js';
import { TermImagesService } from '../terms/images/term-images.service.js';

export interface ImageReading {
  mimeType: string;
  data: Buffer;
}

interface OpenedImage {
  image: { mimeType: string };
  stream: ReadStream;
}

// Donne à voir à l'IA une image de l'application, désignée par l'adresse qu'elle a dans un
// contenu : image d'un cours (et des réponses à ses exercices), d'un terme, d'un document
// de projet, d'un test.
@Injectable()
export class ImageReaderService {
  constructor(
    private readonly courseImages: CourseImagesService,
    private readonly termImages: TermImagesService,
    private readonly noteImages: ProjectNoteImagesService,
    private readonly assessmentImages: AssessmentImagesService,
  ) {}

  async read(address: string): Promise<ImageReading> {
    const source = parseImageSource(address);
    if (source === null) {
      throw new BadRequestException(
        'Cette adresse n’est pas celle d’une image de l’application : elle a la forme /api/courses/12/images/34.',
      );
    }
    const { image, stream } = await this.open(
      source.owner,
      source.ownerId,
      source.imageId,
    );
    return { mimeType: image.mimeType, data: await buffer(stream) };
  }

  private open(
    owner: ImageOwner,
    ownerId: number,
    imageId: number,
  ): Promise<OpenedImage> {
    const services: Record<
      ImageOwner,
      { open(ownerId: number, imageId: number): Promise<OpenedImage> }
    > = {
      courses: this.courseImages,
      terms: this.termImages,
      'project-notes': this.noteImages,
      assessments: this.assessmentImages,
    };
    return services[owner].open(ownerId, imageId);
  }
}
