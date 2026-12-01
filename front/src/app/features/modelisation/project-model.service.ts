import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { DataItemInput, DataModel } from './data-model';

// Modèle d'un projet et sa révision ; 0 tant que rien n'a été enregistré.
export interface ProjectModelState {
  model: DataModel;
  revision: number;
}

// Propriétés à changer sur une donnée ; null retire une propriété facultative.
export type DataChanges = { [Key in keyof DataItemInput]?: DataItemInput[Key] | null };

// Retouche du modèle : l'interface et l'IA passent par les mêmes opérations.
export type DataModelOperation =
  | { op: 'add_data'; data: DataItemInput }
  | { op: 'update_data'; id: string; changes: DataChanges }
  | { op: 'remove_data'; id: string };

@Injectable({ providedIn: 'root' })
export class ProjectModelService {
  private readonly http = inject(HttpClient);

  get(projectId: number): Observable<ProjectModelState> {
    return this.http.get<ProjectModelState>(`/api/projects/${projectId}/model`);
  }

  // Applique les opérations au modèle lu à cette révision ; refusé s'il a changé depuis.
  edit(
    projectId: number,
    revision: number,
    operations: DataModelOperation[],
  ): Observable<ProjectModelState> {
    return this.http.patch<ProjectModelState>(`/api/projects/${projectId}/model`, {
      revision,
      operations,
    });
  }
}
