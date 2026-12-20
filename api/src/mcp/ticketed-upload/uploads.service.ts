import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AssessmentImagesService } from '../../assessments/images/assessment-images.service.js';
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
  // Le cours ou le test où l'image est enregistrée.
  course?: number;
  test?: number;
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
    private readonly assessmentImages: AssessmentImagesService,
  ) {}

  async store(
    ticket: RedeemedTicket,
    upload: ReceivedUpload,
  ): Promise<StoredSource | StoredImage> {
    if (ticket.assessmentId !== null) {
      return this.storeTestImage(ticket.assessmentId, ticket, upload);
    }
    if (ticket.courseId === null) {
      throw new BadRequestException('Ce billet ne vise ni cours ni test.');
    }
    return ticket.kind === 'image'
      ? this.storeImage(ticket.courseId, ticket, upload)
      : this.storeSource(ticket.courseId, ticket, upload);
  }

  // Mêmes contrôles de format et de taille que pour une image de cours.
  private async storeTestImage(
    assessmentId: number,
    ticket: RedeemedTicket,
    upload: ReceivedUpload,
  ): Promise<StoredImage> {
    const alt = ticket.altText ?? '';
    const image = await this.assessmentImages.upload(
      assessmentId,
      upload.buffer,
      alt,
    );
    const src = buildImageSource('assessments', assessmentId, image.id);
    return { test: assessmentId, src, markdown: `![${alt}](${src})` };
  }

  // Enregistre l'image dans le cours, avec les contrôles de l'envoi depuis l'éditeur :
  // format reconnu à son contenu (PNG, JPEG ou SVG assaini), 5 Mo au plus, refus si le
  // cours est ouvert dans l'éditeur.
  private async storeImage(
    courseId: number,
    ticket: RedeemedTicket,
    upload: ReceivedUpload,
  ): Promise<StoredImage> {
    const alt = ticket.altText ?? '';
    const image = await this.coursesService.addImage(
      courseId,
      upload.buffer,
      alt,
    );
    const src = buildImageSource('courses', courseId, image.id);
    return { course: courseId, src, markdown: `![${alt}](${src})` };
  }

  // Range le document dans le dossier de fichiers du cours, sous le nom annoncé à la
  // demande du billet. Un nom déjà pris est numéroté : rien n'est remplacé.
  private async storeSource(
    courseId: number,
    ticket: RedeemedTicket,
    upload: ReceivedUpload,
  ): Promise<StoredSource> {
    const course = await this.coursesService.findById(courseId);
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
