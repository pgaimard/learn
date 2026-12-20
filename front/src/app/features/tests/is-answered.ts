import { ContentNode } from '../cours/content/content-node';
import { isQuizAnswers } from '../cours/exercise/exercise-attempts.service';
import { PaperPart } from './assessment.service';

function hasContent(node: ContentNode): boolean {
  return (
    (node.text ?? '').trim() !== '' ||
    node.type === 'figure' ||
    node.type === 'diagram' ||
    (node.content ?? []).some(hasContent)
  );
}

// Vrai si la réponse dit quelque chose : une case cochée, un mot, une image ou un schéma.
export function isAnswered(answer: PaperPart['answer']): boolean {
  if (answer === null) {
    return false;
  }
  return isQuizAnswers(answer)
    ? answer.checked.some((question) => question.includes(true))
    : hasContent(answer);
}
