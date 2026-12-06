import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FilesModule } from '../files/files.module.js';
import { SnapshotsModule } from '../snapshots/snapshots.module.js';
import { ImageStorageModule } from '../courses/images/image-storage.module.js';
import { ProjectDiagram } from './diagrams/project-diagram.entity.js';
import { ProjectDiagramsController } from './diagrams/project-diagrams.controller.js';
import { ProjectDiagramsService } from './diagrams/project-diagrams.service.js';
import { ProjectModel } from './model/project-model.entity.js';
import { ProjectDiagramSnapshotsController } from './diagrams/project-diagram-snapshots.controller.js';
import { ProjectModelSnapshotsController } from './model/project-model-snapshots.controller.js';
import { ProjectModelsController } from './model/project-models.controller.js';
import { ProjectModelsService } from './model/project-models.service.js';
import { ProjectNoteImage } from './notes/images/project-note-image.entity.js';
import { ProjectNoteImagesController } from './notes/images/project-note-images.controller.js';
import { ProjectNoteImagesService } from './notes/images/project-note-images.service.js';
import { ProjectNote } from './notes/project-note.entity.js';
import { ProjectNoteSnapshotsController } from './notes/project-note-snapshots.controller.js';
import { ProjectNotesController } from './notes/project-notes.controller.js';
import { ProjectNotesService } from './notes/project-notes.service.js';
import { Project } from './project.entity.js';
import { ProjectsController } from './projects.controller.js';
import { ProjectsService } from './projects.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Project,
      ProjectNote,
      ProjectNoteImage,
      ProjectDiagram,
      ProjectModel,
    ]),
    ImageStorageModule,
    FilesModule,
    SnapshotsModule,
  ],
  controllers: [
    ProjectsController,
    ProjectNotesController,
    ProjectNoteSnapshotsController,
    ProjectNoteImagesController,
    ProjectDiagramsController,
    ProjectModelsController,
    ProjectDiagramSnapshotsController,
    ProjectModelSnapshotsController,
  ],
  providers: [
    ProjectsService,
    ProjectNotesService,
    ProjectNoteImagesService,
    ProjectDiagramsService,
    ProjectModelsService,
  ],
  exports: [
    ProjectsService,
    ProjectNotesService,
    ProjectNoteImagesService,
    ProjectDiagramsService,
    ProjectModelsService,
  ],
})
export class ProjectsModule {}
