import type { Paper } from './paper.entity.js';

type Clocked = Pick<Paper, 'elapsedMs' | 'resumedAt'>;

// Temps d'une copie d'examen, tel que l'écran le lit.
export interface PaperClock {
  durationMinutes: number;
  elapsedSeconds: number;
  isPaused: boolean;
}

// Temps passé sur la copie à cet instant, pauses non comprises.
export function elapsedAt({ elapsedMs, resumedAt }: Clocked, at: Date): number {
  return resumedAt === null
    ? elapsedMs
    : elapsedMs + Math.max(at.getTime() - resumedAt.getTime(), 0);
}

// Instant où le temps sera écoulé ; null quand il ne court pas.
export function deadlineOf(
  { elapsedMs, resumedAt }: Clocked,
  durationMinutes: number | null,
): Date | null {
  return resumedAt === null || durationMinutes === null
    ? null
    : new Date(resumedAt.getTime() + durationMinutes * 60_000 - elapsedMs);
}

// null pour un entraînement, qui n'est pas chronométré.
export function clockOf(
  paper: Clocked & Pick<Paper, 'submittedAt'>,
  durationMinutes: number | null,
  now: Date,
): PaperClock | null {
  return durationMinutes === null
    ? null
    : {
        durationMinutes,
        elapsedSeconds: elapsedAt(paper, now) / 1000,
        isPaused: paper.submittedAt === null && paper.resumedAt === null,
      };
}
