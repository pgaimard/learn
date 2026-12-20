import { ContentNode } from './content-node.js';

// Exercice ou QCM d'un document, avec la clé qui rattache ses réponses. Un QCM est désigné
// par son rang parmi ceux du document : « qcm-1 », « qcm-2 »…
export interface ExerciseTarget {
  key: string;
  kind: 'exercise' | 'quiz';
  title: string;
  block: ContentNode;
}

function stringOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

// Les exercices et les QCM du document, dans leur ordre.
export function exerciseTargetsOf(
  document: ContentNode | null,
): ExerciseTarget[] {
  let quizRank = 0;
  return (document?.content ?? []).flatMap((block): ExerciseTarget[] => {
    const title = stringOf(block.attrs?.['title']);
    if (block.type === 'exercise') {
      return [
        { key: stringOf(block.attrs?.['key']), kind: 'exercise', title, block },
      ];
    }
    if (block.type === 'quiz') {
      quizRank++;
      return [{ key: `qcm-${quizRank}`, kind: 'quiz', title, block }];
    }
    return [];
  });
}
