import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { ContentNode } from '../courses/content/content-node.js';
import {
  ImageRule,
  markdownToContent,
} from '../courses/import/markdown-to-content.js';
import { Tool } from '../tools/tool.entity.js';
import { sameName, ToolsService } from '../tools/tools.service.js';
import { toolAbout } from './reference-reader.service.js';

const NO_IMAGE: ImageRule = {
  accepts: () => false,
  expected: 'la fiche d’un outil ne contient pas d’image',
};

// Mode d'un outil, avec les clés de commandes.json.
export interface WrittenMode {
  nom: string;
  invite?: string;
  entree?: string;
}

// Ce que l'IA écrit d'un outil, avec les clés de commandes.json.
export interface WrittenTool {
  outil?: string;
  presentation?: string;
  fonctionnement?: string;
  modes?: WrittenMode[];
  declinaisons?: string[];
  ues?: string[];
}

function contentOf(markdown: string | undefined): ContentNode | undefined {
  if (markdown === undefined) {
    return undefined;
  }
  const converted = markdownToContent(markdown, 0, 'Fonctionnement', NO_IMAGE);
  if (converted.errors.length > 0) {
    throw new BadRequestException(converted.errors);
  }
  return converted.document;
}

function toMode(mode: WrittenMode, id?: number) {
  return { id, name: mode.nom, prompt: mode.invite, entry: mode.entree };
}

// Les modes de l'outil, ceux qui sont réécrits mis à jour à leur place, les nouveaux à la
// suite : l'IA ne retire aucun mode.
function mergedModes(tool: Tool, written: WrittenMode[]) {
  const kept = tool.modes.map((mode) => {
    const change = written.find((other) => sameName(other.nom, mode.name));
    return toMode(
      {
        nom: mode.name,
        invite: change?.invite ?? mode.prompt,
        entree: change?.entree ?? mode.entry,
      },
      mode.id,
    );
  });
  const added = written.filter(
    (mode) => !tool.modes.some((other) => sameName(other.name, mode.nom)),
  );
  return [...kept, ...added.map((mode) => toMode(mode))];
}

// Les déclinaisons de l'outil, les nouvelles à la suite : l'IA n'en retire aucune.
function mergedVariants(tool: Tool, written: string[]) {
  const added = written.filter(
    (name) => !tool.variants.some((other) => sameName(other.name, name)),
  );
  return [
    ...tool.variants.map(({ id, name }) => ({ id, name })),
    ...added.map((name) => ({ name })),
  ];
}

function mergedUes(tool: Tool, written: string[]): string[] {
  return [...tool.ues.map((ue) => ue.code), ...written];
}

// Écritures de l'IA sur les outils. Le Markdown est converti ici ; les règles (liste
// blanche, doublons, instantané, date de modification lue) sont celles de ToolsService.
@Injectable()
export class ToolWriterService {
  constructor(private readonly toolsService: ToolsService) {}

  // Crée un outil. Un outil de même nom est un doublon : la création est refusée, avec
  // l'identifiant de l'existant.
  async createTool(tool: WrittenTool & { outil: string }): Promise<object> {
    const existing = (await this.toolsService.findAll()).find((other) =>
      sameName(other.name, tool.outil),
    );
    if (existing) {
      throw new ConflictException(
        `L’outil « ${tool.outil} » existe déjà : c’est l’outil ${existing.id}. Pour le modifier, lisez-le avec read_tool puis utilisez update_tool.`,
      );
    }
    const created = await this.toolsService.create(
      {
        name: tool.outil,
        summary: tool.presentation,
        content: contentOf(tool.fonctionnement),
        modes: tool.modes?.map((mode) => toMode(mode)),
        variants: tool.declinaisons?.map((name) => ({ name })),
        ueCodes: tool.ues,
      },
      'ai',
    );
    return toolAbout(created);
  }

  // Modifie un outil lu à cette date de modification. Les modes, les déclinaisons et les
  // UE donnés s'ajoutent à ceux de l'outil.
  async updateTool(
    id: number,
    readAt: string,
    changes: WrittenTool,
  ): Promise<object> {
    if (Object.values(changes).every((value) => value === undefined)) {
      throw new BadRequestException('Indiquez au moins un champ à modifier.');
    }
    const tool = await this.toolsService.findById(id);
    const updated = await this.toolsService.update(
      id,
      {
        name: changes.outil,
        summary: changes.presentation,
        content: contentOf(changes.fonctionnement),
        modes: changes.modes && mergedModes(tool, changes.modes),
        variants:
          changes.declinaisons && mergedVariants(tool, changes.declinaisons),
        ueCodes: changes.ues && mergedUes(tool, changes.ues),
      },
      { readAt },
    );
    return toolAbout(updated);
  }
}
