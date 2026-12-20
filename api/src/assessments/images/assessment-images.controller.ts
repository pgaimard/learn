import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { buildImageSource } from '../../courses/content/collect-figures.js';
import { MAX_IMAGE_SIZE } from '../../courses/images/course-images.service.js';
import {
  imageHeaders,
  ReceivedFile,
  UploadedImageResponse,
} from '../../courses/images/image-http.js';
import { UploadImageDto } from '../../courses/images/upload-image.dto.js';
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

// Les images du sujet s'envoient par le connecteur de l'IA ; ici, celles des réponses.
@Controller('assessments/:assessmentId/images')
export class AssessmentImagesController {
  constructor(private readonly imagesService: AssessmentImagesService) {}

  @Post()
  // Un octet de marge : le dépassement est signalé par le service, en français.
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_IMAGE_SIZE + 1, files: 1 },
    }),
  )
  async upload(
    @Param('assessmentId', ImageIdPipe) assessmentId: number,
    @UploadedFile() file: ReceivedFile | undefined,
    @Body() body: UploadImageDto,
  ): Promise<UploadedImageResponse> {
    if (!file) {
      throw new BadRequestException('Aucun fichier reçu.');
    }
    const { id, mimeType, size, altText } = await this.imagesService.upload(
      assessmentId,
      file.buffer,
      body.altText ?? '',
    );
    return {
      id,
      src: buildImageSource('assessments', assessmentId, id),
      mimeType,
      size,
      altText,
    };
  }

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
