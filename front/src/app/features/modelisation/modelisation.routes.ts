import { Routes } from '@angular/router';
import { unsavedChangesGuard } from '../cours/unsaved-changes.guard';
import { DictionaryPage } from './dictionary-page';
import { McdPage } from './mcd-page';
import { MldPage } from './mld-page';
import { ModelExportPage } from './model-export-page';
import { NoteEditPage } from './note-edit-page';
import { NoteReadPage } from './note-read-page';
import { ProjectListPage } from './project-list-page';
import { ProjectPage } from './project-page';

export const modelisationRoutes: Routes = [
  { path: '', pathMatch: 'full', component: ProjectListPage },
  { path: ':projectId', component: ProjectPage },
  {
    path: ':id/modele/versions',
    data: { kind: 'project-model' },
    loadComponent: () =>
      import('../../core/versions/object-versions-page').then(
        (module) => module.ObjectVersionsPage,
      ),
  },
  { path: ':projectId/dictionnaire', component: DictionaryPage },
  { path: ':projectId/mcd', component: McdPage },
  { path: ':projectId/mld', component: MldPage },
  { path: ':projectId/export', component: ModelExportPage },
  { path: ':projectId/documents/:noteId', component: NoteReadPage },
  {
    path: ':projectId/documents/:id/versions',
    data: { kind: 'project-note' },
    loadComponent: () =>
      import('../../core/versions/object-versions-page').then(
        (module) => module.ObjectVersionsPage,
      ),
  },
  {
    path: ':projectId/schemas/:id/versions',
    data: { kind: 'project-diagram' },
    loadComponent: () =>
      import('../../core/versions/object-versions-page').then(
        (module) => module.ObjectVersionsPage,
      ),
  },
  {
    path: ':projectId/documents/:noteId/edition',
    component: NoteEditPage,
    canDeactivate: [unsavedChangesGuard],
  },
];
