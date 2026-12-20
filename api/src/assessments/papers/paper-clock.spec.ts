import { clockOf, deadlineOf, elapsedAt } from './paper-clock.js';

const NOON = new Date('2026-12-20T12:00:00.000Z');
const HALF_PAST = new Date('2026-12-20T12:30:00.000Z');
const HOUR = 3_600_000;

describe('Temps d’une copie', () => {
  it('additionne les périodes finies et celle qui court', () => {
    const paper = { elapsedMs: HOUR, resumedAt: NOON };

    expect(elapsedAt(paper, HALF_PAST)).toBe(1.5 * HOUR);
    expect(deadlineOf(paper, 120)).toEqual(
      new Date('2026-12-20T13:00:00.000Z'),
    );
  });

  it('ne compte pas une pause, qui n’a pas d’échéance', () => {
    const paper = { elapsedMs: HOUR, resumedAt: null };

    expect(elapsedAt(paper, HALF_PAST)).toBe(HOUR);
    expect(deadlineOf(paper, 120)).toBeNull();
  });

  it('dit où en est un examen, et rien d’un entraînement', () => {
    const paper = { elapsedMs: 1500, resumedAt: null, submittedAt: null };

    expect(clockOf(paper, 120, NOON)).toEqual({
      durationMinutes: 120,
      elapsedSeconds: 1.5,
      isPaused: true,
    });
    expect(clockOf({ ...paper, submittedAt: NOON }, 120, NOON)?.isPaused).toBe(
      false,
    );
    expect(clockOf(paper, null, NOON)).toBeNull();
  });
});
