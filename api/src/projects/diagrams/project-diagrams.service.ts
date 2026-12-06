import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import type { SnapshotOrigin } from '../../courses/snapshots/course-snapshot.entity.js';
import {
  DiagramEditError,
  DiagramOperation,
  editDiagram,
} from '../../diagrams/diagram-operations.js';
import { diagramText } from '../../diagrams/diagram-text.js';
import { Diagram, DIAGRAM_VERSION } from '../../diagrams/diagram.js';
import { validateDiagram } from '../../diagrams/validate-diagram.js';
import {
  ObjectSnapshotsService,
  ObjectSnapshotSummary,
  SnapshotTarget,
} from '../../snapshots/object-snapshots.service.js';
import { Project } from '../project.entity.js';
import { ProjectsService } from '../projects.service.js';
import { CreateProjectDiagramDto } from './dto/create-project-diagram.dto.js';
import { UpdateProjectDiagramDto } from './dto/update-project-diagram.dto.js';
import { ProjectDiagram } from './project-diagram.entity.js';

const EMPTY_DIAGRAM: Diagram = {
  version: DIAGRAM_VERSION,
  mode: 'free',
  nodes: [],
  edges: [],
};

const STALE =
  'Ce schéma a changé depuis sa lecture : relisez-le avant de le modifier.';

// Ce qu'un instantané garde d'un schéma.
interface DiagramState {
  name: string;
  diagram: Diagram;
}

function targetOf(id: number): SnapshotTarget {
  return { type: 'project_diagram', id };
}

export type ProjectDiagramWithProject = ProjectDiagram & {
  project: Pick<Project, 'id' | 'name'>;
};

@Injectable()
export class ProjectDiagramsService {
  constructor(
    @InjectRepository(ProjectDiagram)
    private readonly diagrams: Repository<ProjectDiagram>,
    private readonly projects: ProjectsService,
    private readonly snapshots: ObjectSnapshotsService,
  ) {}

  // Schémas d'un projet avec leur dessin, pour les afficher en vignettes.
  async findAll(projectId: number): Promise<ProjectDiagram[]> {
    await this.projects.findOne(projectId);
    return this.diagrams
      .createQueryBuilder('diagram')
      .where('diagram.project_id = :projectId', { projectId })
      .orderBy('lower(diagram.name)', 'ASC')
      .addOrderBy('diagram.id', 'ASC')
      .getMany();
  }

  async findOne(id: number): Promise<ProjectDiagramWithProject> {
    const diagram = await this.diagrams.findOneBy({ id });
    if (!diagram) {
      throw new NotFoundException('Ce schéma n’existe pas.');
    }
    const project = await this.projects.findOne(diagram.projectId);
    return { ...diagram, project: { id: project.id, name: project.name } };
  }

  // Un nouveau schéma est vide.
  async create(
    projectId: number,
    input: CreateProjectDiagramDto,
  ): Promise<ProjectDiagramWithProject> {
    await this.projects.findOne(projectId);
    const created = await this.diagrams.save(
      this.diagrams.create({
        projectId,
        name: input.name,
        diagram: { ...EMPTY_DIAGRAM, mode: input.mode ?? 'free' },
        plainText: '',
      }),
    );
    return this.findOne(created.id);
  }

  async update(
    id: number,
    changes: UpdateProjectDiagramDto,
  ): Promise<ProjectDiagramWithProject> {
    const current = await this.findOne(id);
    if (
      changes.revision !== undefined &&
      changes.revision !== current.revision
    ) {
      throw new ConflictException(
        'Ce schéma a changé depuis son ouverture : rechargez-le avant de le modifier.',
      );
    }
    const updates: Partial<ProjectDiagram> = { revision: current.revision + 1 };
    if (changes.name !== undefined) {
      updates.name = changes.name;
    }
    if (changes.diagram !== undefined) {
      updates.diagram = checkDiagram(changes.diagram);
      updates.plainText = diagramText(updates.diagram);
    }
    await this.diagrams.save(this.diagrams.create({ id, ...updates }));
    return this.findOne(id);
  }

