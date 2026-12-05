import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { diagramText } from '../../diagrams/diagram-text.js';
import { Diagram, DIAGRAM_VERSION } from '../../diagrams/diagram.js';
import { validateDiagram } from '../../diagrams/validate-diagram.js';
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

export type ProjectDiagramWithProject = ProjectDiagram & {
  project: Pick<Project, 'id' | 'name'>;
};

@Injectable()
export class ProjectDiagramsService {
  constructor(
    @InjectRepository(ProjectDiagram)
    private readonly diagrams: Repository<ProjectDiagram>,
    private readonly projects: ProjectsService,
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

  async remove(id: number): Promise<void> {
    const diagram = await this.findOne(id);
    await this.diagrams.delete({ id: diagram.id });
  }
}

function checkDiagram(diagram: unknown): Diagram {
  const errors = validateDiagram(diagram);
  if (errors.length > 0) {
    throw new BadRequestException(errors);
  }
  return diagram as Diagram;
}
