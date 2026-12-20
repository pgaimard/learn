import { ContentNode } from '../../courses/content/content-node.js';

// Une note se garde au centième.
function round(value: number): number {
  return Math.round(value * 100) / 100;
}

// Points d'un QCM : chaque question compte autant que les autres, et n'est juste que si les
// cases cochées sont exactement les bonnes réponses.
export function quizScore(
  quiz: ContentNode,
  checked: boolean[][],
  points: number,
): number {
  const questions = quiz.content ?? [];
  const right = questions.filter((question, rank) =>
    (question.content ?? [])
      .filter((node) => node.type === 'quizChoice')
      .every(
        (choice, index) =>
          (choice.attrs?.['correct'] === true) ===
          (checked[rank]?.[index] === true),
      ),
  ).length;
  return questions.length === 0
    ? 0
    : round((points * right) / questions.length);
}

// Total des points obtenus, ramené sur 20.
export function gradeOf(earned: number, totalPoints: number): number {
  return round((earned * 20) / totalPoints);
}
