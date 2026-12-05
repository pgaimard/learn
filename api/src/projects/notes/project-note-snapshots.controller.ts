import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ObjectSnapshotSummary } from '../../snapshots/object-snapshots.service.js';
import {
  ProjectNotesService,
  ProjectNoteWithProject,
} from './project-notes.service.js';

// Un identifiant non numérique désigne une version qui n'existe pas.
const parseId = new ParseIntPipe({
  exceptionFactory: () =>
    new NotFoundException('Cette version du document n’existe pas.'),
});

@Controller('project-notes/:noteId/snapshots')
export class ProjectNoteSnapshotsController {
  constructor(private readonly notesService: ProjectNotesService) {}

  @Get()
  findAll(
    @Param('noteId', parseId) noteId: number,
  ): Promise<ObjectSnapshotSummary[]> {
    return this.notesService.listSnapshots(noteId);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  restore(
    @Param('noteId', parseId) noteId: number,
    @Param('id', parseId) id: number,
  ): Promise<ProjectNoteWithProject> {
    return this.notesService.restoreSnapshot(noteId, id);
  }
}
