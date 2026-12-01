import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

export interface Folder {
  id: number;
  // null pour un dossier placé à la racine de l'UE.
  parentId: number | null;
  name: string;
  // Cours dont c'est le dossier : il suit son titre et ne se modifie pas à la main.
  courseId: number | null;
}

export interface StoredFile {
  id: number;
  folderId: number | null;
  name: string;
  mimeType: string;
  size: number;
  updatedAt: string;
}

// Propriétaire des dossiers et des fichiers : une UE ou un projet.
export type FileOwner = { ueCode: string } | { projectId: number };

export const MAX_FILE_SIZE = 50 * 1024 * 1024;

@Injectable({ providedIn: 'root' })
export class FileService {
  private readonly http = inject(HttpClient);

  listFolders(owner: FileOwner): Observable<Folder[]> {
    return this.http.get<Folder[]>(`${ownerUrl(owner)}/folders`);
  }

  createFolder(owner: FileOwner, name: string, parentId: number | null): Observable<Folder> {
    return this.http.post<Folder>(`${ownerUrl(owner)}/folders`, { name, parentId });
  }

  renameFolder(id: number, name: string): Observable<Folder> {
    return this.http.patch<Folder>(`/api/folders/${id}`, { name });
  }

  // Déplace un dossier dans un autre ; null pour la racine.
  moveFolder(id: number, parentId: number | null): Observable<Folder> {
    return this.http.patch<Folder>(`/api/folders/${id}`, { parentId });
  }

  removeFolder(id: number): Observable<void> {
    return this.http.delete<void>(`/api/folders/${id}`);
  }

  // Fichiers d'un dossier, ou de la racine quand folderId est null.
  listFiles(owner: FileOwner, folderId: number | null): Observable<StoredFile[]> {
    return this.http.get<StoredFile[]>(`${ownerUrl(owner)}/files`, {
      params: folderId === null ? {} : { folder: folderId },
    });
  }

  upload(owner: FileOwner, folderId: number | null, file: File): Observable<StoredFile> {
    const form = new FormData();
    if (folderId !== null) {
      form.append('folderId', String(folderId));
    }
    form.append('file', file);
    return this.http.post<StoredFile>(`${ownerUrl(owner)}/files`, form);
  }

  // Renommage (name) ou déplacement (folderId, null pour la racine).
  updateFile(
    id: number,
    changes: { name?: string; folderId?: number | null },
  ): Observable<StoredFile> {
    return this.http.patch<StoredFile>(`/api/files/${id}`, changes);
  }

  removeFile(id: number): Observable<void> {
    return this.http.delete<void>(`/api/files/${id}`);
  }

  downloadUrl(id: number): string {
    return `/api/files/${id}/download`;
  }
}

function ownerUrl(owner: FileOwner): string {
  return 'ueCode' in owner
    ? `/api/ues/${encodeURIComponent(owner.ueCode)}`
    : `/api/projects/${owner.projectId}`;
}
