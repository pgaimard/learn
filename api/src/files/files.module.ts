import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Project } from '../projects/project.entity.js';
import { UeModule } from '../ue/ue.module.js';
import { FileOwnersService } from './file-owners.service.js';
import { FileStorageService } from './file-storage.service.js';
import { FilesController } from './files.controller.js';
import { FilesService } from './files.service.js';
import { Folder } from './folders/folder.entity.js';
import { FoldersController } from './folders/folders.controller.js';
import { CourseFoldersService } from './folders/course-folders.service.js';
import { FoldersService } from './folders/folders.service.js';
import { StoredFile } from './stored-file.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([Folder, StoredFile, Project]), UeModule],
  controllers: [FoldersController, FilesController],
  providers: [
    FoldersService,
    FilesService,
    FileOwnersService,
    FileStorageService,
    CourseFoldersService,
  ],
  exports: [CourseFoldersService, FilesService, FoldersService],
})
export class FilesModule {}
