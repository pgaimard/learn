import { EntityManager } from 'typeorm';
import type { SnapshotOrigin } from '../courses/snapshots/course-snapshot.entity.js';
import {
  ObjectSnapshotsService,
  SnapshotTarget,
} from '../snapshots/object-snapshots.service.js';
import { Command } from './command.entity.js';
import { ToolVariant } from './tool.entity.js';

// État d'une commande gardé dans un instantané. Le mode et les déclinaisons y sont par
// leur nom : leurs numéros peuvent avoir changé quand on le restaure.
export interface CommandState {
  name: string;
  summary: string;
  syntax: string;
  notes: string;
  themes: string[];
  mode: string | null;
  variants: string[];
  ueCodes: string[];
  courseIds: number[];
  options: { text: string; description: string; variants: string[] }[];
  examples: { line: string; explanation: string; output: string }[];
}

export function commandTarget(id: number): SnapshotTarget {
  return { type: 'command', id };
}

function names(variants: ToolVariant[]): string[] {
  return variants
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((variant) => variant.name);
}

// Garde l'état de la commande tel qu'il est en base, à prendre avant de la modifier. À
// appeler dans la transaction de l'écriture.
export async function takeCommandSnapshot(
  manager: EntityManager,
  snapshots: ObjectSnapshotsService,
  id: number,
  origin: SnapshotOrigin,
): Promise<void> {
  const command = await manager.findOneOrFail(Command, {
    where: { id },
    relations: {
      mode: true,
      variants: true,
      ues: true,
      options: { variants: true },
      examples: true,
    },
    order: {
      ues: { position: 'ASC' },
      options: { position: 'ASC' },
      examples: { position: 'ASC' },
    },
  });
  const courses = await manager.query<{ id: number }[]>(
    'SELECT course_id AS id FROM command_courses WHERE command_id = $1 ORDER BY course_id',
    [id],
  );
  const state: CommandState = {
    name: command.name,
    summary: command.summary,
    syntax: command.syntax,
    notes: command.notes,
    themes: command.themes,
    mode: command.mode?.name ?? null,
    variants: names(command.variants),
    ueCodes: command.ues.map((ue) => ue.code),
    courseIds: courses.map((course) => course.id),
    options: command.options.map((option) => ({
      text: option.text,
      description: option.description,
      variants: names(option.variants),
    })),
    examples: command.examples.map(({ line, explanation, output }) => ({
      line,
      explanation,
      output,
    })),
  };
  await snapshots.take(manager, commandTarget(id), origin, command.name, state);
}
