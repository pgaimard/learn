import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Diagram } from '../schemas/diagram';

export interface ProjectDiagram {
  id: number;
  name: string;
  diagram: Diagram;
  revision: number;
  updatedAt: string;
}

@Injectable({ providedIn: 'root' })
export class ProjectDiagramService {
  private readonly http = inject(HttpClient);

  list(projectId: number): Observable<ProjectDiagram[]> {
    return this.http.get<ProjectDiagram[]>(`/api/projects/${projectId}/diagrams`);
  }

  create(projectId: number, name: string): Observable<ProjectDiagram> {
    return this.http.post<ProjectDiagram>(`/api/projects/${projectId}/diagrams`, { name });
  }

  rename(id: number, name: string): Observable<ProjectDiagram> {
    return this.http.patch<ProjectDiagram>(`/api/project-diagrams/${id}`, { name });
  }

  // Enregistre le dessin ; refusé si le schéma a changé depuis la révision donnée.
  save(id: number, diagram: Diagram, revision: number): Observable<ProjectDiagram> {
    return this.http.patch<ProjectDiagram>(`/api/project-diagrams/${id}`, { diagram, revision });
  }

  remove(id: number): Observable<void> {
    return this.http.delete<void>(`/api/project-diagrams/${id}`);
  }
}
