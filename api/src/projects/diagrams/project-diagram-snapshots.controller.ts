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
  ProjectDiagramsService,
  ProjectDiagramWithProject,
} from './project-diagrams.service.js';

// Un identifiant non numérique désigne une version qui n'existe pas.
const parseId = new ParseIntPipe({
  exceptionFactory: () =>
    new NotFoundException('Cette version du schéma n’existe pas.'),
});

@Controller('project-diagrams/:diagramId/snapshots')
export class ProjectDiagramSnapshotsController {
  constructor(private readonly diagramsService: ProjectDiagramsService) {}

  @Get()
  findAll(
    @Param('diagramId', parseId) diagramId: number,
  ): Promise<ObjectSnapshotSummary[]> {
    return this.diagramsService.listSnapshots(diagramId);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  restore(
    @Param('diagramId', parseId) diagramId: number,
    @Param('id', parseId) id: number,
  ): Promise<ProjectDiagramWithProject> {
    return this.diagramsService.restoreSnapshot(diagramId, id);
  }
}
