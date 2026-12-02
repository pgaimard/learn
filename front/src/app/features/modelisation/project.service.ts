import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

export interface Project {
  id: number;
  name: string;
  description: string;
  // Date d'archivage ; null pour un projet en cours.
  archivedAt: string | null;
}

export interface ProjectInput {
  name: string;
  description: string;
}

@Injectable({ providedIn: 'root' })
export class ProjectService {
  private readonly http = inject(HttpClient);

  list(): Observable<Project[]> {
    return this.http.get<Project[]>('/api/projects');
  }

  get(id: number): Observable<Project> {
    return this.http.get<Project>(`/api/projects/${id}`);
  }

  create(input: ProjectInput): Observable<Project> {
    return this.http.post<Project>('/api/projects', input);
  }

  update(id: number, input: ProjectInput): Observable<Project> {
    return this.http.patch<Project>(`/api/projects/${id}`, input);
  }

  // Archive un projet, ou le rétablit parmi les projets en cours.
  setArchived(id: number, archived: boolean): Observable<Project> {
    return this.http.patch<Project>(`/api/projects/${id}`, { archived });
  }

  remove(id: number): Observable<void> {
    return this.http.delete<void>(`/api/projects/${id}`);
  }
}
