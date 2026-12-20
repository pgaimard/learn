import { AttemptRecord } from './exercise-attempts.service';

const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

// Note à la française : 14,5 et non 14.5.
function scoreLabel(record: AttemptRecord): string {
  return record.score === null
    ? 'non notée'
    : `${String(record.score).replace('.', ',')} / ${record.maxScore}`;
}

function tag(kind: 'done' | 'started', text: string): HTMLElement {
  const element = document.createElement('span');
  element.className = `exercise-tag exercise-tag-${kind}`;
  element.textContent = text;
  return element;
}

// Ligne de l'historique : un bouton qui rouvre la tentative, avec son corrigé.
function historyLine(record: AttemptRecord): HTMLElement {
  const line = document.createElement('li');
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'exercise-attempt';
  open.dataset['attempt'] = String(record.id);
  const date = document.createElement('span');
  date.textContent = dateFormat.format(new Date(record.submittedAt ?? record.updatedAt));
  const score = document.createElement('span');
  score.className = 'exercise-attempt-score';
  score.textContent = scoreLabel(record);
  open.append(date, score);
  line.append(open);
  return line;
}

// Écrit sur un exercice affiché où l'on en est : « Fait » dès qu'une réponse est validée,
// « Commencé » tant qu'un brouillon attend, et sous l'énoncé l'historique des réponses
// validées, de la plus récente à la plus ancienne.
export function showExerciseProgress(exercise: HTMLElement, records: AttemptRecord[]): void {
  const tags = exercise.querySelector('.exercise-tags');
  const history = exercise.querySelector('.exercise-history');
  const open = exercise.querySelector('.exercise-open');
  if (!tags || !history || !open) {
    return;
  }
  const submitted = records
    .filter((record) => record.submittedAt !== null)
    .sort((first, second) => (second.submittedAt ?? '').localeCompare(first.submittedAt ?? ''));
  const hasDraft = records.some((record) => record.submittedAt === null);
  const count = submitted.length === 1 ? '1 fois' : `${submitted.length} fois`;
  tags.replaceChildren(
    ...(submitted.length > 0 ? [tag('done', `Fait · ${count}`)] : []),
    ...(hasDraft ? [tag('started', 'Commencé')] : []),
  );
  open.textContent = hasDraft ? 'Reprendre l’exercice' : 'Faire l’exercice';
  if (submitted.length === 0) {
    history.replaceChildren();
    return;
  }
  const heading = document.createElement('p');
  heading.className = 'exercise-history-title';
  heading.textContent = 'Mes réponses';
  const list = document.createElement('ul');
  list.append(...submitted.map(historyLine));
  history.replaceChildren(heading, list);
}

// Écrit sur un exercice d'un test s'il a une réponse, et de quoi la rédiger ou, une fois la
// copie rendue, la relire à côté du corrigé.
export function showSubjectExercise(
  exercise: HTMLElement,
  isAnswered: boolean,
  isSubmitted: boolean,
): void {
  const answered = isAnswered ? [tag('done', 'Répondu')] : [];
  const missing = isSubmitted && !isAnswered ? [tag('started', 'Sans réponse')] : [];
  exercise.querySelector('.exercise-tags')?.replaceChildren(...answered, ...missing);
  const open = exercise.querySelector('.exercise-open');
  if (open) {
    open.textContent = isSubmitted
      ? 'Voir ma réponse et le corrigé'
      : isAnswered
        ? 'Reprendre ma réponse'
        : 'Répondre';
  }
}
