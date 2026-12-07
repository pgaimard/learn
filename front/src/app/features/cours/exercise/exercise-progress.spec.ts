import { AttemptRecord } from './exercise-attempts.service';
import { showExerciseProgress } from './exercise-progress';

function record(
  id: number,
  submittedAt: string | null,
  score: number | null = null,
): AttemptRecord {
  return {
    id,
    exerciseKey: 'exercice-1',
    kind: 'exercise',
    score,
    maxScore: score === null ? null : 20,
    submittedAt,
    updatedAt: '2026-12-01T10:00:00.000Z',
  };
}

describe('showExerciseProgress', () => {
  let exercise: HTMLElement;

  beforeEach(() => {
    exercise = document.createElement('section');
    exercise.innerHTML =
      '<span class="exercise-tags"></span>' +
      '<button class="exercise-open">Faire l’exercice</button>' +
      '<div class="exercise-history"></div>';
  });

  function tags(): string[] {
    return Array.from(exercise.querySelectorAll('.exercise-tag')).map((tag) => tag.textContent);
  }

  it('laisse sans étiquette ni historique un exercice jamais ouvert', () => {
    showExerciseProgress(exercise, []);

    expect(tags()).toEqual([]);
    expect(exercise.querySelector('.exercise-history')?.childElementCount).toBe(0);
    expect(exercise.querySelector('.exercise-open')?.textContent).toBe('Faire l’exercice');
  });

  it('signale un exercice commencé, et propose de le reprendre', () => {
    showExerciseProgress(exercise, [record(1, null)]);

    expect(tags()).toEqual(['Commencé']);
    expect(exercise.querySelector('.exercise-open')?.textContent).toBe('Reprendre l’exercice');
    expect(exercise.querySelectorAll('.exercise-attempt')).toHaveLength(0);
  });

  it('signale un exercice fait, avec ses réponses de la plus récente à la plus ancienne', () => {
    showExerciseProgress(exercise, [
      record(1, '2026-11-20T10:00:00.000Z', 12.5),
      record(3, null),
      record(2, '2026-11-27T09:30:00.000Z'),
    ]);

    expect(tags()).toEqual(['Fait · 2 fois', 'Commencé']);
    const lines = Array.from(exercise.querySelectorAll<HTMLElement>('.exercise-attempt'));
    expect(lines.map((line) => line.dataset['attempt'])).toEqual(['2', '1']);
    expect(lines[0].textContent).toContain('non notée');
    expect(lines[1].textContent).toContain('12,5 / 20');
  });

  it('efface l’état précédent quand les réponses changent', () => {
    showExerciseProgress(exercise, [record(1, '2026-11-20T10:00:00.000Z')]);
    showExerciseProgress(exercise, []);

    expect(tags()).toEqual([]);
    expect(exercise.querySelectorAll('.exercise-attempt')).toHaveLength(0);
  });
});
