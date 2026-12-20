import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ContentNode } from '../cours/content/content-node';
import { UploadedImage } from '../cours/course.service';
import { QuizAnswers } from '../cours/exercise/exercise-attempts.service';

// Test d'une UE, sans son contenu : une ligne de la liste. L'interface dit « test », le code
// « assessment », comme l'API.
export interface AssessmentSummary {
  id: number;
  title: string;
  createdAt: string;
  // Aucun QCM ni exercice : le contenu du test n'est pas encore posé.
  quizCount: number;
  exerciseCount: number;
  totalPoints: number;
  // Durée d'un examen ; null pour un entraînement.
  durationMinutes: number | null;
  // Une copie est en cours.
  isStarted: boolean;
  // Dernière copie rendue, avec sa note sur 20 une fois corrigée ; null sans copie rendue.
  lastPaper: { submittedAt: string; grade: number | null } | null;
}

// QCM ou exercice d'un test, avec ses points.
export interface AssessmentPart {
  key: string;
  kind: 'exercise' | 'quiz';
  title: string;
  points: number;
}

export interface Assessment {
  id: number;
  title: string;
  createdAt: string;
  // Durée d'un examen ; null pour un entraînement.
  durationMinutes: number | null;
  ue: { code: string; title: string };
  // Vide tant que le contenu n'est pas posé.
  parts: AssessmentPart[];
  // Les plus récentes d'abord.
  papers: PaperSummary[];
}

// Copie d'un test, sans ses réponses.
export interface PaperSummary {
  id: number;
  startedAt: string;
  // null : c'est la copie en cours.
  submittedAt: string | null;
  // Note sur 20 ; null tant que toutes les réponses n'ont pas leurs points.
  grade: number | null;
}

export interface PaperPart extends AssessmentPart {
  // Réponse rédigée d'un exercice, ou cases cochées d'un QCM ; null sans réponse.
  answer: ContentNode | QuizAnswers | null;
  // Réponse rédigée, annotée par Claude ; null tant qu'elle ne l'est pas.
  correction: ContentNode | null;
  // Points obtenus ; null tant que la réponse n'est pas notée.
  score: number | null;
}

// Temps d'une copie d'examen, compté par le serveur, pauses non comprises.
export interface PaperClock {
  durationMinutes: number;
  elapsedSeconds: number;
  isPaused: boolean;
}

export interface Paper extends PaperSummary {
  assessment: { id: number; title: string; ue: { code: string } };
  // null pour un entraînement.
  clock: PaperClock | null;
  // Sans bonnes réponses ni corrigés tant que la copie n'est pas rendue ; null pendant la pause
  // d'un examen.
  content: ContentNode | null;
  parts: PaperPart[];
  // Commentaire d'ensemble de Claude, une fois la copie corrigée.
  comment: ContentNode | null;
}

// Bilan d'une UE, écrit par Claude d'après les copies corrigées.
export interface AssessmentReview {
  content: ContentNode;
  updatedAt: string;
}

// Tests d'une UE. Un test se crée par le connecteur de Claude, pas depuis l'interface.
@Injectable({ providedIn: 'root' })
export class AssessmentService {
  private readonly http = inject(HttpClient);

  list(ueCode: string): Observable<AssessmentSummary[]> {
    return this.http.get<AssessmentSummary[]>(`/api/ues/${encodeURIComponent(ueCode)}/assessments`);
  }

  // null tant que l'UE n'a pas de bilan.
  review(ueCode: string): Observable<AssessmentReview | null> {
    return this.http.get<AssessmentReview | null>(
      `/api/ues/${encodeURIComponent(ueCode)}/assessment-review`,
    );
  }

  get(id: number): Observable<Assessment> {
    return this.http.get<Assessment>(`/api/assessments/${id}`);
  }

  remove(id: number): Observable<void> {
    return this.http.delete<void>(`/api/assessments/${id}`);
  }

  // Commence une copie, ou reprend celle qui est en cours.
  start(id: number): Observable<Paper> {
    return this.http.post<Paper>(`/api/assessments/${id}/papers`, {});
  }

  paper(id: number): Observable<Paper> {
    return this.http.get<Paper>(`/api/assessment-papers/${id}`);
  }

  // Réponse à un exercice ou à un QCM de la copie en cours, à la place de la précédente.
  saveAnswer(
    paperId: number,
    key: string,
    answer: { answer: ContentNode } | QuizAnswers,
  ): Observable<void> {
    return this.http.put<void>(`/api/assessment-papers/${paperId}/answers/${key}`, answer);
  }

  // Arrête le temps d'un examen ; il repart avec « resume ».
  pause(paperId: number): Observable<Paper> {
    return this.http.post<Paper>(`/api/assessment-papers/${paperId}/pause`, {});
  }

  resume(paperId: number): Observable<Paper> {
    return this.http.post<Paper>(`/api/assessment-papers/${paperId}/resume`, {});
  }

  submit(paperId: number): Observable<Paper> {
    return this.http.post<Paper>(`/api/assessment-papers/${paperId}/submit`, {});
  }

  uploadImage(id: number, file: File): Observable<UploadedImage> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<UploadedImage>(`/api/assessments/${id}/images`, form);
  }
}
