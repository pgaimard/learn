import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  In,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { collectFigures } from '../courses/content/collect-figures.js';
import { ContentNode, EMPTY_CONTENT } from '../courses/content/content-node.js';
import { extractPlainText } from '../courses/content/extract-plain-text.js';
import { validateContent } from '../courses/content/validate-content.js';
import type { SnapshotOrigin } from '../courses/snapshots/course-snapshot.entity.js';
import {
  ObjectSnapshotsService,
  ObjectSnapshotSummary,
  SnapshotTarget,
} from '../snapshots/object-snapshots.service.js';
import { Ue } from '../ue/ue.entity.js';
import { Command } from './command.entity.js';
import { commandTarget } from './command-snapshots.js';
import { CreateToolDto } from './dto/create-tool.dto.js';
import { mergeItems } from './merge-items.js';
import { Tool, ToolMode, ToolVariant } from './tool.entity.js';

const UNIQUE_VIOLATION = '23505';

// Résumé d'un outil pour la liste.
export interface ToolSummary extends Pick<Tool, 'id' | 'name' | 'summary'> {
  ueCodes: string[];
}

// État d'un outil gardé dans un instantané. Les modes et les déclinaisons y sont par leur
// nom : c'est par lui qu'une restauration retrouve ceux qui existent encore.
export interface ToolState {
  name: string;
  summary: string;
  content: ContentNode;
  ueCodes: string[];
  modes: Pick<ToolMode, 'name' | 'prompt' | 'entry'>[];
  variants: string[];
}

function targetOf(id: number): SnapshotTarget {
  return { type: 'tool', id };
}

const TOOL_RELATIONS = { modes: true, variants: true, ues: true } as const;
const TOOL_ORDER = {
  modes: { position: 'ASC' },
  variants: { position: 'ASC' },
  ues: { position: 'ASC' },
} as const;

// Ce qu'une création reçoit, de l'interface (DTO validé) ou de l'IA ; une modification
// n'en donne qu'une partie.
export type ToolInput = Omit<CreateToolDto, 'content'> & { content?: object };
export type ToolChanges = Partial<ToolInput>;

// Écriture de l'IA : la date de modification de l'outil qu'elle a lue (ISO 8601).
export interface AiToolWrite {
  readAt: string;
}

export function sameName(a: string, b: string): boolean {
  return a.toLocaleLowerCase('fr') === b.toLocaleLowerCase('fr');
}

@Injectable()
export class ToolsService {
  constructor(
    @InjectRepository(Tool) private readonly tools: Repository<Tool>,
    @InjectRepository(Ue) private readonly ues: Repository<Ue>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly snapshots: ObjectSnapshotsService,
  ) {}

