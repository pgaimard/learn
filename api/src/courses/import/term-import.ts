import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { TermImage } from '../../terms/images/term-image.entity.js';
import { Term } from '../../terms/term.entity.js';
import type { TermType } from '../../terms/term.entity.js';
import {
  buildImageSource,
  collectFigures,
} from '../content/collect-figures.js';
import { ContentNode, EMPTY_CONTENT } from '../content/content-node.js';
import { extractPlainText } from '../content/extract-plain-text.js';
import { validateContent } from '../content/validate-content.js';
import { ParsedTerm } from './parse-terms.js';
import { findAltText, placeImages } from './place-images.js';

export interface TermReference {
  type: TermType;
  label: string;
}

export interface SortedTerms {
  // Termes absents de l'application : l'import les crée.
  fresh: ParsedTerm[];
  // Termes déjà présents dans l'UE (même type, même libellé sans la casse) : l'import
  // les laisse tels quels.
  duplicates: ParsedTerm[];
}

function keyOf(term: TermReference): string {
  return `${term.type}:${term.label.toLowerCase()}`;
}

export function toReference(term: TermReference): TermReference {
  return { type: term.type, label: term.label };
}

export async function sortTerms(
  manager: EntityManager,
  terms: ParsedTerm[],
  ueId: number,
): Promise<SortedTerms> {
  if (terms.length === 0) {
    return { fresh: [], duplicates: [] };
  }
  const existing = await manager
    .createQueryBuilder(Term, 'term')
    .select(['term.type', 'term.label'])
    .where('term.ue_id = :ueId', { ueId })
    .andWhere('lower(term.label) IN (:...labels)', {
      labels: terms.map((term) => term.label.toLowerCase()),
    })
    .getMany();
  const known = new Set(existing.map(keyOf));
  return {
    fresh: terms.filter((term) => !known.has(keyOf(term))),
    duplicates: terms.filter((term) => known.has(keyOf(term))),
  };
}

// Images du paquet et enregistrement d'une image de terme ; upload renvoie son identifiant.
export interface TermImageWriter {
  files: Map<string, Buffer>;
  upload(termId: number, data: Buffer, altText: string): Promise<number>;
}

// Crée les termes nouveaux, rattachés au cours importé et à son UE, avec leurs images.
export async function insertTerms(
  manager: EntityManager,
  terms: ParsedTerm[],
  origin: { ueId: number; courseId: number },
  images: TermImageWriter,
): Promise<void> {
  for (const term of terms) {
    // Un terme créé entre l'aperçu et l'import reste tel quel, comme tout doublon.
    // La définition est écrite ensuite, une fois ses images enregistrées.
    const inserted = await manager.query<{ id: number }[]>(
      `INSERT INTO terms (type, label, expanded_form, content, plain_text, ue_id, course_id)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [
        term.type,
        term.label,
        term.expandedForm,
        JSON.stringify(EMPTY_CONTENT),
        extractPlainText(term.content),
        origin.ueId,
        origin.courseId,
      ],
    );
    if (inserted.length > 0) {
      const content = await storeImages(inserted[0].id, term, images);
      await manager.query(
        'UPDATE terms SET content = $1::jsonb WHERE id = $2',
        [JSON.stringify(content), inserted[0].id],
      );
    }
  }
}

// Ce qui garde l'état d'un terme avant son remplacement, et dit quelles images ses
// instantanés montrent encore.
export interface TermHistory {
  snapshot(manager: EntityManager, termId: number): Promise<void>;
  keptImageIds(manager: EntityManager, termId: number): Promise<number[]>;
}

// Remplace la définition, la forme développée et le cours d'origine des termes déjà
// présents dans l'UE ; leur libellé reste tel qu'il a été saisi. L'état d'avant est gardé
// dans un instantané. Renvoie les images que plus rien ne montre, dont les fichiers
// restent à effacer une fois la transaction validée.
export async function replaceTerms(
  manager: EntityManager,
  terms: ParsedTerm[],
  origin: { ueId: number; courseId: number },
  images: TermImageWriter,
  history: TermHistory,
): Promise<TermImage[]> {
  const obsolete: TermImage[] = [];
  for (const term of terms) {
    const existing = await manager
      .createQueryBuilder(Term, 'term')
      .select('term.id')
      .where('term.ue_id = :ueId', { ueId: origin.ueId })
      .andWhere('term.type = :type', { type: term.type })
      .andWhere('lower(term.label) = lower(:label)', { label: term.label })
      .getOne();
    if (!existing) {
      continue;
    }
    await history.snapshot(manager, existing.id);
    const content = await storeImages(existing.id, term, images);
    await manager.query(
      `UPDATE terms
          SET expanded_form = $1, content = $2::jsonb, plain_text = $3,
              course_id = $4, updated_at = now()
        WHERE id = $5`,
      [
        term.expandedForm,
        JSON.stringify(content),
        extractPlainText(content),
        origin.courseId,
        existing.id,
      ],
    );
    obsolete.push(
      ...(await removeUnusedImages(manager, existing.id, content, history)),
    );
  }
  return obsolete;
}

// Supprime les images du terme que ni sa nouvelle définition ni ses instantanés ne montrent.
async function removeUnusedImages(
  manager: EntityManager,
  termId: number,
  content: ContentNode,
  history: TermHistory,
): Promise<TermImage[]> {
  const kept = new Set([
    ...collectFigures(content).map((figure) => figure.imageId),
    ...(await history.keptImageIds(manager, termId)),
  ]);
  const stored = await manager.findBy(TermImage, { termId });
  const unused = stored.filter((image) => !kept.has(image.id));
  await manager.remove([...unused]);
  return unused;
}

// Enregistre les images d'une définition et renvoie celle-ci avec leurs adresses.
async function storeImages(
  termId: number,
  term: ParsedTerm,
  images: TermImageWriter,
): Promise<ContentNode> {
  const sources = new Map<string, string>();
  for (const path of term.imagePaths) {
    const data = images.files.get(path);
    if (!data) {
      throw new BadRequestException(
        `termes.json, « ${term.label} » référence « ${path} », absent du paquet.`,
      );
    }
    const imageId = await images.upload(
      termId,
      data,
      findAltText(term.content, path),
    );
    sources.set(path, buildImageSource('terms', termId, imageId));
  }
  const content = placeImages(term.content, sources);
  const errors = validateContent(content);
  if (errors.length > 0) {
    throw new BadRequestException(errors);
  }
  return content;
}
