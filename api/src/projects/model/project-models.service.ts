import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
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

const STALE =
  'Le modèle de données a changé depuis sa lecture : rechargez-le avant de le modifier.';

// Modèle d'un projet et sa révision ; 0 tant que rien n'a été enregistré.
export interface ProjectModelState {
  model: DataModel;
  revision: number;
  // Vérifications du modèle, recalculées à chaque lecture.
  alerts: ModelAlert[];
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
  async edit(
    projectId: number,
    revision: number,
    operations: unknown[],
  ): Promise<ProjectModelState> {
    const current = await this.find(projectId);
    if (revision !== current.revision) {
      throw new ConflictException(STALE);
    }
    const model = this.edited(current.model, operations);
    // L'écriture ne passe que si la révision est toujours celle qui a été lue : deux
    // enregistrements simultanés ne s'écrasent pas.
    const written =
      revision === 0
        ? await this.models
            .createQueryBuilder()
            .insert()
            .values({ projectId, model, revision: 1 })
            .orIgnore()
            .execute()
            .then((result) => result.identifiers.filter(Boolean).length)
        : await this.models
            .update({ projectId, revision }, { model, revision: revision + 1 })
            .then((result) => result.affected ?? 0);
    if (written === 0) {
      throw new ConflictException(STALE);
    }
    return stateOf(model, revision + 1);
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
