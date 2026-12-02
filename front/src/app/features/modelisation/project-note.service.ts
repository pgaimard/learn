import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ContentNode } from '../cours/content/content-node';
import { UploadedImage } from '../cours/course.service';

// Note telle qu'elle apparaît dans la liste d'un projet.
export interface ProjectNoteSummary {
  id: number;
  title: string;
  position: number;
  updatedAt: string;
  // Début de la note en texte brut.
  excerpt: string;
}

export interface ProjectNote {
  id: number;
  title: string;
  content: ContentNode;
  revision: number;
  project: { id: number; name: string };
}

export interface ProjectNoteChanges {
  title?: string;
  content?: ContentNode;
}

@Injectable({ providedIn: 'root' })
export class ProjectNoteService {
  private readonly http = inject(HttpClient);

  list(projectId: number): Observable<ProjectNoteSummary[]> {
    return this.http.get<ProjectNoteSummary[]>(`/api/projects/${projectId}/notes`);
  }

  create(projectId: number, title: string): Observable<ProjectNote> {
    return this.http.post<ProjectNote>(`/api/projects/${projectId}/notes`, { title });
  }

  // Enregistre l'ordre des notes d'un projet : tous leurs numéros, dans l'ordre voulu.
  reorder(projectId: number, ids: number[]): Observable<ProjectNoteSummary[]> {
    return this.http.put<ProjectNoteSummary[]>(`/api/projects/${projectId}/notes/order`, { ids });
  }

  get(id: number): Observable<ProjectNote> {
    return this.http.get<ProjectNote>(`/api/project-notes/${id}`);
  }

  update(id: number, changes: ProjectNoteChanges): Observable<ProjectNote> {
    return this.http.patch<ProjectNote>(`/api/project-notes/${id}`, changes);
  }

  uploadImage(noteId: number, file: File): Observable<UploadedImage> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<UploadedImage>(`/api/project-notes/${noteId}/images`, form);
  }

  remove(id: number): Observable<void> {
    return this.http.delete<void>(`/api/project-notes/${id}`);
  }
}
