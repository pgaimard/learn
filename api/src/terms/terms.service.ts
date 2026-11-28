import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  QueryFailedError,
  Repository,
} from 'typeorm';
import {
  collectFigures,
  FigureReference,
} from '../courses/content/collect-figures.js';
import { ContentNode, EMPTY_CONTENT } from '../courses/content/content-node.js';
import { extractPlainText } from '../courses/content/extract-plain-text.js';
import { validateContent } from '../courses/content/validate-content.js';
import { Course } from '../courses/course.entity.js';
import type { SnapshotOrigin } from '../courses/snapshots/course-snapshot.entity.js';
import {
  ObjectSnapshotsService,
  ObjectSnapshotSummary,
  SnapshotTarget,
} from '../snapshots/object-snapshots.service.js';
import { Ue } from '../ue/ue.entity.js';
import { CreateTermDto } from './dto/create-term.dto.js';
import { ListTermsDto } from './dto/list-terms.dto.js';
import { TermImage } from './images/term-image.entity.js';
import { TermImagesService } from './images/term-images.service.js';
import { resolveExpandedForm } from './term-rules.js';
import { Term } from './term.entity.js';
import type { TermType } from './term.entity.js';

const UNIQUE_VIOLATION = '23505';
const EXCERPT_LENGTH = 200;

export interface TermSummary extends Pick<
  Term,
  'id' | 'type' | 'label' | 'expandedForm'
> {
  // Début de la définition en texte brut.
  excerpt: string;
  // Code de l'UE du terme, et cours dont il est issu ; null s'il n'en a pas.
  ueCode: string;
  courseId: number | null;
  courseTitle: string | null;
}

// État d'un terme gardé dans un instantané : tout ce qu'une écriture peut changer.
export type TermState = Pick<
  Term,
  'type' | 'label' | 'expandedForm' | 'content' | 'ueId' | 'courseId'
>;

// Ce qu'une création reçoit, de l'interface (DTO validé) ou de l'IA ; une modification
// n'en donne qu'une partie.
export type TermInput = Omit<CreateTermDto, 'content'> & { content?: object };
export type TermChanges = Partial<TermInput>;

// Écriture de l'IA : la date de modification du terme qu'elle a lue (ISO 8601).
export interface AiWrite {
  readAt: string;
}

function targetOf(id: number): SnapshotTarget {
  return { type: 'term', id };
}

type Origin = Pick<Term, 'ueId' | 'courseId'>;
// À la création, l'UE n'est pas encore connue.
type CurrentOrigin = { ueId: number | null; courseId: number | null };
type OriginRequest = Pick<TermChanges, 'ueCode' | 'courseId'>;

@Injectable()
export class TermsService {
  constructor(
    @InjectRepository(Term) private readonly terms: Repository<Term>,
    @InjectRepository(Ue) private readonly ues: Repository<Ue>,
    @InjectRepository(Course) private readonly courses: Repository<Course>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly imagesService: TermImagesService,
    private readonly snapshots: ObjectSnapshotsService,
  ) {}

  async findAll(filters: ListTermsDto): Promise<TermSummary[]> {
    const query = this.terms
      .createQueryBuilder('term')
      .select('term.id', 'id')
      .addSelect('term.type', 'type')
      .addSelect('term.label', 'label')
      .addSelect('term.expanded_form', 'expandedForm')
      .addSelect('left(term.plain_text, :length)', 'excerpt')
      .leftJoin('term.ue', 'ue')
      .addSelect('ue.code', 'ueCode')
      .leftJoin('term.course', 'course')
      .addSelect('course.id', 'courseId')
      .addSelect('course.title', 'courseTitle')
      .setParameter('length', EXCERPT_LENGTH)
      .orderBy('term.label', 'ASC')
      .addOrderBy('term.id', 'ASC');
    if (filters.type) {
      query.andWhere('term.type = :type', { type: filters.type });
    }
    if (filters.ue !== undefined) {
      const ue = await this.findUe(filters.ue, NotFoundException);
      query.andWhere('term.ue_id = :ueId', { ueId: ue.id });
    }
    if (filters.course !== undefined) {
      query.andWhere('term.course_id = :courseId', {
        courseId: filters.course,
      });
    }
    return query.getRawMany<TermSummary>();
  }

  async findById(id: number): Promise<Term> {
    const term = await this.terms
      .createQueryBuilder('term')
      .leftJoinAndSelect('term.ue', 'ue')
      .leftJoin('term.course', 'course')
      .addSelect(['course.id', 'course.title'])
      .where('term.id = :id', { id })
      .getOne();
    if (!term) {
      throw new NotFoundException('Ce terme n’existe pas.');
    }
    return term;
  }

