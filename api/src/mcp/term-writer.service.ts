import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { isImageSource } from '../courses/content/collect-figures.js';
import { ContentNode } from '../courses/content/content-node.js';
import {
  ImageRule,
  markdownToContent,
} from '../courses/import/markdown-to-content.js';
import { TermType } from '../terms/term.entity.js';
import { TermsService } from '../terms/terms.service.js';
import { termAbout, TermTypeChoice } from './reference-reader.service.js';

const TYPES: Record<TermTypeChoice, TermType> = {
  definition: 'definition',
  acronyme: 'acronym',
};

// Une image s'écrit par l'adresse que la lecture a donnée ; l'application vérifie
// ensuite qu'elle appartient bien au terme.
const STORED_IMAGES: ImageRule = {
  accepts: isImageSource,
  expected:
    'écrivez l’adresse d’une image du terme telle que la lecture la donne (/api/terms/<terme>/images/<numéro>)',
};

// Terme à créer, avec les clés de termes.json.
export interface NewTerm {
  ue: string;
  type: TermTypeChoice;
  libelle: string;
  forme_developpee?: string;
  definition?: string;
  cours?: number;
}

// Ce qui change dans un terme ; un champ absent reste tel quel.
export interface TermChanges {
  libelle?: string;
  forme_developpee?: string;
  definition?: string;
  // null : le terme n'est plus rattaché à un cours.
  cours?: number | null;
}

function contentOf(definition: string): ContentNode {
  const converted = markdownToContent(
    definition,
    0,
    'Définition',
    STORED_IMAGES,
  );
  if (converted.errors.length > 0) {
    throw new BadRequestException(converted.errors);
  }
  return converted.document;
}

// Écritures de l'IA sur les termes. Le Markdown est converti ici ; les règles (liste
// blanche, doublons, instantané, date de modification lue) sont celles de TermsService.
@Injectable()
export class TermWriterService {
  constructor(private readonly termsService: TermsService) {}

  // Crée un terme dans l'UE. Un terme de même type et de même libellé y est un doublon :
  // la création est refusée, avec l'identifiant de l'existant.
  async createTerm(term: NewTerm): Promise<object> {
    const type = TYPES[term.type];
    if (type === 'definition' && term.definition === undefined) {
      throw new BadRequestException(
        'La définition est requise pour un terme de type « definition ».',
      );
    }
    const duplicate = await this.termsService.findDuplicate(
      term.ue,
      type,
      term.libelle,
    );
    if (duplicate) {
      throw new ConflictException(
        `« ${term.libelle} » existe déjà dans cette UE : c’est le terme ${duplicate.id}. Pour le modifier, lisez-le avec read_term puis utilisez update_term.`,
      );
    }
    const created = await this.termsService.create(
      {
        type,
        label: term.libelle,
        expandedForm: term.forme_developpee,
        content:
          term.definition === undefined
            ? undefined
            : contentOf(term.definition),
        ueCode: term.ue,
        courseId: term.cours,
      },
      'ai',
    );
    return termAbout(created);
  }

  // Modifie un terme lu à cette date de modification.
  async updateTerm(
    id: number,
    readAt: string,
    changes: TermChanges,
  ): Promise<object> {
    if (Object.values(changes).every((value) => value === undefined)) {
      throw new BadRequestException('Indiquez au moins un champ à modifier.');
    }
    const updated = await this.termsService.update(
      id,
      {
        label: changes.libelle,
        expandedForm: changes.forme_developpee,
        content:
          changes.definition === undefined
            ? undefined
            : contentOf(changes.definition),
        courseId: changes.cours,
      },
      { readAt },
    );
    return termAbout(updated);
  }
}
