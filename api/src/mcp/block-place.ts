import { BadRequestException } from '@nestjs/common';
import {
  BlockContainer,
  ExercisePart,
} from '../courses/content/content-blocks.js';
import { CourseDocument } from './course-reader.service.js';

// Ce qu'un appel donne pour désigner où sont les blocs.
export interface BlockPlaceInput {
  document?: CourseDocument;
  section?: string;
  exercise?: string;
  part?: ExercisePart;
}

// Document et conteneur où lire ou retoucher des blocs.
export interface BlockPlace {
  document: CourseDocument;
  container: BlockContainer;
}

// Une section se désigne dans son document ; un exercice est toujours dans les exercices.
export function blockPlaceOf(input: BlockPlaceInput): BlockPlace {
  const { document, section, exercise, part } = input;
  if (section !== undefined && exercise === undefined) {
    if (document === undefined || part !== undefined) {
      throw new BadRequestException(
        'Une section demande « document », et « part » ne vaut que pour un exercice.',
      );
    }
    return { document, container: { section } };
  }
  if (exercise !== undefined && section === undefined) {
    if (document !== undefined && document !== 'exercices') {
      throw new BadRequestException(
        'Un exercice est dans le document « exercices ».',
      );
    }
    return {
      document: 'exercices',
      container: { exercise, part: part ?? 'corrige' },
    };
  }
  throw new BadRequestException(
    'Donnez « section » (avec « document ») ou « exercise », l’un ou l’autre.',
  );
}
