import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ContentNode } from '../content/content-node';

// Tentative validée, sans sa réponse : une ligne de l'historique.
export interface AttemptSummary {
  id: number;
  kind: 'exercise' | 'quiz';
  // Note donnée (exercice) ou nombre de bonnes réponses (QCM), sur maxScore ; null tant
  // que l'exercice n'est pas noté.
  score: number | null;
  maxScore: number | null;
  submittedAt: string;
}

// Réponse donnée dans un cours, sans son contenu : validée, ou brouillon (submittedAt null).
export interface AttemptRecord extends Omit<AttemptSummary, 'submittedAt'> {
  exerciseKey: string;
  submittedAt: string | null;
  updatedAt: string;
}

// Cases cochées d'un QCM : une liste par question, un booléen par choix.
export interface QuizAnswers {
  checked: boolean[][];
}

export interface Attempt extends Omit<AttemptSummary, 'submittedAt'> {
  // Réponse rédigée d'un exercice, ou cases cochées d'un QCM ; null pour un QCM validé
  // avant que ses cases ne soient gardées.
  answer: ContentNode | QuizAnswers | null;
  // Réponse validée d'un exercice, annotée de corrections ; null tant qu'elle n'est pas
  // corrigée.
  correction: ContentNode | null;
  // null : c'est le brouillon en cours.
  submittedAt: string | null;
}

// Réponse retenue pour un exercice ou un QCM, désigné par sa clé.
export interface ExerciseAnswer extends Attempt {
  exerciseKey: string;
}

// Bonnes réponses d'un QCM validé, sur son nombre de questions.
export interface QuizResult {
  right: number;
  total: number;
}

export interface ExerciseProgress {
  draft: Attempt | null;
  // De la plus récente à la plus ancienne.
  attempts: AttemptSummary[];
}

// Réponses données aux exercices et aux QCM d'un cours.
@Injectable({ providedIn: 'root' })
export class ExerciseAttemptsService {
  private readonly http = inject(HttpClient);

  progress(courseId: number, key: string): Observable<ExerciseProgress> {
    return this.http.get<ExerciseProgress>(this.path(courseId, key));
  }

  saveDraft(courseId: number, key: string, answer: ContentNode): Observable<Attempt> {
    return this.http.put<Attempt>(`${this.path(courseId, key)}/draft`, { answer });
  }

  saveQuizDraft(courseId: number, key: string, checked: boolean[][]): Observable<Attempt> {
    return this.http.put<Attempt>(`${this.path(courseId, key)}/draft`, { checked });
  }

  removeDraft(courseId: number, key: string): Observable<void> {
    return this.http.delete<void>(`${this.path(courseId, key)}/draft`);
  }

  submitExercise(courseId: number, key: string, answer: ContentNode): Observable<Attempt> {
    return this.http.post<Attempt>(`${this.path(courseId, key)}/attempts`, {
      kind: 'exercise',
      answer,
    });
  }

  // Le score du QCM validé, avec ses cases cochées : elles serviront à l'export.
  submitQuiz(
    courseId: number,
    key: string,
    score: QuizResult,
    checked: boolean[][],
  ): Observable<Attempt> {
    return this.http.post<Attempt>(`${this.path(courseId, key)}/attempts`, {
      kind: 'quiz',
      score: score.right,
      maxScore: score.total,
      checked,
    });
  }

  // Réponse à retenir pour chaque exercice et chaque QCM du cours : la dernière validée,
  // à défaut le brouillon en cours.
  answers(courseId: number): Observable<ExerciseAnswer[]> {
    return this.http.get<ExerciseAnswer[]>(`/api/courses/${courseId}/exercise-answers`);
  }

  // Toutes les réponses données dans le cours, brouillons compris, sans leur contenu.
  history(courseId: number): Observable<AttemptRecord[]> {
    return this.http.get<AttemptRecord[]>(`/api/courses/${courseId}/exercise-attempts`);
  }

  find(id: number): Observable<Attempt> {
    return this.http.get<Attempt>(`/api/exercise-attempts/${id}`);
  }

  // Rouvre une réponse validée : elle redevient le brouillon de son exercice.
  reopen(id: number): Observable<Attempt> {
    return this.http.post<Attempt>(`/api/exercise-attempts/${id}/reopen`, {});
  }

  // Enregistre la réponse annotée de ses corrections ; la réponse d'origine est gardée.
  correct(id: number, correction: ContentNode): Observable<Attempt> {
    return this.http.put<Attempt>(`/api/exercise-attempts/${id}/correction`, { correction });
  }

  grade(id: number, score: number | null): Observable<Attempt> {
    return this.http.patch<Attempt>(`/api/exercise-attempts/${id}`, { score });
  }

  private path(courseId: number, key: string): string {
    return `/api/courses/${courseId}/exercises/${encodeURIComponent(key)}`;
  }
}

export function isQuizAnswers(answer: Attempt['answer']): answer is QuizAnswers {
  return answer !== null && 'checked' in answer;
}
