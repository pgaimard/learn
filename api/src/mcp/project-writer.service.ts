import { BadRequestException, Injectable } from '@nestjs/common';
import { isImageSource } from '../courses/content/collect-figures.js';
import { ContentNode } from '../courses/content/content-node.js';
import {
  ImageRule,
  markdownToContent,
} from '../courses/import/markdown-to-content.js';
import {
  ProjectNotesService,
  ProjectNoteWithProject,
} from '../projects/notes/project-notes.service.js';
import { ProjectsService } from '../projects/projects.service.js';
import { ProjectModelsService } from '../projects/model/project-models.service.js';
import { DiagramOperation } from '../diagrams/diagram-operations.js';
import { DiagramMode } from '../diagrams/diagram.js';
import { ProjectDiagramsService } from '../projects/diagrams/project-diagrams.service.js';
import {
  diagramReading,
  modelReading,
  projectAbout,
} from './project-reader.service.js';

// Une image s'écrit par l'adresse que la lecture a donnée ; l'application vérifie ensuite
// qu'elle appartient bien au document.
const STORED_IMAGES: ImageRule = {
  accepts: isImageSource,
  expected:
    'écrivez l’adresse d’une image du document telle que la lecture la donne',
};

export interface ProjectFields {
  name?: string;
  description?: string;
}

export interface DocumentFields {
  title?: string;
  markdown?: string;
}

function contentOf(markdown: string): ContentNode {
  const converted = markdownToContent(markdown, 0, 'Document', STORED_IMAGES);
  if (converted.errors.length > 0) {
    throw new BadRequestException(converted.errors);
  }
  return converted.document;
}

// Ce qui situe un document après une écriture ; « revision » est à redonner à la suivante.
function documentAbout(note: ProjectNoteWithProject): object {
  return {
    id: note.id,
    project: note.project,
    title: note.title,
    revision: note.revision,
  };
}

// La place des éléments dans les vues et dans le diagramme du MLD se règle à l'écran.
const LAYOUT_OPERATION = /^(?:(?:add|update|remove)_view|set_logical_layout)$/;

function assertNoLayout(operations: unknown[]): void {
  const isLayout = (operation: unknown): boolean =>
    typeof operation === 'object' &&
    operation !== null &&
    LAYOUT_OPERATION.test(String((operation as { op?: unknown }).op));
  if (operations.some(isLayout)) {
    throw new BadRequestException(
      'Les vues du MCD et la disposition du MLD ne se modifient pas par le connecteur.',
    );
  }
}

function assertSomething(fields: object): void {
  if (Object.values(fields).every((value) => value === undefined)) {
    throw new BadRequestException('Indiquez au moins un champ à modifier.');
  }
}

// Écritures de l'IA sur les projets et leurs documents. Le Markdown est converti ici ; les
// règles (liste blanche, révision lue, instantané) sont celles des services des projets.
@Injectable()
export class ProjectWriterService {
  constructor(
    private readonly projects: ProjectsService,
    private readonly notes: ProjectNotesService,
    private readonly models: ProjectModelsService,
    private readonly diagrams: ProjectDiagramsService,
  ) {}

  async createProject(name: string, description?: string): Promise<object> {
    return projectAbout(await this.projects.create({ name, description }));
  }

  async updateProject(id: number, fields: ProjectFields): Promise<object> {
    assertSomething(fields);
    // Un champ absent ne doit pas effacer la valeur enregistrée.
    const changes = Object.fromEntries(
      Object.entries(fields).filter(([, value]) => value !== undefined),
    );
    return projectAbout(await this.projects.update(id, changes));
  }

  // Crée un document à la suite des autres, avec son texte s'il est donné. La création est
  // inscrite dans ses versions.
  async createDocument(
    projectId: number,
    title: string,
    markdown?: string,
  ): Promise<object> {
    const content = markdown === undefined ? undefined : contentOf(markdown);
    const created = await this.notes.create(projectId, { title });
    await this.notes.recordCreation(created.id);
    if (content === undefined) {
      return documentAbout(created);
    }
    return documentAbout(await this.notes.update(created.id, { content }));
  }

  // Modifie un document lu à cette révision : son titre, ou tout son texte.
  async setDocument(
    id: number,
    revision: number,
    fields: DocumentFields,
  ): Promise<object> {
    assertSomething(fields);
    const updated = await this.notes.update(
      id,
      {
        title: fields.title,
        content:
          fields.markdown === undefined
            ? undefined
            : contentOf(fields.markdown),
      },
      { revision },
    );
    return documentAbout(updated);
  }

  // Crée un schéma vide dans le projet, dans le mode donné. La création est inscrite dans
  // ses versions.
  async createDiagram(
    projectId: number,
    name: string,
    mode: DiagramMode,
  ): Promise<object> {
    const created = await this.diagrams.create(projectId, { name, mode });
    await this.diagrams.recordCreation(created.id);
    return diagramReading(created);
  }

  // Retouche un schéma lu à cette révision, par opérations : toutes, ou aucune. L'état
  // d'avant est gardé dans les versions du schéma.
  async editDiagram(
    id: number,
    revision: number,
    operations: DiagramOperation[],
  ): Promise<object> {
    return diagramReading(await this.diagrams.edit(id, revision, operations));
  }

  // Retouche le dictionnaire et le MCD lus à cette révision, par opérations : toutes, ou
  // aucune. L'état d'avant est gardé dans les versions du modèle.
  async editModel(
    projectId: number,
    revision: number,
    operations: unknown[],
  ): Promise<object> {
    assertNoLayout(operations);
    return modelReading(
      await this.models.edit(projectId, revision, operations, 'ai'),
    );
  }
}
