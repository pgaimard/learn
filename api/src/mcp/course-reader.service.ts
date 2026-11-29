import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import {
  BlockContainer,
  blocksIn,
  fingerprintOf,
  isStructural,
} from '../courses/content/content-blocks.js';
import { ContentNode } from '../courses/content/content-node.js';
import {
  exercisesOf,
  OutlineExercise,
  OutlineSection,
  outlineOf,
  sectionOf,
} from '../courses/content/content-outline.js';
import {
  contentToMarkdown,
  MarkdownOptions,
} from '../courses/content/content-to-markdown.js';
import { findBlocks, FoundPlace } from '../courses/content/find-blocks.js';
import { SectionEditError } from '../courses/content/section-edit.js';
import { Course } from '../courses/course.entity.js';
import { CoursesService } from '../courses/courses.service.js';

// Les trois documents d'un cours, sous le nom que leur donne le paquet de cours.
export const COURSE_DOCUMENTS = ['cours', 'fiche', 'exercices'] as const;
export type CourseDocument = (typeof COURSE_DOCUMENTS)[number];

const MISSING: Record<CourseDocument, string> = {
  cours: 'Ce cours n’a pas de contenu.',
  fiche: 'Ce cours n’a pas de fiche de révision.',
  exercices: 'Ce cours n’a pas d’exercices.',
};

// Contrat du format, embarqué dans l'image à côté de l'application (docker/api/Dockerfile).
const FORMAT_FILE = new URL('../../../contracts/README.md', import.meta.url);

export interface DocumentOutline {
  sections: OutlineSection[];
  exercises?: OutlineExercise[];
}

export interface CourseOutline {
  id: number;
  ue: string;
  title: string;
  revision: number;
  updatedAt: Date;
  // null : le cours n'a pas ce document. Un seul document quand un seul est demandé.
  documents: Partial<Record<CourseDocument, DocumentOutline | null>>;
}

export interface DocumentReading {
  course: number;
  document: CourseDocument;
  // Titre de la section lue ; absent quand tout le document est lu.
  section?: OutlineSection;
  revision: number;
  // Ce que le Markdown ne dit pas et qu'une réécriture de ce passage perdrait.
  losses: string[];
  markdown: string;
}

// Un bloc d'un conteneur, tel qu'il faut le redonner pour le retoucher.
export interface BlockReading {
  // Rang dans le conteneur, à partir de 1.
  rank: number;
  fingerprint: string;
  type: string;
  // Nature d'un encadré (retenir, attention…).
  kind?: string;
  // Faux pour un titre, un QCM ou un exercice, qui ont leurs propres opérations.
  editable: boolean;
  losses: string[];
  markdown: string;
}

export type BlocksReading = BlockContainer & {
  course: number;
  document: CourseDocument;
  revision: number;
  // Nombre de blocs du conteneur, quand seule une plage de rangs est lue.
  total?: number;
  blocks: BlockReading[];
};

// Rangs à lire, bornes comprises. Une borne absente vaut le début ou la fin.
export interface RankRange {
  from?: number;
  to?: number;
}

function inRange(blocks: BlockReading[], range: RankRange): BlockReading[] {
  const from = range.from ?? 1;
  const to = range.to ?? blocks.length;
  if (from > blocks.length) {
    throw new NotFoundException(
      `Il n’y a pas de bloc ${from} ici : ${blocks.length} bloc(s).`,
    );
  }
  if (from > to) {
    throw new BadRequestException(
      '« from » ne dépasse pas « to » : ce sont le premier et le dernier rang à lire.',
    );
  }
  return blocks.slice(from - 1, to);
}

// Ce qu'on cherche : un type de bloc et, pour un encadré, sa nature.
export interface BlockFilter {
  type: string;
  kind?: string;
}

// Blocs trouvés dans un conteneur, chacun avec le rang et l'empreinte d'une retouche.
export type PlaceReading = BlockContainer & {
  document: CourseDocument;
  title: string;
  blocks: BlockReading[];
};

export interface BlockSearch extends BlockFilter {
  course: number;
  revision: number;
  count: number;
  // Blocs trouvés avant le premier titre d'un document : read_blocks ne les atteint pas.
  outsideSections: number;
  places: PlaceReading[];
}

function readBlock(
  block: ContentNode,
  index: number,
  options: MarkdownOptions = {},
): BlockReading {
  const kind = block.attrs?.['kind'];
  return {
    rank: index + 1,
    fingerprint: fingerprintOf(block),
    type: block.type,
    ...(typeof kind === 'string' ? { kind } : {}),
    editable: !isStructural(block),
    ...contentToMarkdown({ type: 'doc', content: [block] }, options),
  };
}

