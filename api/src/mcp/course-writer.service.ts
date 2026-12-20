import { BadRequestException, Injectable } from '@nestjs/common';
import { extractMessages } from '../common/http-error.filter.js';
import { BlockEdit, editBlocks } from '../courses/content/block-batch.js';
import {
  BlockTarget,
  deleteBlock,
  indexOf,
  insertBlocks,
  replaceBlock,
} from '../courses/content/block-edit.js';
import {
  buildImageSource,
  isImageSource,
} from '../courses/content/collect-figures.js';
import { ContentNode } from '../courses/content/content-node.js';
import {
  exercisesOf,
  OutlineExercise,
  OutlineSection,
  outlineOf,
} from '../courses/content/content-outline.js';
import {
  appendExercises,
  setDocument,
  setExerciseSolution,
} from '../courses/content/document-edit.js';
import {
  deleteSection,
  insertSection,
  replaceSection,
  SectionEditError,
} from '../courses/content/section-edit.js';
import {
  CourseDocumentField,
  CoursesService,
} from '../courses/courses.service.js';
import { solutionFromBlocks } from '../courses/import/exercise-from-blocks.js';
import {
  ImageRule,
  markdownToContent,
} from '../courses/import/markdown-to-content.js';
import {
  BlockContainer,
  blocksIn,
  putBlocksIn,
} from '../courses/content/content-blocks.js';
import { Diagram } from '../diagrams/diagram.js';
import {
  DiagramEditError,
  DiagramOperation,
  editDiagram,
} from '../diagrams/diagram-operations.js';
import { BlockPlace } from './block-place.js';
import {
  BlockReading,
  BlocksReading,
  CourseDocument,
  readBlocksIn,
} from './course-reader.service.js';

const FIELDS: Record<CourseDocument, CourseDocumentField> = {
  cours: 'content',
  fiche: 'sheetContent',
  exercices: 'exercisesContent',
};

// Une image s'écrit par l'adresse que la lecture a donnée ; l'application vérifie
// ensuite qu'elle appartient bien au cours.
const STORED_IMAGES: ImageRule = {
  accepts: isImageSource,
  expected:
    'écrivez l’adresse de l’image telle que la lecture la donne, ou son envoi (/api/courses/<cours>/images/<numéro>)',
};

// Document visé par une écriture, et révision du cours que l'IA a lue.
export interface WriteTarget {
  course: number;
  document: CourseDocument;
  revision: number;
}

// Ce qu'une écriture rend : de quoi enchaîner sans relire le cours.
export interface WriteResult {
  course: number;
  document: CourseDocument;
  revision: number;
  sections: OutlineSection[];
  // Pour les exercices : la clé de chacun, à laquelle ses tentatives sont rattachées.
  exercises?: OutlineExercise[];
}

// Conteneur visé par une retouche, et révision du cours que l'IA a lue.
export type BlockWriteTarget = BlockPlace & {
  course: number;
  revision: number;
};

// Une retouche d'un lot, avec son Markdown encore à convertir.
export type BatchOperation =
  | {
      op: 'replace';
      container: BlockContainer;
      target: BlockTarget;
      markdown: string;
    }
  | {
      op: 'insert';
      container: BlockContainer;
      after?: BlockTarget;
      markdown: string;
    }
  | { op: 'delete'; container: BlockContainer; target: BlockTarget };

// Ce qu'un lot rend : la révision, et les blocs de chaque conteneur retouché.
export interface BatchResult {
  course: number;
  document: CourseDocument;
  revision: number;
  operations: number;
  places: (BlockContainer & { blocks: BlockReading[] })[];
}

// Les documents qui se posent en entier ; le texte du cours se modifie par section.
export const WHOLE_DOCUMENTS = ['fiche', 'exercices'] as const;
export type WholeDocument = (typeof WHOLE_DOCUMENTS)[number];

// Image envoyée : l'adresse à écrire dans le Markdown, et la ligne toute faite.
export interface UploadedImage {
  course: number;
  src: string;
  markdown: string;
}

const SVG_START =
  /^(\s|<\?xml[^>]*\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>)*<svg[\s>]/i;

// Le SVG envoyé comme texte, prêt à enregistrer ; refusé si ce n'en est pas un.
export function svgBuffer(svg: string): Buffer {
  if (!SVG_START.test(svg)) {
    throw new BadRequestException(
      'Le texte envoyé n’est pas un SVG : il doit commencer par la balise <svg>.',
    );
  }
  return Buffer.from(svg, 'utf8');
}

