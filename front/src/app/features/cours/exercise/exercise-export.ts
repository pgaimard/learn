import { ContentNode } from '../content/content-node';
import { ExerciseAnswer, isQuizAnswers } from './exercise-attempts.service';

// Ce que l'export des réponses montre pour un exercice ou un QCM du cours.
export interface ExportItem {
  key: string;
  kind: 'exercise' | 'quiz';
  title: string;
  // Date de validation ; null pour un brouillon en cours.
  submittedAt: string | null;
  // Exercice : la réponse rédigée. QCM : ses questions, à afficher avec les cases cochées.
  document: ContentNode;
  // QCM : les cases à recocher, sous la clé du seul QCM du document.
  checked: Record<string, boolean[][]>;
}

// Clé sous laquelle un document fait d'un seul QCM le désigne.
const ONLY_QUIZ = 'qcm-1';

function titleOf(block: ContentNode, fallback: string): string {
  const title = String(block.attrs?.['title'] ?? '').trim();
  return title === '' ? fallback : title;
}

// Exercices et QCM du cours auxquels on a répondu, dans l'ordre du document. Un exercice
// sans réponse, ou un QCM validé avant que ses cases ne soient gardées, n'y figure pas.
export function exportItems(
  exercises: ContentNode | null,
  answers: ExerciseAnswer[],
): ExportItem[] {
  const byKey = new Map(answers.map((answer) => [answer.exerciseKey, answer]));
  const items: ExportItem[] = [];
  let exerciseRank = 0;
  let quizRank = 0;
  for (const block of exercises?.content ?? []) {
    if (block.type === 'exercise') {
      exerciseRank++;
      const key = String(block.attrs?.['key'] ?? '');
      const given = byKey.get(key);
      if (given?.kind === 'exercise' && given.answer && !isQuizAnswers(given.answer)) {
        items.push({
          key,
          kind: 'exercise',
          title: titleOf(block, `Exercice ${exerciseRank}`),
          submittedAt: given.submittedAt,
          document: given.answer,
          checked: {},
        });
      }
    } else if (block.type === 'quiz') {
      quizRank++;
      // Un QCM est désigné par son rang parmi ceux du document.
      const key = `qcm-${quizRank}`;
      const given = byKey.get(key);
      if (given?.kind === 'quiz' && isQuizAnswers(given.answer)) {
        items.push({
          key,
          kind: 'quiz',
          title: titleOf(block, `QCM ${quizRank}`),
          submittedAt: given.submittedAt,
          document: { type: 'doc', content: [block] },
          checked: { [ONLY_QUIZ]: given.answer.checked },
        });
      }
    }
  }
  return items;
}