  // Terme de même type et de même libellé dans l'UE, sans tenir compte de la casse.
  async findDuplicate(
    ueCode: string,
    type: TermType,
    label: string,
  ): Promise<Pick<Term, 'id'> | null> {
    const ue = await this.findUe(ueCode, BadRequestException);
    return this.terms
      .createQueryBuilder('term')
      .select('term.id')
      .where('term.ue_id = :ueId', { ueId: ue.id })
      .andWhere('term.type = :type', { type })
      .andWhere('lower(term.label) = lower(:label)', { label })
      .getOne();
  }

  // author : une création par l'IA est inscrite dans les versions du terme.
  async create(
    input: TermInput,
    author: 'editor' | 'ai' = 'editor',
  ): Promise<Term> {
    const content = checkContent(input.content ?? EMPTY_CONTENT);
    if (collectFigures(content).length > 0) {
      throw new BadRequestException(
        'Les images s’ajoutent une fois le terme créé.',
      );
    }
    const origin = await this.resolveOrigin(input, {
      ueId: null,
      courseId: null,
    });
    const term = this.terms.create({
      type: input.type,
      label: input.label,
      expandedForm: resolveExpandedForm(input.type, input.expandedForm, null),
      content,
      plainText: extractPlainText(content),
      ...origin,
    });
    const saved = await this.dataSource.transaction(async (manager) => {
      const created = await this.save(manager, term);
      if (author === 'ai') {
        await this.snapshots.recordCreation(
          manager,
          targetOf(created.id),
          created.label,
        );
      }
      return created;
    });
    return this.findById(saved.id);
  }

  // ai : écriture de l'IA. Elle est refusée si le terme a changé depuis sa lecture, et
  // l'état d'avant est gardé dans un instantané.
  async update(id: number, changes: TermChanges, ai?: AiWrite): Promise<Term> {
    const current = await this.findById(id);
    const type = changes.type ?? current.type;
    const origin = await this.resolveOrigin(changes, current);
    const updates: Partial<Term> = {
      type,
      label: changes.label ?? current.label,
      expandedForm: resolveExpandedForm(
        type,
        changes.expandedForm,
        current.expandedForm,
      ),
      ...origin,
    };
    const term = this.terms.create({ id, ...updates });
    let figures: FigureReference[] | null = null;
    if (changes.content !== undefined) {
      term.content = checkContent(changes.content);
      term.plainText = extractPlainText(term.content);
      figures = collectFigures(term.content);
      await this.imagesService.assertFiguresExist(id, figures);
    }
    // Le terme, son instantané et ses images changent ensemble ou pas du tout.
    const unused = await this.dataSource.transaction(async (manager) => {
      if (ai) {
        await this.assertUnchanged(manager, id, ai.readAt);
        await this.takeSnapshot(manager, id, 'ai');
      }
      await this.save(manager, term);
      return figures ? this.reconcileImages(manager, id, figures) : [];
    });
    await this.imagesService.removeFiles(unused);
    return this.findById(id);
  }

  async remove(id: number): Promise<void> {
    const term = await this.findById(id);
    const images = await this.imagesService.findByTerm(id);
    await this.dataSource.transaction(async (manager) => {
      await this.snapshots.removeFor(manager, targetOf(id));
      await manager.delete(Term, { id: term.id });
    });
    await this.imagesService.removeFiles(images);
  }

  async listSnapshots(id: number): Promise<ObjectSnapshotSummary[]> {
    await this.findById(id);
    return this.snapshots.list(targetOf(id));
  }

  // Garde l'état du terme tel qu'il est en base, à prendre avant de le modifier. À appeler
  // dans la transaction de l'écriture.
  async takeSnapshot(
    manager: EntityManager,
    id: number,
    origin: SnapshotOrigin,
  ): Promise<void> {
    const term = await manager.findOneByOrFail(Term, { id });
    const state: TermState = {
      type: term.type,
      label: term.label,
      expandedForm: term.expandedForm,
      content: term.content,
      ueId: term.ueId,
      courseId: term.courseId,
    };
    await this.snapshots.take(manager, targetOf(id), origin, term.label, state);
  }

  // Remet le terme dans l'état d'un de ses instantanés. L'état actuel est d'abord gardé :
  // une restauration se défait comme toute autre écriture.
  async restoreSnapshot(id: number, snapshotId: number): Promise<Term> {
    const current = await this.findById(id);
    const state = await this.snapshots.findState<TermState>(
      targetOf(id),
      snapshotId,
    );
    // L'instantané a pu être pris sous d'anciennes règles : il repasse par la liste blanche.
    const content = checkContent(state.content);
    const figures = collectFigures(content);
    await this.imagesService.assertFiguresExist(id, figures);
    const term = this.terms.create({
      id,
      type: state.type,
      label: state.label,
      expandedForm: state.expandedForm,
      content,
      plainText: extractPlainText(content),
      ...(await this.restoredOrigin(state, current)),
    });
    const unused = await this.dataSource.transaction(async (manager) => {
      await this.takeSnapshot(manager, id, 'restore');
      await this.save(manager, term);
      return this.reconcileImages(manager, id, figures);
    });
    await this.imagesService.removeFiles(unused);
    return this.findById(id);
  }