export interface CreatedCourse {
  course: number;
  ue: string;
  title: string;
  revision: number;
  sections: OutlineSection[];
}

export function blocksOf(markdown: string): ContentNode[] {
  const converted = markdownToContent(markdown, 0, 'Markdown', STORED_IMAGES);
  if (converted.errors.length > 0) {
    throw new BadRequestException(converted.errors);
  }
  return converted.document.content ?? [];
}

function editOf(operation: BatchOperation, number: number): BlockEdit {
  if (operation.op === 'delete') {
    return operation;
  }
  const { markdown, ...rest } = operation;
  try {
    return { ...rest, blocks: blocksOf(markdown) };
  } catch (error) {
    if (error instanceof BadRequestException) {
      throw new BadRequestException(
        extractMessages(error).map((text) => `Opération ${number} : ${text}`),
      );
    }
    throw error;
  }
}

// Conteneurs d'un lot, chacun une fois, dans l'ordre où le lot les nomme.
function containersOf(operations: BatchOperation[]): BlockContainer[] {
  const seen = new Map<string, BlockContainer>();
  for (const { container } of operations) {
    seen.set(JSON.stringify(container), container);
  }
  return [...seen.values()];
}

function editedDiagram(
  block: ContentNode,
  operations: DiagramOperation[],
): Diagram {
  try {
    return editDiagram(block.attrs?.['diagram'] as Diagram, operations);
  } catch (error) {
    if (error instanceof DiagramEditError) {
      throw new SectionEditError(error.message);
    }
    throw error;
  }
}

function solutionOf(markdown: string): ContentNode {
  const errors: string[] = [];
  const solution = solutionFromBlocks(blocksOf(markdown), (message) =>
    errors.push(`Corrigé : ${message}`),
  );
  if (errors.length > 0) {
    throw new BadRequestException(errors);
  }
  return solution;
}

// Écritures de l'IA sur les cours. Le Markdown est converti ici ;
// les protections (révision, verrou d'édition, instantané, liste blanche, tentatives)
// sont celles de CoursesService.writeDocument.
@Injectable()
export class CourseWriterService {
  constructor(private readonly coursesService: CoursesService) {}

  replaceSection(
    target: WriteTarget,
    section: string,
    markdown: string,
  ): Promise<WriteResult> {
    const blocks = blocksOf(markdown);
    return this.write(target, (document) =>
      replaceSection(document, section, blocks),
    );
  }

  insertSection(
    target: WriteTarget,
    markdown: string,
    after?: string,
  ): Promise<WriteResult> {
    const blocks = blocksOf(markdown);
    return this.write(target, (document) =>
      insertSection(document, blocks, after),
    );
  }

  deleteSection(target: WriteTarget, section: string): Promise<WriteResult> {
    return this.write(target, (document) => deleteSection(document, section));
  }

  // Crée un cours à la suite de ceux de l'UE. Il n'a pas d'état d'avant à garder.
  async createCourse(
    ue: string,
    title: string,
    markdown?: string,
  ): Promise<CreatedCourse> {
    const content =
      markdown === undefined
        ? undefined
        : { type: 'doc', content: blocksOf(markdown) };
    const created = await this.coursesService.create(
      ue,
      { title, content },
      'ai',
    );
    return {
      course: created.id,
      ue,
      title: created.title,
      revision: created.revision,
      sections: outlineOf(created.content),
    };
  }

  // Enregistre un schéma SVG, assaini comme toute image envoyée, et rend son adresse.
  async uploadImage(
    course: number,
    svg: string,
    alt: string,
  ): Promise<UploadedImage> {
    const image = await this.coursesService.addImage(
      course,
      svgBuffer(svg),
      alt,
    );
    const src = buildImageSource('courses', course, image.id);
    return { course, src, markdown: `![${alt}](${src})` };
  }

  // Pose la fiche ou les exercices en entier, que le cours en ait déjà ou non.
  setDocument(
    target: WriteTarget & { document: WholeDocument },
    markdown: string,
  ): Promise<WriteResult> {
    const blocks = blocksOf(markdown);
    return this.write(
      target,
      (document) => setDocument(document, blocks),
      'create',
    );
  }

