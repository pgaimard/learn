import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
} from '@nestjs/common';
import { EditProjectModelDto } from './edit-project-model.dto.js';
import { LogicalModel } from './logical-model.js';
import {
  ProjectModelsService,
  ProjectModelState,
} from './project-models.service.js';

// Un identifiant non numérique désigne un projet qui n'existe pas.
const parseProjectId = new ParseIntPipe({
  exceptionFactory: () => new NotFoundException('Ce projet n’existe pas.'),
});

@Controller('projects/:projectId/model')
export class ProjectModelsController {
  constructor(private readonly modelsService: ProjectModelsService) {}

  @Get()
  find(
    @Param('projectId', parseProjectId) projectId: number,
  ): Promise<ProjectModelState> {
    return this.modelsService.find(projectId);
  }

  @Get('logical')
  findLogical(
    @Param('projectId', parseProjectId) projectId: number,
  ): Promise<LogicalModel> {
    return this.modelsService.findLogical(projectId);
  }

  @Patch()
  edit(
    @Param('projectId', parseProjectId) projectId: number,
    @Body() input: EditProjectModelDto,
  ): Promise<ProjectModelState> {
    return this.modelsService.edit(projectId, input.revision, input.operations);
  }
}
