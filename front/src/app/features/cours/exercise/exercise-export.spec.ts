import { ContentNode } from '../content/content-node';
import { ExerciseAnswer } from './exercise-attempts.service';
import { exportItems } from './exercise-export';

function documentOf(text: string): ContentNode {
  return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

const QUIZ: ContentNode = { type: 'quiz', attrs: { title: '' }, content: [] };
const SECOND_QUIZ: ContentNode = { type: 'quiz', attrs: { title: 'Processus' }, content: [] };

const EXERCISES: ContentNode = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Exercices' }] },
    QUIZ,
    { type: 'exercise', attrs: { key: 'exercice-a', title: 'Ordonnancement' }, content: [] },
    { type: 'exercise', attrs: { key: 'exercice-b', title: '' }, content: [] },
    SECOND_QUIZ,
  ],
};

function answer(
  exerciseKey: string,
  kind: 'exercise' | 'quiz',
  given: ExerciseAnswer['answer'],
  submittedAt: string | null = '2026-12-01T10:00:00.000Z',
): ExerciseAnswer {
  return {
    id: 1,
    exerciseKey,
    kind,
    answer: given,
    correction: null,
    score: null,
    maxScore: null,
    submittedAt,
  };
}

describe('exportItems', () => {
  it('range les réponses dans l’ordre du document, avec le titre de chaque exercice', () => {
    const items = exportItems(EXERCISES, [
      answer('exercice-b', 'exercise', documentOf('Brouillon'), null),
      answer('qcm-2', 'quiz', { checked: [[true, false]] }),
      answer('exercice-a', 'exercise', documentOf('Ma réponse')),
    ]);

    expect(items.map((item) => [item.key, item.title, item.submittedAt !== null])).toEqual([
      ['exercice-a', 'Ordonnancement', true],
      ['exercice-b', 'Exercice 2', false],
      ['qcm-2', 'Processus', true],
    ]);
    expect(items[0].document).toEqual(documentOf('Ma réponse'));
  });

  it('montre un QCM par ses questions, avec les cases à recocher', () => {
    const [item] = exportItems(EXERCISES, [answer('qcm-1', 'quiz', { checked: [[true]] })]);

    expect(item.title).toBe('QCM 1');
    expect(item.document).toEqual({ type: 'doc', content: [QUIZ] });
    expect(item.checked).toEqual({ 'qcm-1': [[true]] });
  });

  it('laisse de côté un exercice sans réponse et un QCM dont les cases n’ont pas été gardées', () => {
    expect(exportItems(EXERCISES, [answer('qcm-1', 'quiz', null)])).toEqual([]);
    expect(exportItems(null, [answer('exercice-a', 'exercise', documentOf('x'))])).toEqual([]);
  });
});
