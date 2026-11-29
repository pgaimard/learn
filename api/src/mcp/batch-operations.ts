import { BadRequestException } from '@nestjs/common';
import { BlockTarget } from '../courses/content/block-edit.js';
import {
  BlockContainer,
  ExercisePart,
} from '../courses/content/content-blocks.js';
import { BlockPlace, blockPlaceOf } from './block-place.js';
import { CourseDocument } from './course-reader.service.js';
import { BatchOperation } from './course-writer.service.js';

// Une opération telle qu'un appel la donne.
export interface BatchOperationInput {
  op: 'replace' | 'insert' | 'delete';
  section?: string;
  exercise?: string;
  part?: ExercisePart;
  block?: number;
  after?: number;
  fingerprint?: string;
  markdown?: string;
}

export interface Batch {
  document: CourseDocument;
  operations: BatchOperation[];
}

function refuse(number: number, message: string): never {
  throw new BadRequestException(`Opération ${number} : ${message}`);
}

function targetOf(input: BatchOperationInput, number: number): BlockTarget {
  if (
    input.block === undefined ||
    input.fingerprint === undefined ||
    input.after !== undefined
  ) {
    refuse(
      number,
      `« ${input.op} » demande « block » et « fingerprint », sans « after ».`,
    );
  }
  return { rank: input.block, fingerprint: input.fingerprint };
}

function afterOf(
  input: BatchOperationInput,
  number: number,
): BlockTarget | undefined {
  if (
    input.block !== undefined ||
    (input.after === undefined) !== (input.fingerprint === undefined)
  ) {
    refuse(
      number,
      '« insert » prend « after » et « fingerprint » ensemble, ou aucun des deux pour insérer en tête ; « block » ne lui sert pas.',
    );
  }
  return input.after === undefined || input.fingerprint === undefined
    ? undefined
    : { rank: input.after, fingerprint: input.fingerprint };
}

function markdownOf(input: BatchOperationInput, number: number): string {
  if (input.markdown === undefined) {
    refuse(number, `« ${input.op} » demande « markdown ».`);
  }
  return input.markdown;
}

interface PlacedOperation {
  document: CourseDocument;
  operation: BatchOperation;
}

function placeOf(
  input: BatchOperationInput,
  number: number,
  document: CourseDocument | undefined,
): BlockPlace {
  try {
    return blockPlaceOf({
      // Un exercice dit lui-même son document.
      document: input.exercise === undefined ? document : undefined,
      section: input.section,
      exercise: input.exercise,
      part: input.part,
    });
  } catch (error) {
    refuse(number, error instanceof Error ? error.message : '');
  }
}

function editOf(
  input: BatchOperationInput,
  number: number,
  container: BlockContainer,
): BatchOperation {
  if (input.op === 'delete') {
    if (input.markdown !== undefined) {
      refuse(number, '« delete » ne prend pas de « markdown ».');
    }
    return { op: 'delete', container, target: targetOf(input, number) };
  }
  const markdown = markdownOf(input, number);
  return input.op === 'replace'
    ? { op: 'replace', container, target: targetOf(input, number), markdown }
    : { op: 'insert', container, after: afterOf(input, number), markdown };
}

// Le lot tel que le service l'applique. Toutes ses opérations visent le même document :
// une écriture, une révision, un instantané.
export function batchOf(
  inputs: BatchOperationInput[],
  document?: CourseDocument,
): Batch {
  const placed: PlacedOperation[] = inputs.map((input, index) => {
    const place = placeOf(input, index + 1, document);
    return {
      document: place.document,
      operation: editOf(input, index + 1, place.container),
    };
  });
  const target = document ?? placed[0].document;
  if (placed.some((one) => one.document !== target)) {
    throw new BadRequestException(
      'Un lot ne retouche qu’un seul document : séparez les retouches du cours, de la fiche et des exercices en plusieurs appels.',
    );
  }
  return {
    document: target,
    operations: placed.map(({ operation }) => operation),
  };
}
