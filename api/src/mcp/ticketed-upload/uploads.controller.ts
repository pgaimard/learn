import {
  BadRequestException,
  Controller,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Public } from '../../auth/public.decorator.js';
import { MAX_FILE_SIZE, ReceivedUpload } from '../../files/files.service.js';
import { UploadTicketGuard } from './upload-ticket.guard.js';
import type { TicketedRequest } from './upload-ticket.guard.js';
import {
  StoredImage,
  StoredSource,
  UploadsService,
} from './uploads.service.js';

const UPLOADS_PER_MINUTE = 20;

// Envoi d'un fichier par l'IA. Exception explicite à la garde de session : l'accès se
// fait par un billet à usage unique, demandé par le serveur MCP, et par lui seul.
@Public()
@UseGuards(ThrottlerGuard, UploadTicketGuard)
@Throttle({ default: { limit: UPLOADS_PER_MINUTE, ttl: 60_000 } })
@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  @Post()
  // Un octet de marge : le dépassement est signalé par le service, en français.
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_SIZE + 1, files: 1 },
    }),
  )
  upload(
    @Req() request: TicketedRequest,
    @UploadedFile() file: ReceivedUpload | undefined,
  ): Promise<StoredSource | StoredImage> {
    if (!file) {
      throw new BadRequestException(
        'Aucun fichier reçu : envoyez-le dans le champ « file ».',
      );
    }
    return this.uploads.store(request.uploadTicket, file);
  }
}
