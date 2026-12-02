import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { attachmentDisposition } from './file-name.js';
import { FileOwnersService } from './file-owners.service.js';
import { ListFilesDto, UpdateFileDto, UploadFileDto } from './file.dto.js';
import {
  FilesService,
  FileSummary,
  MAX_FILE_SIZE,
  ReceivedUpload,
} from './files.service.js';

// Un identifiant non numérique désigne un fichier qui n'existe pas.
const parseId = new ParseIntPipe({
  exceptionFactory: () => new NotFoundException('Ce fichier n’existe pas.'),
});

const parseProjectId = new ParseIntPipe({
  exceptionFactory: () => new NotFoundException('Ce projet n’existe pas.'),
});

// Un octet de marge : le dépassement est signalé par le service, en français.
const receiveFile = FileInterceptor('file', {
  limits: { fileSize: MAX_FILE_SIZE + 1, files: 1 },
  // Sans cela, un nom de fichier accentué arrive mal décodé.
  defParamCharset: 'utf8',
});

function received(file: ReceivedUpload | undefined): ReceivedUpload {
  if (!file) {
    throw new BadRequestException('Aucun fichier reçu.');
  }
  return file;
}

@Controller()
export class FilesController {
  constructor(
    private readonly filesService: FilesService,
    private readonly owners: FileOwnersService,
  ) {}

  @Get('ues/:code/files')
  async findAllByUe(
    @Param('code') code: string,
    @Query() filters: ListFilesDto,
  ): Promise<FileSummary[]> {
    const owner = await this.owners.ofUe(code);
    return this.filesService.findAll(owner, filters.folder ?? null);
  }

  @Post('ues/:code/files')
  @UseInterceptors(receiveFile)
  async uploadToUe(
    @Param('code') code: string,
    @UploadedFile() file: ReceivedUpload | undefined,
    @Body() body: UploadFileDto,
  ): Promise<FileSummary> {
    const upload = received(file);
    const owner = await this.owners.ofUe(code);
    return this.filesService.upload(owner, body.folderId ?? null, upload);
  }

  @Get('projects/:projectId/files')
  async findAllByProject(
    @Param('projectId', parseProjectId) projectId: number,
    @Query() filters: ListFilesDto,
  ): Promise<FileSummary[]> {
    const owner = await this.owners.ofProject(projectId);
    return this.filesService.findAll(owner, filters.folder ?? null);
  }

  @Post('projects/:projectId/files')
  @UseInterceptors(receiveFile)
  async uploadToProject(
    @Param('projectId', parseProjectId) projectId: number,
    @UploadedFile() file: ReceivedUpload | undefined,
    @Body() body: UploadFileDto,
  ): Promise<FileSummary> {
    const upload = received(file);
    const owner = await this.owners.ofProject(projectId);
    return this.filesService.upload(owner, body.folderId ?? null, upload);
  }

  @Get('files/:id/download')
  async download(
    @Param('id', parseId) id: number,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { file, stream } = await this.filesService.open(id);
    // Toujours en pièce jointe et sous un type neutre : un fichier envoyé n'est jamais
    // affiché ni exécuté dans l'application, quel que soit son contenu.
    response.set({
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(file.size),
      'Content-Disposition': attachmentDisposition(file.name),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store',
    });
    return new StreamableFile(stream);
  }

  @Patch('files/:id')
  update(
    @Param('id', parseId) id: number,
    @Body() changes: UpdateFileDto,
  ): Promise<FileSummary> {
    return this.filesService.update(id, changes);
  }

  @Delete('files/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', parseId) id: number): Promise<void> {
    return this.filesService.remove(id);
  }
}
