import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjectNote } from './notes/project-note.entity.js';
import { ProjectNotesController } from './notes/project-notes.controller.js';
import { ProjectNotesService } from './notes/project-notes.service.js';
import { Project } from './project.entity.js';
import { ProjectsController } from './projects.controller.js';
import { ProjectsService } from './projects.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Project, ProjectNote])],
  controllers: [ProjectsController, ProjectNotesController],
  providers: [ProjectsService, ProjectNotesService],
})
export class ProjectsModule {}
