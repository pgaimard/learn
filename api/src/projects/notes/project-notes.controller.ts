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
  Put,
} from '@nestjs/common';
import { CreateProjectNoteDto } from './dto/create-project-note.dto.js';
import { ReorderProjectNotesDto } from './dto/reorder-project-notes.dto.js';
import { UpdateProjectNoteDto } from './dto/update-project-note.dto.js';
import {
  ProjectNoteSummary,
  ProjectNotesService,
  ProjectNoteWithProject,
} from './project-notes.service.js';

// Un identifiant non numérique désigne une ressource qui n'existe pas.
const parseProjectId = new ParseIntPipe({
  exceptionFactory: () => new NotFoundException('Ce projet n’existe pas.'),
});
const parseId = new ParseIntPipe({
  exceptionFactory: () => new NotFoundException('Ce document n’existe pas.'),
});

@Controller()
export class ProjectNotesController {
  constructor(private readonly notesService: ProjectNotesService) {}

  @Get('projects/:projectId/notes')
  findAll(
    @Param('projectId', parseProjectId) projectId: number,
  ): Promise<ProjectNoteSummary[]> {
    return this.notesService.findAll(projectId);
  }

  @Post('projects/:projectId/notes')
  create(
    @Param('projectId', parseProjectId) projectId: number,
    @Body() input: CreateProjectNoteDto,
  ): Promise<ProjectNoteWithProject> {
    return this.notesService.create(projectId, input);
  }

  @Put('projects/:projectId/notes/order')
  reorder(
    @Param('projectId', parseProjectId) projectId: number,
    @Body() input: ReorderProjectNotesDto,
  ): Promise<ProjectNoteSummary[]> {
    return this.notesService.reorder(projectId, input.ids);
  }

  @Get('project-notes/:id')
  findOne(@Param('id', parseId) id: number): Promise<ProjectNoteWithProject> {
    return this.notesService.findOne(id);
  }

  @Patch('project-notes/:id')
  update(
    @Param('id', parseId) id: number,
    @Body() changes: UpdateProjectNoteDto,
  ): Promise<ProjectNoteWithProject> {
    return this.notesService.update(id, changes);
  }

  @Delete('project-notes/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', parseId) id: number): Promise<void> {
    return this.notesService.remove(id);
  }
}
