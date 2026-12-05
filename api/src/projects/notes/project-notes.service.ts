import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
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
import type { SnapshotOrigin } from '../../courses/snapshots/course-snapshot.entity.js';
import {
  ObjectSnapshotsService,
  ObjectSnapshotSummary,
  SnapshotTarget,
} from '../../snapshots/object-snapshots.service.js';
import { Project } from '../project.entity.js';
import { ProjectsService } from '../projects.service.js';
import { CreateProjectNoteDto } from './dto/create-project-note.dto.js';
import { ProjectNoteImage } from './images/project-note-image.entity.js';
import { ProjectNoteImagesService } from './images/project-note-images.service.js';
import { ProjectNote } from './project-note.entity.js';

const EXCERPT_LENGTH = 200;
const STALE =
  'Ce document a changé depuis sa lecture : relisez-le avant de le modifier.';

// Ce qui change dans un document ; un champ absent reste tel quel.
export interface ProjectNoteChanges {
  title?: string;
  content?: object;
}

// Écriture de l'IA : la révision du document qu'elle a lue.
export interface AiWrite {
  revision: number;
}

// Ce qu'un instantané garde d'un document.
interface NoteState {
  title: string;
  content: ContentNode;
}

function targetOf(id: number): SnapshotTarget {
  return { type: 'project_note', id };
}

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
    private readonly snapshots: ObjectSnapshotsService,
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

  // Une écriture de l'IA (« ai ») n'est acceptée que sur la révision qu'elle a lue, et
  // l'état d'avant est gardé.
  async update(
    id: number,
    changes: ProjectNoteChanges,
    ai?: AiWrite,
  ): Promise<ProjectNoteWithProject> {
    await this.findOne(id);
    const updates: Partial<ProjectNote> = {};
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
    // Le document, son instantané et ses images changent ensemble ou pas du tout.
    const unused = await this.notes.manager.transaction(async (manager) => {
      const revision = await this.lockedRevision(manager, id);
      if (ai) {
        if (ai.revision !== revision) {
          throw new ConflictException(STALE);
        }
        await this.takeSnapshot(manager, id, 'ai');
      }
      await manager.save(
        this.notes.create({ id, ...updates, revision: revision + 1 }),
      );
      return figures ? this.reconcileImages(manager, id, figures) : [];
    });
    await this.imagesService.removeFiles(unused);
    return this.findOne(id);
  }

  // Inscrit dans les versions du document qu'il vient d'être créé par l'IA.
  async recordCreation(id: number): Promise<void> {
    const note = await this.findOne(id);
    await this.snapshots.recordCreation(
      this.notes.manager,
      targetOf(id),
      note.title,
    );
  }

  async listSnapshots(id: number): Promise<ObjectSnapshotSummary[]> {
    await this.findOne(id);
    return this.snapshots.list(targetOf(id));
  }

  // Remet le document dans l'état d'un de ses instantanés. L'état actuel est d'abord
  // gardé : une restauration se défait comme toute autre écriture.
  async restoreSnapshot(
    id: number,
    snapshotId: number,
  ): Promise<ProjectNoteWithProject> {
    await this.findOne(id);
    const state = await this.snapshots.findState<NoteState>(
      targetOf(id),
      snapshotId,
    );
    // L'instantané a pu être pris sous d'anciennes règles : il repasse par la liste blanche.
    const content = checkContent(state.content);
    const figures = collectFigures(content);
    await this.imagesService.assertFiguresExist(id, figures);
    const unused = await this.notes.manager.transaction(async (manager) => {
      const revision = await this.lockedRevision(manager, id);
      await this.takeSnapshot(manager, id, 'restore');
      await manager.save(
        this.notes.create({
          id,
          title: state.title,
          content,
          plainText: extractPlainText(content),
          revision: revision + 1,
        }),
      );
      return this.reconcileImages(manager, id, figures);
    });
    await this.imagesService.removeFiles(unused);
    return this.findOne(id);
  }

  // Verrouille le document le temps de l'écriture et rend sa révision.
  private async lockedRevision(
    manager: EntityManager,
    id: number,
  ): Promise<number> {
    const note = await manager.findOneOrFail(ProjectNote, {
      select: { id: true, revision: true },
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    return note.revision;
  }

  // Garde l'état du document tel qu'il est en base, à prendre avant de le modifier.
  private async takeSnapshot(
    manager: EntityManager,
    id: number,
    origin: SnapshotOrigin,
  ): Promise<void> {
    const note = await manager.findOneByOrFail(ProjectNote, { id });
    const state: NoteState = { title: note.title, content: note.content };
    await this.snapshots.take(manager, targetOf(id), origin, note.title, state);
  }

  // Supprime les images que ni le document ni un de ses instantanés n'utilisent plus : une
  // restauration ne doit pas afficher d'image manquante.
  private async reconcileImages(
    manager: EntityManager,
    id: number,
    figures: FigureReference[],
  ): Promise<ProjectNoteImage[]> {
    const states = await this.snapshots.statesOf<NoteState>(
      manager,
      targetOf(id),
    );
    const kept = states
      .flatMap((state) => collectFigures(state.content))
      .map((figure) => figure.imageId);
    return this.imagesService.reconcile(manager, id, figures, [
      ...new Set(kept),
    ]);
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
    await this.notes.manager.transaction(async (manager) => {
      await this.snapshots.removeFor(manager, targetOf(id));
      await manager.delete(ProjectNote, { id: note.id });
    });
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
