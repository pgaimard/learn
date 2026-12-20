import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ContentNode } from '../cours/content/content-node';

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
  // null tant que le contenu n'est pas posé.
  content: ContentNode | null;
  createdAt: string;
  ue: { code: string; title: string };
  parts: AssessmentPart[];
}

// Tests d'une UE. Un test se crée par le connecteur de Claude, pas depuis l'interface.
@Injectable({ providedIn: 'root' })
export class AssessmentService {
  private readonly http = inject(HttpClient);

  list(ueCode: string): Observable<AssessmentSummary[]> {
    return this.http.get<AssessmentSummary[]>(`/api/ues/${encodeURIComponent(ueCode)}/assessments`);
  }

  get(id: number): Observable<Assessment> {
    return this.http.get<Assessment>(`/api/assessments/${id}`);
  }

  remove(id: number): Observable<void> {
    return this.http.delete<void>(`/api/assessments/${id}`);
  }
}