  // Retouche de l'IA, par opérations sur le schéma lu à cette révision : toutes, ou
  // aucune. L'état d'avant est gardé.
  async edit(
    id: number,
    revision: number,
    operations: DiagramOperation[],
  ): Promise<ProjectDiagramWithProject> {
    const current = await this.findOne(id);
    const diagram = edited(current.diagram, operations);
    await this.diagrams.manager.transaction(async (manager) => {
      if ((await this.lockedRevision(manager, id)) !== revision) {
        throw new ConflictException(STALE);
      }
      await this.takeSnapshot(manager, id, 'ai');
      await this.write(manager, id, revision, { diagram });
    });
    return this.findOne(id);
  }

  // Inscrit dans les versions du schéma qu'il vient d'être créé par l'IA.
  async recordCreation(id: number): Promise<void> {
    const diagram = await this.findOne(id);
    await this.snapshots.recordCreation(
      this.diagrams.manager,
      targetOf(id),
      diagram.name,
    );
  }

  async listSnapshots(id: number): Promise<ObjectSnapshotSummary[]> {
    await this.findOne(id);
    return this.snapshots.list(targetOf(id));
  }

  // Remet le schéma dans l'état d'un de ses instantanés. L'état actuel est d'abord gardé :
  // une restauration se défait comme toute autre écriture.
  async restoreSnapshot(
    id: number,
    snapshotId: number,
  ): Promise<ProjectDiagramWithProject> {
    await this.findOne(id);
    const state = await this.snapshots.findState<DiagramState>(
      targetOf(id),
      snapshotId,
    );
    // L'instantané a pu être pris sous d'anciennes règles : il repasse par la liste blanche.
    const diagram = checkDiagram(state.diagram);
    await this.diagrams.manager.transaction(async (manager) => {
      const revision = await this.lockedRevision(manager, id);
      await this.takeSnapshot(manager, id, 'restore');
      await this.write(manager, id, revision, { name: state.name, diagram });
    });
    return this.findOne(id);
  }

  async remove(id: number): Promise<void> {
    const diagram = await this.findOne(id);
    await this.diagrams.manager.transaction(async (manager) => {
      await this.snapshots.removeFor(manager, targetOf(id));
      await manager.delete(ProjectDiagram, { id: diagram.id });
    });
  }

  // Verrouille le schéma le temps de l'écriture et rend sa révision.
  private async lockedRevision(
    manager: EntityManager,
    id: number,
  ): Promise<number> {
    const diagram = await manager.findOneOrFail(ProjectDiagram, {
      select: { id: true, revision: true },
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    return diagram.revision;
  }

  // Garde l'état du schéma tel qu'il est en base, à prendre avant de le modifier.
  private async takeSnapshot(
    manager: EntityManager,
    id: number,
    origin: SnapshotOrigin,
  ): Promise<void> {
    const { name, diagram } = await manager.findOneByOrFail(ProjectDiagram, {
      id,
    });
    const state: DiagramState = { name, diagram };
    await this.snapshots.take(manager, targetOf(id), origin, name, state);
  }

  private async write(
    manager: EntityManager,
    id: number,
    revision: number,
    state: Partial<DiagramState> & { diagram: Diagram },
  ): Promise<void> {
    await manager.save(
      this.diagrams.create({
        id,
        ...state,
        plainText: diagramText(state.diagram),
        revision: revision + 1,
      }),
    );
  }
}

// Un refus des opérations est une demande mal formée.
function edited(diagram: Diagram, operations: DiagramOperation[]): Diagram {
  try {
    return editDiagram(diagram, operations);
  } catch (error) {
    if (error instanceof DiagramEditError) {
      throw new BadRequestException(error.message);
    }
    throw error;
  }
}

function checkDiagram(diagram: unknown): Diagram {
  const errors = validateDiagram(diagram);
  if (errors.length > 0) {
    throw new BadRequestException(errors);
  }
  return diagram as Diagram;
}
