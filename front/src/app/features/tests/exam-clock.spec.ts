import { countdownLabel, durationLabel, remainingMs } from './exam-clock';

describe('Temps d’un examen', () => {
  it('donne le temps qui reste, jamais négatif', () => {
    const clock = { durationMinutes: 120, elapsedSeconds: 3600.5, isPaused: false };

    expect(remainingMs(clock)).toBe(3_599_500);
    expect(remainingMs({ ...clock, elapsedSeconds: 8000 })).toBe(0);
  });

  it('écrit un compte à rebours et une durée', () => {
    expect(countdownLabel(7_145_000)).toBe('1:59:05');
    expect(countdownLabel(400)).toBe('0:00:01');
    expect(countdownLabel(-5)).toBe('0:00:00');
    expect([45, 90, 120, 125].map(durationLabel)).toEqual(['45 min', '1 h 30', '2 h', '2 h 05']);
  });
});
