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
import { CreateProjectDiagramDto } from './dto/create-project-diagram.dto.js';
import { UpdateProjectDiagramDto } from './dto/update-project-diagram.dto.js';
import { ProjectDiagram } from './project-diagram.entity.js';
import {
  ProjectDiagramsService,
  ProjectDiagramWithProject,
} from './project-diagrams.service.js';

// Un identifiant non numérique désigne une ressource qui n'existe pas.
const parseProjectId = new ParseIntPipe({
  exceptionFactory: () => new NotFoundException('Ce projet n’existe pas.'),
});
const parseId = new ParseIntPipe({
  exceptionFactory: () => new NotFoundException('Ce schéma n’existe pas.'),
});

@Controller()
export class ProjectDiagramsController {
  constructor(private readonly diagramsService: ProjectDiagramsService) {}

  @Get('projects/:projectId/diagrams')
  findAll(
    @Param('projectId', parseProjectId) projectId: number,
  ): Promise<ProjectDiagram[]> {
    return this.diagramsService.findAll(projectId);
  }

  @Post('projects/:projectId/diagrams')
  create(
    @Param('projectId', parseProjectId) projectId: number,
    @Body() input: CreateProjectDiagramDto,
  ): Promise<ProjectDiagramWithProject> {
    return this.diagramsService.create(projectId, input);
  }

  @Get('project-diagrams/:id')
  findOne(
    @Param('id', parseId) id: number,
  ): Promise<ProjectDiagramWithProject> {
    return this.diagramsService.findOne(id);
  }

  @Patch('project-diagrams/:id')
  update(
    @Param('id', parseId) id: number,
    @Body() changes: UpdateProjectDiagramDto,
  ): Promise<ProjectDiagramWithProject> {
    return this.diagramsService.update(id, changes);
  }

  @Delete('project-diagrams/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', parseId) id: number): Promise<void> {
    return this.diagramsService.remove(id);
  }
}
