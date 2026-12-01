import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FilesModule } from '../files/files.module.js';
import { ImageStorageModule } from '../courses/images/image-storage.module.js';
import { ProjectNoteImage } from './notes/images/project-note-image.entity.js';
import { ProjectNoteImagesController } from './notes/images/project-note-images.controller.js';
import { ProjectNoteImagesService } from './notes/images/project-note-images.service.js';
import { ProjectNote } from './notes/project-note.entity.js';
import { ProjectNotesController } from './notes/project-notes.controller.js';
import { ProjectNotesService } from './notes/project-notes.service.js';
import { Project } from './project.entity.js';
import { ProjectsController } from './projects.controller.js';
import { ProjectsService } from './projects.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Project, ProjectNote, ProjectNoteImage]),
    ImageStorageModule,
    FilesModule,
  ],
  controllers: [
    ProjectsController,
    ProjectNotesController,
    ProjectNoteImagesController,
  ],
  providers: [ProjectsService, ProjectNotesService, ProjectNoteImagesService],
})
export class ProjectsModule {}
