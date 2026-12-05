import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { ReadStream } from 'node:fs';
import { EntityManager, In, Not, Repository } from 'typeorm';
import { FigureReference } from '../../../courses/content/collect-figures.js';
import { prepareImage } from '../../../courses/images/course-images.service.js';
import { IMAGE_EXTENSIONS } from '../../../courses/images/detect-image-type.js';
import { ImageStorageService } from '../../../courses/images/image-storage.service.js';
import { ProjectNote } from '../project-note.entity.js';
import { ProjectNoteImage } from './project-note-image.entity.js';

// Images des documents de projet : mêmes règles et même stockage que les images de cours.
@Injectable()
export class ProjectNoteImagesService {
  constructor(
    @InjectRepository(ProjectNoteImage)
    private readonly images: Repository<ProjectNoteImage>,
    private readonly storage: ImageStorageService,
  ) {}

  async upload(
    noteId: number,
    data: Buffer,
    altText: string,
  ): Promise<ProjectNoteImage> {
    if (!(await this.images.manager.existsBy(ProjectNote, { id: noteId }))) {
      throw new NotFoundException('Ce document n’existe pas.');
    }
    const { content, mimeType } = prepareImage(data);
    const storageName = `${randomUUID()}.${IMAGE_EXTENSIONS[mimeType]}`;
    await this.storage.write(storageName, content);
    try {
      return await this.images.save(
        this.images.create({
          noteId,
          storageName,
          mimeType,
          size: content.length,
          altText,
        }),
      );
    } catch (error) {
      await this.storage.remove(storageName);
      throw error;
    }
  }

  async open(
    noteId: number,
    imageId: number,
  ): Promise<{ image: ProjectNoteImage; stream: ReadStream }> {
    const image = await this.images.findOneBy({ id: imageId, noteId });
    if (!image) {
      throw new NotFoundException('Cette image n’existe pas.');
    }
    return { image, stream: this.storage.open(image.storageName) };
  }

  findByNote(noteId: number): Promise<ProjectNoteImage[]> {
    return this.images.findBy({ noteId });
  }

  // Images de tous les documents d'un projet.
  findByProject(projectId: number): Promise<ProjectNoteImage[]> {
    return this.images
      .createQueryBuilder('image')
      .innerJoin(ProjectNote, 'note', 'note.id = image.note_id')
      .where('note.project_id = :projectId', { projectId })
      .getMany();
  }

  // Refuse un contenu qui référence une image inconnue ou venue d'ailleurs (un autre
  // document, un cours, un terme).
  async assertFiguresExist(
    noteId: number,
    figures: FigureReference[],
  ): Promise<void> {
    const ids = [...new Set(figures.map((figure) => figure.imageId))];
    const isForeign = figures.some(
      (figure) => figure.owner !== 'project-notes' || figure.ownerId !== noteId,
    );
    const known = await this.images.countBy({ noteId, id: In(ids) });
    if (isForeign || known !== ids.length) {
      throw new BadRequestException(
        'Le contenu référence une image qui n’appartient pas à ce document.',
      );
    }
  }

  // Aligne les images sur le contenu enregistré : met à jour les textes alternatifs et
  // supprime les lignes des images qui ne sont plus utilisées, sauf celles à garder pour les
  // instantanés. Renvoie ces dernières, dont
  // les fichiers restent à effacer une fois la transaction validée.
  async reconcile(
    manager: EntityManager,
    noteId: number,
    figures: FigureReference[],
    keptIds: number[] = [],
  ): Promise<ProjectNoteImage[]> {
    for (const figure of figures) {
      await manager.update(
        ProjectNoteImage,
        { id: figure.imageId, noteId },
        { altText: figure.altText },
      );
    }
    const usedIds = [...figures.map((figure) => figure.imageId), ...keptIds];
    const unused = await manager.findBy(ProjectNoteImage, {
      noteId,
      id: Not(In(usedIds)),
    });
    await manager.remove([...unused]);
    return unused;
  }

  async removeFiles(images: ProjectNoteImage[]): Promise<void> {
    await Promise.all(
      images.map((image) => this.storage.remove(image.storageName)),
    );
  }
}
