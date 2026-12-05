import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import type { SnapshotOrigin } from '../../courses/snapshots/course-snapshot.entity.js';
import {
  ObjectSnapshotsService,
  ObjectSnapshotSummary,
  SnapshotTarget,
} from '../../snapshots/object-snapshots.service.js';
import { ProjectsService } from '../projects.service.js';
import { DataModelEditError, editDataModel } from './data-model-operations.js';
import {
  completeDataModel,
  DataModel,
  EMPTY_DATA_MODEL,
} from './data-model.js';
import { deriveLogicalModel, LogicalModel } from './logical-model.js';
import { checkModel, ModelAlert } from './model-checks.js';
import { ProjectModel } from './project-model.entity.js';
import { validateDataModel } from './validate-data-model.js';

const STALE =
  'Le modèle de données a changé depuis sa lecture : rechargez-le avant de le modifier.';

// Modèle d'un projet et sa révision ; 0 tant que rien n'a été enregistré.
export interface ProjectModelState {
  model: DataModel;
  revision: number;
  // Vérifications du modèle, recalculées à chaque lecture.
  alerts: ModelAlert[];
}

// Ce qu'un instantané garde : le modèle entier, vues comprises.
interface ModelState {
  model: DataModel;
}

function targetOf(projectId: number): SnapshotTarget {
  return { type: 'project_model', id: projectId };
}

function stateOf(model: DataModel, revision: number): ProjectModelState {
  return { model, revision, alerts: checkModel(model) };
}

@Injectable()
export class ProjectModelsService {
  constructor(
    @InjectRepository(ProjectModel)
    private readonly models: Repository<ProjectModel>,
    private readonly projects: ProjectsService,
    private readonly snapshots: ObjectSnapshotsService,
  ) {}

  // Un projet sans modèle enregistré a un modèle vide.
  async find(projectId: number): Promise<ProjectModelState> {
    await this.projects.findOne(projectId);
    const stored = await this.models.findOneBy({ projectId });
    return stored
      ? stateOf(completeDataModel(stored.model), stored.revision)
      : stateOf(EMPTY_DATA_MODEL, 0);
  }

  // MLD du projet, dérivé de son MCD à chaque lecture.
  async findLogical(projectId: number): Promise<LogicalModel> {
    const { model } = await this.find(projectId);
    return deriveLogicalModel(model);
  }

  // Applique les opérations au modèle lu à la révision donnée ; refusé s'il a changé depuis.
  // Avant une écriture de l'IA (« ai »), l'état d'avant est gardé.
  async edit(
    projectId: number,
    revision: number,
    operations: unknown[],
    origin?: 'ai',
  ): Promise<ProjectModelState> {
    const current = await this.find(projectId);
    if (revision !== current.revision) {
      throw new ConflictException(STALE);
    }
    const model = this.edited(current.model, operations);
    await this.models.manager.transaction(async (manager) => {
      await this.write(manager, projectId, revision, model);
      if (origin) {
        await this.takeSnapshot(manager, projectId, origin, current.model);
      }
    });
    return stateOf(model, revision + 1);
  }

  async listSnapshots(projectId: number): Promise<ObjectSnapshotSummary[]> {
    await this.projects.findOne(projectId);
    return this.snapshots.list(targetOf(projectId));
  }

  // Remet le modèle dans l'état d'un de ses instantanés. L'état actuel est d'abord gardé :
  // une restauration se défait comme toute autre écriture.
  async restoreSnapshot(
    projectId: number,
    snapshotId: number,
  ): Promise<ProjectModelState> {
    const current = await this.find(projectId);
    const state = await this.snapshots.findState<ModelState>(
      targetOf(projectId),
      snapshotId,
    );
    // L'instantané a pu être pris sous d'anciennes règles : il repasse par la liste blanche.
    const model = completeDataModel(state.model);
    const errors = validateDataModel(model);
    if (errors.length > 0) {
      throw new BadRequestException(errors);
    }
    await this.models.manager.transaction(async (manager) => {
      await this.write(manager, projectId, current.revision, model);
      await this.takeSnapshot(manager, projectId, 'restore', current.model);
    });
    return stateOf(model, current.revision + 1);
  }

  // L'écriture ne passe que si la révision est toujours celle qui a été lue : deux
  // enregistrements simultanés ne s'écrasent pas.
  private async write(
    manager: EntityManager,
    projectId: number,
    revision: number,
    model: DataModel,
  ): Promise<void> {
    const written =
      revision === 0
        ? await manager
            .createQueryBuilder()
            .insert()
            .into(ProjectModel)
            .values({ projectId, model, revision: 1 })
            .orIgnore()
            .execute()
            .then((result) => result.identifiers.filter(Boolean).length)
        : await manager
            .update(
              ProjectModel,
              { projectId, revision },
              { model, revision: revision + 1 },
            )
            .then((result) => result.affected ?? 0);
    if (written === 0) {
      throw new ConflictException(STALE);
    }
  }

  // Garde le modèle d'avant l'écriture, sous le nom du projet.
  private async takeSnapshot(
    manager: EntityManager,
    projectId: number,
    origin: SnapshotOrigin,
    model: DataModel,
  ): Promise<void> {
    const { name } = await this.projects.findOne(projectId);
    const state: ModelState = { model };
    await this.snapshots.take(
      manager,
      targetOf(projectId),
      origin,
      name,
      state,
    );
  }

  private edited(model: DataModel, operations: unknown[]): DataModel {
    try {
      return editDataModel(model, operations);
    } catch (error) {
      if (error instanceof DataModelEditError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }
}
