import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CoursesService } from '../../courses/courses.service.js';
import { FilesService, ReceivedUpload } from '../../files/files.service.js';
import { CourseFoldersService } from '../../files/folders/course-folders.service.js';
import { RedeemedTicket } from './upload-tickets.service.js';

// Ce que l'envoi rend : où le document a été rangé, et sous quel nom.
export interface StoredSource {
  course: number;
  folder: string;
  file: { id: number; name: string; size: number };
}

// Réception d'un fichier envoyé avec un billet.
@Injectable()
export class UploadsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly coursesService: CoursesService,
    private readonly courseFolders: CourseFoldersService,
    private readonly filesService: FilesService,
  ) {}

  // Range le document dans le dossier de fichiers du cours, sous le nom annoncé à la
  // demande du billet. Un nom déjà pris est numéroté : rien n'est remplacé.
  async storeSource(
    ticket: RedeemedTicket,
    upload: ReceivedUpload,
  ): Promise<StoredSource> {
    const course = await this.coursesService.findById(ticket.courseId);
    const folder = await this.dataSource.transaction((manager) =>
      this.courseFolders.attach(manager, course),
    );
    const file = await this.filesService.upload(
      course.ue?.code ?? '',
      folder.id,
      {
        ...upload,
        originalname: ticket.fileName,
      },
    );
    return {
      course: course.id,
      folder: folder.name,
      file: { id: file.id, name: file.name, size: file.size },
    };
  }
}