  // Verrouille le terme le temps de l'écriture et refuse si sa date de modification n'est
  // plus celle qui a été lue.
  private async assertUnchanged(
    manager: EntityManager,
    id: number,
    readAt: string,
  ): Promise<void> {
    const term = await manager.findOneOrFail(Term, {
      select: { id: true, updatedAt: true },
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (term.updatedAt.toISOString() !== readAt) {
      throw new ConflictException(
        'Ce terme a changé depuis sa lecture : relisez-le avant de le modifier.',
      );
    }
  }

  // Images que les instantanés du terme montrent encore : elles ne doivent pas être
  // effacées, sans quoi une restauration afficherait des images manquantes.
  async snapshotImageIds(
    manager: EntityManager,
    id: number,
  ): Promise<number[]> {
    const states = await this.snapshots.statesOf<TermState>(
      manager,
      targetOf(id),
    );
    const ids = states
      .flatMap((state) => collectFigures(state.content))
      .map((figure) => figure.imageId);
    return [...new Set(ids)];
  }

  // Supprime les images que ni la définition ni un instantané du terme n'utilisent plus.
  private async reconcileImages(
    manager: EntityManager,
    id: number,
    figures: FigureReference[],
  ): Promise<TermImage[]> {
    const kept = await this.snapshotImageIds(manager, id);
    return this.imagesService.reconcile(manager, id, figures, kept);
  }

  // UE et cours d'origine de l'état restauré ; un cours disparu depuis n'est pas remis,
  // et un terme dont l'UE d'alors n'existe plus reste dans la sienne.
  private async restoredOrigin(
    state: TermState,
    current: Term,
  ): Promise<Origin> {
    if (!(await this.ues.existsBy({ id: state.ueId }))) {
      return { ueId: current.ueId, courseId: current.courseId };
    }
    const hasCourse =
      state.courseId !== null &&
      (await this.courses.existsBy({ id: state.courseId, ueId: state.ueId }));
    return { ueId: state.ueId, courseId: hasCourse ? state.courseId : null };
  }

  // Un cours d'origine impose son UE ; sans cours, l'UE se choisit, mais il en faut une.
  private async resolveOrigin(
    request: OriginRequest,
    current: CurrentOrigin,
  ): Promise<Origin> {
    const courseId =
      request.courseId === undefined ? current.courseId : request.courseId;
    if (courseId !== null) {
      return this.resolveCourseOrigin(courseId, request.ueCode);
    }
    if (request.ueCode === undefined && current.ueId !== null) {
      return { ueId: current.ueId, courseId: null };
    }
    if (request.ueCode === undefined || request.ueCode === null) {
      throw new BadRequestException('Un terme appartient à une UE.');
    }
    const ue = await this.findUe(request.ueCode, BadRequestException);
    return { ueId: ue.id, courseId: null };
  }

  private async resolveCourseOrigin(
    courseId: number,
    ueCode: string | null | undefined,
  ): Promise<Origin> {
    const course = await this.courses.findOne({
      select: { id: true, ueId: true },
      where: { id: courseId },
    });
    if (!course) {
      throw new BadRequestException('Le cours d’origine n’existe pas.');
    }
    if (typeof ueCode === 'string') {
      const ue = await this.findUe(ueCode, BadRequestException);
      if (ue.id !== course.ueId) {
        throw new BadRequestException(
          'Le cours d’origine n’appartient pas à cette UE.',
        );
      }
    }
    return { ueId: course.ueId, courseId: course.id };
  }

  private async findUe(
    code: string,
    Failure: typeof BadRequestException | typeof NotFoundException,
  ): Promise<Ue> {
    const ue = await this.ues.findOneBy({ code: code.trim().toUpperCase() });
    if (!ue) {
      throw new Failure(`L’UE ${code} n’existe pas.`);
    }
    return ue;
  }

  private async save(manager: EntityManager, term: Term): Promise<Term> {
    try {
      return await manager.save(term);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(duplicateMessage(term));
      }
      throw error;
    }
  }
}

function duplicateMessage(term: Pick<Term, 'type' | 'label'>): string {
  const kind = term.type === 'acronym' ? 'les acronymes' : 'les définitions';
  return `« ${term.label} » existe déjà dans ${kind} de cette UE.`;
}

function checkContent(content: unknown): ContentNode {
  const errors = validateContent(content);
  if (errors.length > 0) {
    throw new BadRequestException(errors);
  }
  return content as ContentNode;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string }).code === UNIQUE_VIOLATION
  );
}
