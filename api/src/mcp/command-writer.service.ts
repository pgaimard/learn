import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import {
  CommandChanges,
  CommandsService,
  CommandView,
} from '../tools/commands.service.js';
import { Tool } from '../tools/tool.entity.js';
import { sameName, ToolsService } from '../tools/tools.service.js';
import { commandEntry } from './reference-reader.service.js';

// Ce que l'IA écrit d'une commande, avec les clés de commandes.json.
export interface WrittenCommand {
  nom?: string;
  description?: string;
  syntaxe?: string;
  // null : la commande ne dépend d'aucun mode.
  mode?: string | null;
  declinaisons?: string[];
  themes?: string[];
  notes?: string;
  options?: { texte: string; description?: string; declinaisons?: string[] }[];
  exemples?: { ligne: string; explication?: string; sortie?: string }[];
  ues?: string[];
  cours?: number[];
}

function modeIdOf(tool: Tool, name: string | null): number | null {
  if (name === null) {
    return null;
  }
  const mode = tool.modes.find((other) => sameName(other.name, name));
  if (!mode) {
    throw new BadRequestException(
      `L’outil n’a pas de mode « ${name} » : ajoutez-le d’abord avec update_tool.`,
    );
  }
  return mode.id;
}

function variantIdsOf(tool: Tool, names: string[]): number[] {
  return names.map((name) => {
    const variant = tool.variants.find((other) => sameName(other.name, name));
    if (!variant) {
      throw new BadRequestException(
        `L’outil n’a pas de déclinaison « ${name} » : ajoutez-la d’abord avec update_tool.`,
      );
    }
    return variant.id;
  });
}

// Les champs écrits, traduits pour l'outil : modes et déclinaisons par leur numéro.
function changesOf(written: WrittenCommand, tool: Tool): CommandChanges {
  return {
    name: written.nom,
    summary: written.description,
    syntax: written.syntaxe,
    notes: written.notes,
    themes: written.themes,
    modeId:
      written.mode === undefined ? undefined : modeIdOf(tool, written.mode),
    variantIds:
      written.declinaisons && variantIdsOf(tool, written.declinaisons),
    options: written.options?.map((option) => ({
      text: option.texte,
      description: option.description,
      variantIds: variantIdsOf(tool, option.declinaisons ?? []),
    })),
    examples: written.exemples?.map((example) => ({
      line: example.ligne,
      explanation: example.explication,
      output: example.sortie,
    })),
    ueCodes: written.ues,
    courseIds: written.cours,
  };
}

// Écritures de l'IA sur les commandes. Les noms de mode et de déclinaison sont traduits
// ici ; les règles (doublons, instantané, date de modification lue) sont celles de
// CommandsService.
@Injectable()
export class CommandWriterService {
  constructor(
    private readonly toolsService: ToolsService,
    private readonly commandsService: CommandsService,
  ) {}

  // Crée une commande dans l'outil. Une commande de même nom y est un doublon : la
  // création est refusée, avec l'identifiant de l'existante.
  async createCommand(
    toolId: number,
    command: WrittenCommand & { nom: string },
  ): Promise<object> {
    const tool = await this.toolsService.findById(toolId);
    const existing = (await this.commandsService.findByTool(toolId)).find(
      (other) => sameName(other.name, command.nom),
    );
    if (existing) {
      throw new ConflictException(
        `La commande « ${command.nom} » existe déjà dans cet outil : c’est la commande ${existing.id}. Pour la modifier, lisez-la avec read_commands puis utilisez update_command.`,
      );
    }
    const created = await this.commandsService.create(
      toolId,
      changesOf(command, tool),
      'ai',
    );
    return commandEntry(created, tool);
  }

  // Modifie une commande lue à cette date de modification. Les UE et les cours donnés
  // s'ajoutent à ceux de la commande.
  async updateCommand(
    target: { tool: number; command: number; readAt: string },
    changes: WrittenCommand,
  ): Promise<object> {
    if (Object.values(changes).every((value) => value === undefined)) {
      throw new BadRequestException('Indiquez au moins un champ à modifier.');
    }
    const tool = await this.toolsService.findById(target.tool);
    const current = await this.findCommand(target.tool, target.command);
    const updated = await this.commandsService.update(
      target.tool,
      target.command,
      {
        ...changesOf(changes, tool),
        ueCodes: changes.ues && [...current.ueCodes, ...changes.ues],
        courseIds: changes.cours && [
          ...current.courses.map((course) => course.id),
          ...changes.cours,
        ],
      },
      { readAt: target.readAt },
    );
    return commandEntry(updated, tool);
  }

  private async findCommand(toolId: number, id: number): Promise<CommandView> {
    const commands = await this.commandsService.findByTool(toolId);
    const command = commands.find((other) => other.id === id);
    if (!command) {
      throw new BadRequestException(
        'Cette commande n’existe pas dans cet outil.',
      );
    }
    return command;
  }
}
