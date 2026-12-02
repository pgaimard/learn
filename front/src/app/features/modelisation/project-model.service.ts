import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import {
  DataItem,
  DataItemInput,
  DataModel,
  LogicalLayout,
  ModelAssociation,
  ModelEntity,
  ModelLink,
  ModelView,
} from './data-model';
import { LogicalModel } from './logical-model';

// Modèle d'un projet et sa révision ; 0 tant que rien n'a été enregistré.
// Vérification du modèle : ce que le format permet mais qui ne tient pas comme MCD.
export interface ModelAlert {
  code: string;
  severity: 'error' | 'warning';
  message: string;
  // Élément concerné, pour y mener d'un clic.
  target: { kind: 'entity' | 'association' | 'link' | 'data'; id: string };
}

export interface ProjectModelState {
  model: DataModel;
  revision: number;
  // Recalculées par l'API à chaque lecture et à chaque écriture.
  alerts: ModelAlert[];
}

// Propriétés à changer sur une donnée ; null retire une propriété facultative.
export type DataChanges = { [Key in keyof DataItemInput]?: DataItemInput[Key] | null };

// Retouche du modèle : l'interface et l'IA passent par les mêmes opérations.
// Propriétés à changer sur un élément du MCD ; null retire une propriété facultative.
type Changes<Element> = { [Key in keyof Omit<Element, 'id'>]?: Element[Key] | null };

// Opérations sur une liste du MCD : « entity », « association », « link » ou « view ».
type ElementOperations<Name extends string, Element> =
  | ({ op: `add_${Name}` } & Record<Name, Element>)
  | { op: `update_${Name}`; id: string; changes: Changes<Element> }
  | { op: `remove_${Name}`; id: string };

export type DataModelOperation =
  // Une donnée nommée dans le MCD s'ajoute sans type, avec l'identifiant de son attribut.
  | { op: 'add_data'; data: DataItemInput | Pick<DataItem, 'id' | 'name'> }
  | { op: 'update_data'; id: string; changes: DataChanges }
  | { op: 'remove_data'; id: string }
  | ElementOperations<'entity', ModelEntity>
  | ElementOperations<'association', ModelAssociation>
  | ElementOperations<'link', ModelLink>
  | ElementOperations<'view', ModelView>
  // La disposition du diagramme du MLD se remplace d'un bloc.
  | { op: 'set_logical_layout'; layout: LogicalLayout };

@Injectable({ providedIn: 'root' })
export class ProjectModelService {
  private readonly http = inject(HttpClient);

  get(projectId: number): Observable<ProjectModelState> {
    return this.http.get<ProjectModelState>(`/api/projects/${projectId}/model`);
  }

  // MLD du projet, dérivé de son MCD par l'API.
  getLogical(projectId: number): Observable<LogicalModel> {
    return this.http.get<LogicalModel>(`/api/projects/${projectId}/model/logical`);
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
