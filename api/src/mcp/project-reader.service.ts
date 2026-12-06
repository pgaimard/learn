import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { contentToMarkdown } from '../courses/content/content-to-markdown.js';
import { FilesService } from '../files/files.service.js';
import { extractText } from '../files/text/extract-text.js';
import { FoldersService } from '../files/folders/folders.service.js';
import {
  ProjectDiagramsService,
  ProjectDiagramWithProject,
} from '../projects/diagrams/project-diagrams.service.js';
import type { LogicalModel } from '../projects/model/logical-model.js';
import {
  ProjectModelsService,
  ProjectModelState,
} from '../projects/model/project-models.service.js';
import { ProjectNotesService } from '../projects/notes/project-notes.service.js';
import { Project } from '../projects/project.entity.js';
import { ProjectsService } from '../projects/projects.service.js';
import type { MarkdownReading } from './reference-reader.service.js';

export function projectAbout(project: Project): object {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    archived: project.archivedAt !== null,
    updatedAt: project.updatedAt.toISOString(),
  };
}

// Le dictionnaire et le MCD, sans les vues : la place des éléments ne dit rien du modèle.
export function modelReading({
  model,
  revision,
  alerts,
}: ProjectModelState): object {
  return {
    revision,
    data: model.data,
    entities: model.entities,
    associations: model.associations,
    links: model.links,
    alerts,
  };
}

// Chemin de chaque dossier depuis la racine : « Client/Cahier des charges ».
function folderPaths(
  folders: { id: number; parentId: number | null; name: string }[],
): Map<number, string> {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const paths = new Map<number, string>();
  const pathOf = (id: number): string => {
    const known = paths.get(id);
    if (known !== undefined) {
      return known;
    }
    const folder = byId.get(id);
    if (folder === undefined) {
      return '';
    }
    const parent = folder.parentId === null ? '' : pathOf(folder.parentId);
    const path = parent === '' ? folder.name : `${parent}/${folder.name}`;
    paths.set(id, path);
    return path;
  };
  folders.forEach((folder) => pathOf(folder.id));
  return paths;
}

// Ce qui situe la tranche lue, puis son texte.
export type AttachmentReading = MarkdownReading;

// Un schéma de projet tel qu'il se lit et se retouche ; « revision » est à redonner à
// l'écriture suivante.
export function diagramReading(diagram: ProjectDiagramWithProject): object {
  return {
    id: diagram.id,
    project: diagram.project,
    name: diagram.name,
    revision: diagram.revision,
    mode: diagram.diagram.mode,
    nodes: diagram.diagram.nodes,
    edges: diagram.diagram.edges,
  };
}

// Ce que l'IA lit d'un projet de modélisation : ses documents en Markdown, son modèle de
// données tel qu'il se modifie, et le MLD qui en découle.
@Injectable()
export class ProjectReaderService {
  constructor(
    private readonly projects: ProjectsService,
    private readonly notes: ProjectNotesService,
    private readonly diagrams: ProjectDiagramsService,
    private readonly models: ProjectModelsService,
    private readonly files: FilesService,
    private readonly folders: FoldersService,
  ) {}

  async list(): Promise<object[]> {
    return (await this.projects.findAll()).map(projectAbout);
  }

  // Le projet et ce qu'il contient, sans le contenu : de quoi choisir quoi lire.
  async read(projectId: number): Promise<object> {
    const project = await this.projects.findOne(projectId);
    const [notes, diagrams, { model, revision, alerts }, attachments] =
      await Promise.all([
        this.notes.findAll(projectId),
        this.diagrams.findAll(projectId),
        this.models.find(projectId),
        this.attachments(projectId),
      ]);
    return {
      ...projectAbout(project),
      documents: notes.map(({ id, title, updatedAt }) => ({
        id,
        title,
        updatedAt,
      })),
      diagrams: diagrams.map(({ id, name, diagram }) => ({
        id,
        name,
        mode: diagram.mode,
      })),
      attachments,
      model: {
        revision,
        data: model.data.length,
        entities: model.entities.length,
        associations: model.associations.length,
        alerts: alerts.length,
      },
    };
  }

  async readDocument(documentId: number): Promise<MarkdownReading> {
    const note = await this.notes.findOne(documentId);
    const { markdown, losses } = contentToMarkdown(note.content);
    return {
      about: {
        id: note.id,
        project: note.project,
        title: note.title,
        revision: note.revision,
        losses,
      },
      markdown,
    };
  }

  async readDiagram(diagramId: number): Promise<object> {
    return diagramReading(await this.diagrams.findOne(diagramId));
  }

  async readModel(projectId: number): Promise<object> {
    return modelReading(await this.models.find(projectId));
  }

  readLogical(projectId: number): Promise<LogicalModel> {
    return this.models.findLogical(projectId);
  }

  // Texte d'une pièce jointe, par tranches : un long document se lit en plusieurs appels.
  async readAttachment(
    fileId: number,
    offset: number,
    limit: number,
  ): Promise<AttachmentReading> {
    const { file, data } = await this.files.readProjectFile(fileId);
    const extracted = await extractText(file.name, data);
    if (!extracted.readable) {
      throw new UnprocessableEntityException(extracted.reason);
    }
    const text = extracted.text.slice(offset, offset + limit);
    const end = offset + text.length;
    return {
      about: {
        id: file.id,
        project: file.projectId,
        name: file.name,
        length: extracted.text.length,
        offset,
        // Où reprendre la lecture ; null quand le texte est rendu jusqu'au bout.
        next: end < extracted.text.length ? end : null,
        note: extracted.note,
      },
      markdown: text,
    };
  }

  private async attachments(projectId: number): Promise<object[]> {
    const owner = { ueId: null, projectId };
    const [files, folders] = await Promise.all([
      this.files.findAllOfProject(projectId),
      this.folders.findAll(owner),
    ]);
    const paths = folderPaths(folders);
    return files.map(({ id, folderId, name, mimeType, size }) => ({
      id,
      folder: folderId === null ? '' : (paths.get(folderId) ?? ''),
      name,
      mimeType,
      size,
    }));
  }
}
