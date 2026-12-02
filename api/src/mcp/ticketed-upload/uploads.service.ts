import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { buildImageSource } from '../../courses/content/collect-figures.js';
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

// Image enregistrée : l'adresse à écrire dans le Markdown, et la ligne toute faite.
export interface StoredImage {
  course: number;
  src: string;
  markdown: string;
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

  store(
    ticket: RedeemedTicket,
    upload: ReceivedUpload,
  ): Promise<StoredSource | StoredImage> {
    return ticket.kind === 'image'
      ? this.storeImage(ticket, upload)
      : this.storeSource(ticket, upload);
  }

  // Enregistre l'image dans le cours, avec les contrôles de l'envoi depuis l'éditeur :
  // format reconnu à son contenu (PNG, JPEG ou SVG assaini), 5 Mo au plus, refus si le
  // cours est ouvert dans l'éditeur.
  private async storeImage(
    ticket: RedeemedTicket,
    upload: ReceivedUpload,
  ): Promise<StoredImage> {
    const alt = ticket.altText ?? '';
    const image = await this.coursesService.addImage(
      ticket.courseId,
      upload.buffer,
      alt,
    );
    const src = buildImageSource('courses', ticket.courseId, image.id);
    return { course: ticket.courseId, src, markdown: `![${alt}](${src})` };
  }

  // Range le document dans le dossier de fichiers du cours, sous le nom annoncé à la
  // demande du billet. Un nom déjà pris est numéroté : rien n'est remplacé.
  private async storeSource(
    ticket: RedeemedTicket,
    upload: ReceivedUpload,
  ): Promise<StoredSource> {
    const course = await this.coursesService.findById(ticket.courseId);
    const folder = await this.dataSource.transaction((manager) =>
      this.courseFolders.attach(manager, course),
    );
    const file = await this.filesService.upload(
      { ueId: course.ueId, projectId: null },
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