  addExercises(
    target: Omit<WriteTarget, 'document'>,
    markdown: string,
  ): Promise<WriteResult> {
    const blocks = blocksOf(markdown);
    return this.write(
      { ...target, document: 'exercices' },
      (document) => appendExercises(document, blocks),
      'create',
    );
  }

  setExerciseSolution(
    target: Omit<WriteTarget, 'document'>,
    exercise: string,
    markdown: string,
  ): Promise<WriteResult> {
    const solution = solutionOf(markdown);
    return this.write({ ...target, document: 'exercices' }, (document) =>
      setExerciseSolution(document, exercise, solution),
    );
  }

  replaceBlock(
    target: BlockWriteTarget,
    block: BlockTarget,
    markdown: string,
  ): Promise<BlocksReading> {
    const blocks = blocksOf(markdown);
    return this.retouch(target, (document) =>
      replaceBlock(document, target.container, block, blocks),
    );
  }

  insertBlocks(
    target: BlockWriteTarget,
    markdown: string,
    after?: BlockTarget,
  ): Promise<BlocksReading> {
    const blocks = blocksOf(markdown);
    return this.retouch(target, (document) =>
      insertBlocks(document, target.container, blocks, after),
    );
  }

  deleteBlock(
    target: BlockWriteTarget,
    block: BlockTarget,
  ): Promise<BlocksReading> {
    return this.retouch(target, (document) =>
      deleteBlock(document, target.container, block),
    );
  }

  // Retouche un schéma par opérations, sans le réécrire : sa légende est gardée telle quelle.
  editDiagram(
    target: BlockWriteTarget,
    block: BlockTarget,
    operations: DiagramOperation[],
  ): Promise<BlocksReading> {
    return this.retouch(target, (document) => {
      const all = blocksIn(document, target.container);
      const index = indexOf(all, block);
      const current = all[index];
      if (current.type !== 'diagram') {
        throw new SectionEditError(
          `Le bloc ${block.rank} n’est pas un schéma : edit_diagram ne retouche que les blocs de type « diagram ».`,
        );
      }
      const diagram = editedDiagram(current, operations);
      return putBlocksIn(document, target.container, [
        ...all.slice(0, index),
        { ...current, attrs: { ...current.attrs, diagram } },
        ...all.slice(index + 1),
      ]);
    });
  }

  // Plusieurs retouches d'un même document en une seule écriture : toutes, ou aucune.
  async editBlocks(
    target: WriteTarget,
    operations: BatchOperation[],
  ): Promise<BatchResult> {
    const edits = operations.map((operation, index) =>
      editOf(operation, index + 1),
    );
    const { written, result } = await this.save(
      target,
      (document) => editBlocks(document, edits),
      'refuse',
    );
    return {
      course: result.course,
      document: result.document,
      revision: result.revision,
      operations: operations.length,
      places: containersOf(operations).map((container) => ({
        ...container,
        blocks: readBlocksIn(written, container),
      })),
    };
  }

  private async retouch(
    target: BlockWriteTarget,
    edit: (content: ContentNode) => ContentNode,
  ): Promise<BlocksReading> {
    const { written, result } = await this.save(target, edit, 'refuse');
    // Ni le plan ni les exercices : une retouche ne les change pas, et ils pèseraient
    // sur chaque réponse d'une série de retouches.
    return {
      course: result.course,
      document: result.document,
      ...target.container,
      revision: result.revision,
      blocks: readBlocksIn(written, target.container),
    };
  }

  private async write(
    target: WriteTarget,
    edit: (content: ContentNode) => ContentNode,
    missing: 'refuse' | 'create' = 'refuse',
  ): Promise<WriteResult> {
    return (await this.save(target, edit, missing)).result;
  }

  private async save(
    { course, document, revision }: WriteTarget,
    edit: (content: ContentNode) => ContentNode,
    missing: 'refuse' | 'create',
  ): Promise<{ written: ContentNode; result: WriteResult }> {
    const field = FIELDS[document];
    const saved = await this.coursesService.writeDocument(
      course,
      field,
      revision,
      (content) => {
        try {
          return edit(content);
        } catch (error) {
          if (error instanceof SectionEditError) {
            throw new BadRequestException(error.message);
          }
          throw error;
        }
      },
      missing,
    );
    const written = saved[field] as ContentNode;
    return {
      written,
      result: {
        course: saved.id,
        document,
        revision: saved.revision,
        sections: outlineOf(written),
        ...(document === 'exercices'
          ? { exercises: exercisesOf(written) }
          : {}),
      },
    };
  }
}
