import {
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
} from '@nestjs/common';
import { FileOwnersService } from '../file-owners.service.js';
import { CreateFolderDto, UpdateFolderDto } from './folder.dto.js';
import { FolderSummary, FoldersService } from './folders.service.js';

// Un identifiant non numérique désigne un dossier qui n'existe pas.
const parseId = new ParseIntPipe({
  exceptionFactory: () => new NotFoundException('Ce dossier n’existe pas.'),
});

const parseProjectId = new ParseIntPipe({
  exceptionFactory: () => new NotFoundException('Ce projet n’existe pas.'),
});

@Controller()
export class FoldersController {
  constructor(
    private readonly foldersService: FoldersService,
    private readonly owners: FileOwnersService,
  ) {}

  @Get('ues/:code/folders')
  async findAllByUe(@Param('code') code: string): Promise<FolderSummary[]> {
    return this.foldersService.findAll(await this.owners.ofUe(code));
  }

  @Post('ues/:code/folders')
  async createInUe(
    @Param('code') code: string,
    @Body() input: CreateFolderDto,
  ): Promise<FolderSummary> {
    return this.foldersService.create(await this.owners.ofUe(code), input);
  }

  @Get('projects/:projectId/folders')
  async findAllByProject(
    @Param('projectId', parseProjectId) projectId: number,
  ): Promise<FolderSummary[]> {
    return this.foldersService.findAll(await this.owners.ofProject(projectId));
  }

  @Post('projects/:projectId/folders')
  async createInProject(
    @Param('projectId', parseProjectId) projectId: number,
    @Body() input: CreateFolderDto,
  ): Promise<FolderSummary> {
    return this.foldersService.create(
      await this.owners.ofProject(projectId),
      input,
    );
  }

  @Patch('folders/:id')
  update(
    @Param('id', parseId) id: number,
    @Body() changes: UpdateFolderDto,
  ): Promise<FolderSummary> {
    return this.foldersService.update(id, changes);
  }

  @Delete('folders/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', parseId) id: number): Promise<void> {
    return this.foldersService.remove(id);
  }
}
