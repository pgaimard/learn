import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  collectFigures,
  FigureReference,
} from '../../courses/content/collect-figures.js';
import {
  ContentNode,
  EMPTY_CONTENT,
} from '../../courses/content/content-node.js';
import { extractPlainText } from '../../courses/content/extract-plain-text.js';
import { validateContent } from '../../courses/content/validate-content.js';
import { Project } from '../project.entity.js';
import { ProjectsService } from '../projects.service.js';
import { CreateProjectNoteDto } from './dto/create-project-note.dto.js';
import { UpdateProjectNoteDto } from './dto/update-project-note.dto.js';
import { ProjectNoteImagesService } from './images/project-note-images.service.js';
import { ProjectNote } from './project-note.entity.js';

const EXCERPT_LENGTH = 200;

export interface ProjectNoteSummary extends Pick<
  ProjectNote,
  'id' | 'title' | 'position' | 'updatedAt'
> {
  // Début de la note en texte brut.
  excerpt: string;
}

export type ProjectNoteWithProject = ProjectNote & {
  project: Pick<Project, 'id' | 'name'>;
};

@Injectable()
export class ProjectNotesService {
  constructor(
    @InjectRepository(ProjectNote)
    private readonly notes: Repository<ProjectNote>,
    private readonly projects: ProjectsService,
    private readonly imagesService: ProjectNoteImagesService,
  ) {}

  async findAll(projectId: number): Promise<ProjectNoteSummary[]> {
    await this.projects.findOne(projectId);
    return this.notes
      .createQueryBuilder('note')
      .select('note.id', 'id')
      .addSelect('note.title', 'title')
      .addSelect('note.position', 'position')
      .addSelect('note.updated_at', 'updatedAt')
      .addSelect('left(note.plain_text, :length)', 'excerpt')
      .where('note.project_id = :projectId', { projectId })
      .setParameter('length', EXCERPT_LENGTH)
      .orderBy('note.position', 'ASC')
      .addOrderBy('note.id', 'ASC')
      .getRawMany<ProjectNoteSummary>();
  }

  async findOne(id: number): Promise<ProjectNoteWithProject> {
    const note = await this.notes.findOneBy({ id });
    if (!note) {
      throw new NotFoundException('Ce document n’existe pas.');
    }
    const { id: projectId, name } = await this.projects.findOne(note.projectId);
    return { ...note, project: { id: projectId, name } };
  }

  // Une nouvelle note est vide et se place à la suite des autres.
  async create(
    projectId: number,
    input: CreateProjectNoteDto,
  ): Promise<ProjectNoteWithProject> {
    await this.projects.findOne(projectId);
    const last = await this.notes.maximum('position', { projectId });
    const note = await this.notes.save(
      this.notes.create({
        projectId,
        title: input.title,
        position: (last ?? 0) + 1,
        content: EMPTY_CONTENT,
        plainText: '',
      }),
    );
    return this.findOne(note.id);
  }

  async update(
    id: number,
    changes: UpdateProjectNoteDto,
  ): Promise<ProjectNoteWithProject> {
    const note = await this.findOne(id);
    const updates: Partial<ProjectNote> = { revision: note.revision + 1 };
    if (changes.title !== undefined) {
      updates.title = changes.title;
    }
    let figures: FigureReference[] | null = null;
    if (changes.content !== undefined) {
      updates.content = checkContent(changes.content);
      updates.plainText = extractPlainText(updates.content);
      figures = collectFigures(updates.content);
      await this.imagesService.assertFiguresExist(id, figures);
    }
    // Le document et ses images changent ensemble ou pas du tout.
    const unused = await this.notes.manager.transaction(async (manager) => {
      await manager.save(this.notes.create({ id, ...updates }));
      return figures ? this.imagesService.reconcile(manager, id, figures) : [];
    });
    await this.imagesService.removeFiles(unused);
    return this.findOne(id);
  }

  // Réordonne les notes d'un projet : la liste doit les contenir toutes, une fois chacune.
  async reorder(
    projectId: number,
    ids: number[],
  ): Promise<ProjectNoteSummary[]> {
    const existing = await this.findAll(projectId);
    const known = new Set(existing.map((note) => note.id));
    if (
      ids.length !== existing.length ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => !known.has(id))
    ) {
      throw new BadRequestException(
        'L’ordre doit contenir tous les documents du projet, une fois chacun.',
      );
    }
    await this.notes.manager.transaction(async (manager) => {
      for (const [index, id] of ids.entries()) {
        await manager.update(ProjectNote, { id }, { position: index + 1 });
      }
    });
    return this.findAll(projectId);
  }

  async remove(id: number): Promise<void> {
    const note = await this.findOne(id);
    const images = await this.imagesService.findByNote(id);
    await this.notes.delete({ id: note.id });
    await this.imagesService.removeFiles(images);
  }
}

function checkContent(content: unknown): ContentNode {
  const errors = validateContent(content);
  if (errors.length > 0) {
    throw new BadRequestException(errors);
  }
  return content as ContentNode;
}