  async findAll(): Promise<ToolSummary[]> {
    const tools = await this.tools.find({
      select: { id: true, name: true, summary: true },
      relations: { ues: true },
    });
    return tools
      .map(({ id, name, summary, ues }) => ({
        id,
        name,
        summary,
        ueCodes: ues.map((ue) => ue.code).sort(),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }

  async findById(id: number): Promise<Tool> {
    const tool = await this.tools.findOne({
      where: { id },
      relations: TOOL_RELATIONS,
      order: TOOL_ORDER,
    });
    if (!tool) {
      throw new NotFoundException('Cet outil n’existe pas.');
    }
    return tool;
  }

  // author : une création par l'IA est inscrite dans les versions de l'outil.
  async create(
    input: ToolInput,
    author: 'editor' | 'ai' = 'editor',
  ): Promise<Tool> {
    const tool = this.tools.create({
      content: EMPTY_CONTENT,
      plainText: '',
      modes: [],
      variants: [],
      ues: [],
    });
    await this.apply(tool, input);
    const saved = await this.dataSource.transaction(async (manager) => {
      const created = await this.save(tool, manager);
      if (author === 'ai') {
        await this.snapshots.recordCreation(
          manager,
          targetOf(created.id),
          created.name,
        );
      }
      return created;
    });
    return this.findById(saved.id);
  }

  // ai : écriture de l'IA. Elle est refusée si l'outil a changé depuis sa lecture, et
  // l'état d'avant est gardé dans un instantané.
  async update(
    id: number,
    changes: ToolChanges,
    ai?: AiToolWrite,
  ): Promise<Tool> {
    const tool = await this.findById(id);
    await this.apply(tool, changes);
    await this.dataSource.transaction(async (manager) => {
      if (ai) {
        await this.assertUnchanged(manager, id, ai.readAt);
        await this.takeSnapshot(manager, id, 'ai');
      }
      await this.save(tool, manager);
    });
    return this.findById(id);
  }

  // Les commandes de l'outil partent avec lui, et leurs instantanés avec elles.
  async remove(id: number): Promise<void> {
    const tool = await this.findById(id);
    await this.dataSource.transaction(async (manager) => {
      const commands = await manager.find(Command, {
        select: { id: true },
        where: { tool: { id } },
      });
      for (const command of commands) {
        await this.snapshots.removeFor(manager, commandTarget(command.id));
      }
      await this.snapshots.removeFor(manager, targetOf(id));
      await manager.delete(Tool, { id: tool.id });
    });
  }

  async listSnapshots(id: number): Promise<ObjectSnapshotSummary[]> {
    await this.findById(id);
    return this.snapshots.list(targetOf(id));
  }

  // Garde l'état de l'outil tel qu'il est en base, à prendre avant de le modifier. À
  // appeler dans la transaction de l'écriture.
  async takeSnapshot(
    manager: EntityManager,
    id: number,
    origin: SnapshotOrigin,
  ): Promise<void> {
    const tool = await manager.findOneOrFail(Tool, {
      where: { id },
      relations: TOOL_RELATIONS,
      order: TOOL_ORDER,
    });
    const state: ToolState = {
      name: tool.name,
      summary: tool.summary,
      content: tool.content,
      ueCodes: tool.ues.map((ue) => ue.code),
      modes: tool.modes.map(({ name, prompt, entry }) => ({
        name,
        prompt,
        entry,
      })),
      variants: tool.variants.map((variant) => variant.name),
    };
    await this.snapshots.take(manager, targetOf(id), origin, tool.name, state);
  }

  // Remet l'outil dans l'état d'un de ses instantanés. L'état actuel est d'abord gardé.
  // Un mode ou une déclinaison de même nom garde son numéro, donc les commandes qui s'y
  // rattachent ; une UE disparue depuis n'est pas remise.
  async restoreSnapshot(id: number, snapshotId: number): Promise<Tool> {
    const tool = await this.findById(id);
    const state = await this.snapshots.findState<ToolState>(
      targetOf(id),
      snapshotId,
    );
    const known = await this.ues.findBy({ code: In(state.ueCodes) });
    await this.apply(tool, {
      name: state.name,
      summary: state.summary,
      content: state.content,
      ueCodes: known.map((ue) => ue.code),
      modes: state.modes.map((mode) => ({
        ...mode,
        id: tool.modes.find((other) => sameName(other.name, mode.name))?.id,
      })),
      variants: state.variants.map((name) => ({
        name,
        id: tool.variants.find((other) => sameName(other.name, name))?.id,
      })),
    });
    await this.dataSource.transaction(async (manager) => {
      await this.takeSnapshot(manager, id, 'restore');
      await this.save(tool, manager);
    });
    return this.findById(id);
  }

  // Reporte sur l'outil les champs fournis ; ceux qui manquent gardent leur valeur.
  private async apply(tool: Tool, input: ToolChanges): Promise<void> {
    tool.name = input.name ?? tool.name;
    tool.summary = input.summary ?? tool.summary ?? '';
    if (input.content !== undefined) {
      tool.content = checkContent(input.content);
      tool.plainText = extractPlainText(tool.content);
    }
    if (input.ueCodes !== undefined) {
      tool.ues = await this.findUes(input.ueCodes);
    }
    if (input.modes !== undefined) {
      tool.modes = mergeItems(tool.modes, input.modes, 'mode', (mode, item) =>
        Object.assign(mode ?? new ToolMode(), {
          name: item.name,
          prompt: item.prompt ?? '',
          entry: item.entry ?? '',
        }),
      );
    }
    if (input.variants !== undefined) {
      tool.variants = mergeItems(
        tool.variants,
        input.variants,
        'déclinaison',
        (variant, item) =>
          Object.assign(variant ?? new ToolVariant(), { name: item.name }),
      );
    }
  }

  // Verrouille l'outil le temps de l'écriture et refuse si sa date de modification n'est
  // plus celle qui a été lue.
  private async assertUnchanged(
    manager: EntityManager,
    id: number,
    readAt: string,
  ): Promise<void> {
    const tool = await manager.findOneOrFail(Tool, {
      select: { id: true, updatedAt: true },
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (tool.updatedAt.toISOString() !== readAt) {
      throw new ConflictException(
        'Cet outil a changé depuis sa lecture : relisez-le avant de le modifier.',
      );
    }
  }

  private async findUes(codes: string[]): Promise<Ue[]> {
    const wanted = [...new Set(codes.map((code) => code.trim().toUpperCase()))];
    const ues = await this.ues.findBy({ code: In(wanted) });
    const missing = wanted.find((code) => !ues.some((ue) => ue.code === code));
    if (missing !== undefined) {
      throw new BadRequestException(`L’UE ${missing} n’existe pas.`);
    }
    return ues;
  }

  private async save(
    tool: Tool,
    manager: EntityManager = this.tools.manager,
  ): Promise<Tool> {
    // Un changement de mode ou de déclinaison seul ne toucherait pas la ligne de
    // l'outil : sa date de modification est avancée à chaque enregistrement.
    tool.updatedAt = new Date();
    try {
      return await manager.save(tool);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(`L’outil « ${tool.name} » existe déjà.`);
      }
      throw error;
    }
  }
}

function checkContent(content: unknown): ContentNode {
  const errors = validateContent(content);
  if (errors.length > 0) {
    throw new BadRequestException(errors);
  }
  if (collectFigures(content as ContentNode).length > 0) {
    throw new BadRequestException(
      'La fiche d’un outil ne peut pas encore contenir d’image.',
    );
  }
  return content as ContentNode;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string }).code === UNIQUE_VIOLATION
  );
}
