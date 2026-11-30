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
import { CreateProjectDto } from './dto/create-project.dto.js';
import { UpdateProjectDto } from './dto/update-project.dto.js';
import { Project } from './project.entity.js';
import { ProjectsService } from './projects.service.js';

const parseId = new ParseIntPipe({
  exceptionFactory: () => new NotFoundException('Ce projet n’existe pas.'),
});

@Controller('projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  findAll(): Promise<Project[]> {
    return this.projectsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id', parseId) id: number): Promise<Project> {
    return this.projectsService.findOne(id);
  }

  @Post()
  create(@Body() input: CreateProjectDto): Promise<Project> {
    return this.projectsService.create(input);
  }

  @Patch(':id')
  update(
    @Param('id', parseId) id: number,
    @Body() changes: UpdateProjectDto,
  ): Promise<Project> {
    return this.projectsService.update(id, changes);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', parseId) id: number): Promise<void> {
    return this.projectsService.remove(id);
  }
}
