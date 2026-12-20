import {
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { imageHeaders } from '../../courses/images/image-http.js';
import { AssessmentImagesService } from './assessment-images.service.js';

// Un identifiant non numérique désigne une ressource qui n'existe pas.
class ImageIdPipe extends ParseIntPipe {
  constructor() {
    super({
      exceptionFactory: () =>
        new NotFoundException('Cette image n’existe pas.'),
    });
  }
}

// Les images d'un test s'envoient par le connecteur de l'IA : ici, elles se lisent.
@Controller('assessments/:assessmentId/images')
export class AssessmentImagesController {
  constructor(private readonly imagesService: AssessmentImagesService) {}

  @Get(':imageId')
  async download(
    @Param('assessmentId', ImageIdPipe) assessmentId: number,
    @Param('imageId', ImageIdPipe) imageId: number,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { image, stream } = await this.imagesService.open(
      assessmentId,
      imageId,
    );
    response.set(imageHeaders(image));
    return new StreamableFile(stream);
  }
}