// Les blocs d'un conteneur, chacun avec ce qu'il faut pour le désigner.
export function readBlocksIn(
  document: ContentNode,
  container: BlockContainer,
  options: MarkdownOptions = {},
): BlockReading[] {
  try {
    return blocksIn(document, container).map((block, index) =>
      readBlock(block, index, options),
    );
  } catch (error) {
    if (error instanceof SectionEditError) {
      throw new NotFoundException(error.message);
    }
    throw error;
  }
}

function matching(filter: BlockFilter): (block: ContentNode) => boolean {
  return (block) =>
    block.type === filter.type &&
    (filter.kind === undefined || block.attrs?.['kind'] === filter.kind);
}

function readPlace(name: CourseDocument, place: FoundPlace): PlaceReading {
  return {
    document: name,
    ...place.container,
    title: place.title,
    blocks: place.found.map(({ rank, block }) => readBlock(block, rank - 1)),
  };
}

function documentOf(course: Course, name: CourseDocument): ContentNode | null {
  if (name === 'cours') {
    return course.content;
  }
  return name === 'fiche' ? course.sheetContent : course.exercisesContent;
}

function outline(course: Course, name: CourseDocument): DocumentOutline | null {
  const document = documentOf(course, name);
  if (document === null) {
    return null;
  }
  return name === 'exercices'
    ? { sections: outlineOf(document), exercises: exercisesOf(document) }
    : { sections: outlineOf(document) };
}

// Lecture des cours pour le serveur MCP : leur plan, et leur contenu en Markdown du contrat.
@Injectable()
export class CourseReaderService {
  constructor(private readonly coursesService: CoursesService) {}

  async outline(
    courseId: number,
    name?: CourseDocument,
  ): Promise<CourseOutline> {
    const course = await this.coursesService.findById(courseId);
    return {
      id: course.id,
      ue: course.ue?.code ?? '',
      title: course.title,
      revision: course.revision,
      updatedAt: course.updatedAt,
      documents: Object.fromEntries(
        (name === undefined ? COURSE_DOCUMENTS : [name]).map((document) => [
          document,
          outline(course, document),
        ]),
      ),
    };
  }

  async read(
    courseId: number,
    name: CourseDocument,
    sectionId?: string,
    options: MarkdownOptions = {},
  ): Promise<DocumentReading> {
    const course = await this.coursesService.findById(courseId);
    const document = documentOf(course, name);
    if (document === null) {
      throw new NotFoundException(MISSING[name]);
    }
    const content =
      sectionId === undefined
        ? document.content
        : sectionOf(document, sectionId);
    if (!content) {
      throw new NotFoundException(
        `Ce document n’a pas de section « ${sectionId} ». Ses sections sont données par get_course_outline.`,
      );
    }
    return {
      course: course.id,
      document: name,
      ...(sectionId === undefined
        ? {}
        : { section: outlineOf({ type: 'doc', content })[0] }),
      revision: course.revision,
      ...contentToMarkdown({ type: 'doc', content }, options),
    };
  }

  // Les blocs d'une section, ou de l'énoncé ou du corrigé d'un exercice, un par un :
  // tous, ou ceux d'une plage de rangs.
  async readBlocks(
    courseId: number,
    name: CourseDocument,
    container: BlockContainer,
    range?: RankRange,
    options: MarkdownOptions = {},
  ): Promise<BlocksReading> {
    const course = await this.coursesService.findById(courseId);
    const document = documentOf(course, name);
    if (document === null) {
      throw new NotFoundException(MISSING[name]);
    }
    const blocks = readBlocksIn(document, container, options);
    return {
      course: course.id,
      document: name,
      ...container,
      revision: course.revision,
      ...(range ? { total: blocks.length } : {}),
      blocks: range ? inRange(blocks, range) : blocks,
    };
  }

  // Les blocs d'un type dans tout le cours, ou dans un seul de ses documents.
  async findBlocks(
    courseId: number,
    filter: BlockFilter,
    name?: CourseDocument,
  ): Promise<BlockSearch> {
    const course = await this.coursesService.findById(courseId);
    if (name !== undefined && documentOf(course, name) === null) {
      throw new NotFoundException(MISSING[name]);
    }
    const places: PlaceReading[] = [];
    let outsideSections = 0;
    for (const document of name === undefined ? COURSE_DOCUMENTS : [name]) {
      const content = documentOf(course, document);
      const result = content && findBlocks(content, matching(filter));
      outsideSections += result?.outside ?? 0;
      places.push(
        ...(result?.places ?? []).map((place) => readPlace(document, place)),
      );
    }
    return {
      course: course.id,
      revision: course.revision,
      ...filter,
      count: places.reduce((sum, place) => sum + place.blocks.length, 0),
      outsideSections,
      places,
    };
  }

  readFormat(): Promise<string> {
    return readFile(FORMAT_FILE, 'utf8');
  }
}
