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
  ProjectModelsService,
  ProjectModelState,
} from './project-models.service.js';

// Un identifiant non numérique désigne une version qui n'existe pas.
const parseId = new ParseIntPipe({
  exceptionFactory: () =>
    new NotFoundException('Cette version du modèle n’existe pas.'),
});

@Controller('projects/:projectId/model/snapshots')
export class ProjectModelSnapshotsController {
  constructor(private readonly modelsService: ProjectModelsService) {}

  @Get()
  findAll(
    @Param('projectId', parseId) projectId: number,
  ): Promise<ObjectSnapshotSummary[]> {
    return this.modelsService.listSnapshots(projectId);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  restore(
    @Param('projectId', parseId) projectId: number,
    @Param('id', parseId) id: number,
  ): Promise<ProjectModelState> {
    return this.modelsService.restoreSnapshot(projectId, id);
  }
}
